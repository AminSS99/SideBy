/**
 * Fact flags — members mark a specific cited fact as outdated, incorrect or
 * unsupported. Flags are review signals for the team; they never edit the
 * research record itself.
 *
 *   GET    /api/comparisons/:id/fact-flags
 *   POST   /api/comparisons/:id/fact-flags
 *   PATCH  /api/comparisons/:id/fact-flags?flagId=   resolve / reopen
 *   DELETE /api/comparisons/:id/fact-flags?flagId=
 */
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../../../_lib/auth.js";
import { canMutateComparison } from "../../../_lib/db-auth.js";
import { isUniqueViolationError, sendJson } from "../../../_lib/sideby.js";
import { captureServerEvent } from "../../../_lib/analytics.js";
import { createNotification } from "../../../_lib/notifications.js";
import { comparisonTitle, requireMemberComparison } from "../../../_lib/comparison-access.js";
import { CleanString, httpError, isUuid, methodNotAllowed, queryParam, requireUuidParam, sendRouteError } from "../../../_lib/route-utils.js";
import { createDbClient } from "../../../../src/db/index.js";
import { factFlags, users } from "../../../../src/db/schema.js";
import { allFacts, normalizeLabel } from "../../../../src/lib/insights/index.js";

const FlagSchema = z.object({
  entity: z.enum(["a", "b"]),
  factLabel: CleanString(1, 200),
  reason: z.enum(["outdated", "incorrect", "unsupported", "other"]),
  note: CleanString(0, 500).optional().nullable(),
});

const StatusSchema = z.object({ status: z.enum(["open", "resolved"]) });

export const factKeyFor = (entity: string, label: string) => `${entity}::${normalizeLabel(label)}`;

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const id = requireUuidParam(request, "id", "Comparison");
    const db = createDbClient();
    const comparison = await requireMemberComparison(db, auth.userId, id);

    if (request.method === "GET") {
      const rows = await db
        .select({
          id: factFlags.id,
          userId: factFlags.userId,
          factKey: factFlags.factKey,
          entity: factFlags.entity,
          factLabel: factFlags.factLabel,
          reason: factFlags.reason,
          note: factFlags.note,
          status: factFlags.status,
          resolvedAt: factFlags.resolvedAt,
          createdAt: factFlags.createdAt,
          authorName: users.name,
        })
        .from(factFlags)
        .leftJoin(users, eq(factFlags.userId, users.id))
        .where(eq(factFlags.comparisonId, id))
        .orderBy(desc(factFlags.createdAt))
        .limit(200);
      const canModerate = await canMutateComparison(db, auth.userId, id);
      return sendJson(response, {
        flags: rows.map((row) => ({
          ...row,
          authorName: row.userId === auth.userId ? null : row.authorName || "Teammate",
          isMine: row.userId === auth.userId,
          canManage: canModerate || row.userId === auth.userId,
          userId: undefined,
        })),
      });
    }

    if (request.method === "POST") {
      const body = FlagSchema.parse(request.body ?? {});
      const factKey = factKeyFor(body.entity, body.factLabel);
      // Only facts that exist in the record can be flagged.
      const exists = comparison.result ? allFacts(comparison.result).some((fact) => factKeyFor(fact.entity, fact.label) === factKey) : false;
      if (!exists) throw httpError(404, "That fact is not part of this comparison.");
      try {
        const [row] = await db
          .insert(factFlags)
          .values({ comparisonId: id, userId: auth.userId, factKey, entity: body.entity, factLabel: body.factLabel, reason: body.reason, note: body.note || null })
          .returning();
        if (comparison.clerkUserId && comparison.clerkUserId !== auth.userId) {
          await createNotification(db, {
            userId: comparison.clerkUserId,
            kind: "fact_flag",
            title: `A fact was flagged on ${comparisonTitle(comparison)}`,
            body: `"${body.factLabel}" marked ${body.reason}.`,
            link: `/app/comparisons/${id}`,
            metadata: { comparisonId: id, flagId: row.id },
            dedupeKey: `flag:${row.id}`,
          }).catch(() => false);
        }
        captureServerEvent(auth.userId, "fact_flagged", { comparison_id: id, reason: body.reason });
        return sendJson(response, { flag: { ...row, isMine: true, canManage: true, authorName: null, userId: undefined } }, 201);
      } catch (error) {
        if (isUniqueViolationError(error)) throw httpError(409, "You already flagged this fact.", "ALREADY_FLAGGED");
        throw error;
      }
    }

    const flagId = queryParam(request, "flagId");
    if (!flagId || !isUuid(flagId)) throw httpError(400, "flagId is required.");
    const [flag] = await db.select().from(factFlags).where(and(eq(factFlags.id, flagId), eq(factFlags.comparisonId, id))).limit(1);
    if (!flag) throw httpError(404, "Flag not found.");
    const mayManage = flag.userId === auth.userId || (await canMutateComparison(db, auth.userId, id));
    if (!mayManage) throw httpError(403, "You cannot change this flag.");

    if (request.method === "PATCH") {
      const body = StatusSchema.parse(request.body ?? {});
      const [row] = await db
        .update(factFlags)
        .set(
          body.status === "resolved"
            ? { status: "resolved", resolvedBy: auth.userId, resolvedAt: new Date() }
            : { status: "open", resolvedBy: null, resolvedAt: null },
        )
        .where(eq(factFlags.id, flagId))
        .returning();
      return sendJson(response, { flag: { ...row, userId: undefined } });
    }
    if (request.method === "DELETE") {
      await db.delete(factFlags).where(eq(factFlags.id, flagId));
      return sendJson(response, { deleted: true });
    }
    return methodNotAllowed(response, ["GET", "POST", "PATCH", "DELETE"]);
  } catch (error) {
    if (isUniqueViolationError(error)) return sendJson(response, { error: "This fact already has an open flag from you." }, 409);
    return sendRouteError(response, error, "Unable to manage fact flags.");
  }
}
