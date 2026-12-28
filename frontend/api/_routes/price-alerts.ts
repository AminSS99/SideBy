/**
 * Price alerts.
 *
 *   GET    /api/price-alerts[?comparisonId=]
 *   POST   /api/price-alerts
 *   POST   /api/price-alerts/evaluate?comparisonId=   re-check my alerts now
 *   PATCH  /api/price-alerts/:id                      pause / resume / retarget
 *   DELETE /api/price-alerts/:id
 */
import { and, count, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth.js";
import { sendJson } from "../_lib/sideby.js";
import { captureServerEvent } from "../_lib/analytics.js";
import { comparisonTitle, entityName, requireMemberComparison } from "../_lib/comparison-access.js";
import { currentEntryPrice, evaluateAlerts } from "../_lib/price-alerts.js";
import { httpError, isUuid, methodNotAllowed, queryParam, requireUuidParam, sendRouteError } from "../_lib/route-utils.js";
import { createDbClient } from "../../src/db/index.js";
import { comparisons, priceAlerts } from "../../src/db/schema.js";
import { canAccessComparisonAsMember } from "../_lib/db-auth.js";

const MAX_ALERTS = 30;

const Currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code.");

const CreateSchema = z
  .object({
    comparisonId: z.string().uuid(),
    entity: z.enum(["a", "b"]),
    condition: z.enum(["below", "above", "any_change"]),
    targetAmount: z.number().min(0).max(100_000_000).optional().nullable(),
    currency: Currency.optional().nullable(),
  })
  .refine((value) => value.condition === "any_change" || (value.targetAmount != null && Boolean(value.currency)), {
    message: "A target price and currency are required for this condition.",
  });

const UpdateSchema = z
  .object({
    status: z.enum(["active", "paused"]).optional(),
    condition: z.enum(["below", "above", "any_change"]).optional(),
    targetAmount: z.number().min(0).max(100_000_000).optional().nullable(),
    currency: Currency.optional().nullable(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to update." });

const serialize = (row: typeof priceAlerts.$inferSelect, title?: string) => ({
  id: row.id,
  comparisonId: row.comparisonId,
  comparisonTitle: title ?? null,
  entity: row.entity,
  entityName: row.entityName,
  condition: row.condition,
  targetAmount: row.targetAmount === null ? null : Number(row.targetAmount),
  currency: row.currency,
  baselineAmount: row.baselineAmount === null ? null : Number(row.baselineAmount),
  lastSeenAmount: row.lastSeenAmount === null ? null : Number(row.lastSeenAmount),
  lastSeenCurrency: row.lastSeenCurrency,
  lastSeenPeriod: row.lastSeenPeriod,
  lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
  triggeredAt: row.triggeredAt?.toISOString() ?? null,
  status: row.status,
  createdAt: row.createdAt.toISOString(),
});

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();
    const sub = queryParam(request, "sub");
    const hasId = Boolean(queryParam(request, "id"));

    if (sub === "evaluate") {
      if (request.method !== "POST") return methodNotAllowed(response, ["POST"]);
      const comparisonId = queryParam(request, "comparisonId");
      if (!comparisonId || !isUuid(comparisonId)) throw httpError(400, "comparisonId is required.");
      const rows = await db
        .select()
        .from(priceAlerts)
        .where(and(eq(priceAlerts.userId, auth.userId), eq(priceAlerts.comparisonId, comparisonId), eq(priceAlerts.status, "active")));
      const outcome = await evaluateAlerts(db, rows);
      return sendJson(response, outcome);
    }

    if (!hasId) {
      if (request.method === "GET") {
        const comparisonId = queryParam(request, "comparisonId");
        const rows = await db
          .select({ alert: priceAlerts, query: comparisons.query, result: comparisons.result })
          .from(priceAlerts)
          .innerJoin(comparisons, eq(priceAlerts.comparisonId, comparisons.id))
          .where(
            comparisonId && isUuid(comparisonId)
              ? and(eq(priceAlerts.userId, auth.userId), eq(priceAlerts.comparisonId, comparisonId))
              : eq(priceAlerts.userId, auth.userId),
          )
          .orderBy(desc(priceAlerts.createdAt))
          .limit(MAX_ALERTS);
        const accessible = [];
        for (const row of rows) {
          if (await canAccessComparisonAsMember(db, auth.userId, row.alert.comparisonId)) accessible.push(row);
        }
        return sendJson(response, {
          alerts: accessible.map((row) => {
            const result = row.result as { entities?: { a?: { name?: string }; b?: { name?: string } } } | null;
            const title = result?.entities?.a?.name && result?.entities?.b?.name ? `${result.entities.a.name} vs ${result.entities.b.name}` : row.query.slice(0, 80);
            return serialize(row.alert, title);
          }),
        });
      }
      if (request.method === "POST") {
        const body = CreateSchema.parse(request.body ?? {});
        const comparison = await requireMemberComparison(db, auth.userId, body.comparisonId);
        if (comparison.status !== "completed") throw httpError(409, "Alerts can be set once research has finished.");
        const [{ value: existing }] = await db.select({ value: count() }).from(priceAlerts).where(eq(priceAlerts.userId, auth.userId));
        if (Number(existing) >= MAX_ALERTS) throw httpError(409, `You can keep up to ${MAX_ALERTS} price alerts.`, "ALERT_LIMIT");
        const entry = currentEntryPrice(comparison.result, body.entity);
        if (body.condition === "any_change" && !entry) {
          throw httpError(422, "This comparison doesn't cite a price for that option yet, so there is nothing to watch.", "NO_CITED_PRICE");
        }
        const [row] = await db
          .insert(priceAlerts)
          .values({
            userId: auth.userId,
            comparisonId: body.comparisonId,
            entity: body.entity,
            entityName: entityName(comparison, body.entity),
            condition: body.condition,
            targetAmount: body.condition === "any_change" ? null : body.targetAmount!.toFixed(2),
            currency: body.condition === "any_change" ? entry?.currency ?? null : body.currency!,
            baselineAmount: entry ? entry.amount.toFixed(2) : null,
            lastSeenAmount: entry ? entry.amount.toFixed(2) : null,
            lastSeenCurrency: entry?.currency ?? null,
            lastSeenPeriod: entry?.period ?? null,
            lastCheckedAt: new Date(),
          })
          .returning();
        // A threshold that is already met fires immediately rather than waiting for a refresh.
        if (row.condition !== "any_change") await evaluateAlerts(db, [row]);
        const [fresh] = await db.select().from(priceAlerts).where(eq(priceAlerts.id, row.id)).limit(1);
        captureServerEvent(auth.userId, "price_alert_created", { condition: body.condition, has_cited_price: Boolean(entry) });
        return sendJson(response, { alert: serialize(fresh ?? row, comparisonTitle(comparison)) }, 201);
      }
      return methodNotAllowed(response, ["GET", "POST"]);
    }

    const id = requireUuidParam(request, "id", "Alert");
    const [row] = await db.select().from(priceAlerts).where(and(eq(priceAlerts.id, id), eq(priceAlerts.userId, auth.userId))).limit(1);
    if (!row) throw httpError(404, "Alert not found.");

    if (request.method === "PATCH") {
      await requireMemberComparison(db, auth.userId, row.comparisonId, { includeResult: false });
      const body = UpdateSchema.parse(request.body ?? {});
      const condition = body.condition ?? row.condition;
      const targetAmount = body.targetAmount !== undefined ? body.targetAmount : row.targetAmount === null ? null : Number(row.targetAmount);
      const currency = body.currency !== undefined ? body.currency : row.currency;
      if (condition !== "any_change" && (targetAmount == null || !currency)) throw httpError(400, "A target price and currency are required for this condition.");
      const [updated] = await db
        .update(priceAlerts)
        .set({
          condition,
          targetAmount: condition === "any_change" ? null : targetAmount!.toFixed(2),
          currency: currency ?? null,
          ...(body.status ? { status: body.status, ...(body.status === "active" ? { triggeredAt: null } : {}) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(priceAlerts.id, id))
        .returning();
      return sendJson(response, { alert: serialize(updated) });
    }
    if (request.method === "DELETE") {
      await db.delete(priceAlerts).where(eq(priceAlerts.id, id));
      return sendJson(response, { deleted: true });
    }
    return methodNotAllowed(response, ["PATCH", "DELETE"]);
  } catch (error) {
    return sendRouteError(response, error, "Unable to manage price alerts.");
  }
}
