/**
 * Priority profiles — saved, reusable personal decision criteria.
 *
 *   GET    /api/priority-profiles
 *   POST   /api/priority-profiles
 *   PATCH  /api/priority-profiles/:id
 *   DELETE /api/priority-profiles/:id
 */
import { and, asc, count, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth.js";
import { sendJson, isUniqueViolationError } from "../_lib/sideby.js";
import { captureServerEvent } from "../_lib/analytics.js";
import { publishUserSyncEvent } from "../_lib/sync-bus.js";
import { notifySilentDeviceSync } from "../_lib/push.js";
import { CleanString, httpError, methodNotAllowed, queryParam, requireUuidParam, sendRouteError } from "../_lib/route-utils.js";
import { createDbClient } from "../../src/db/index.js";
import { priorityProfiles } from "../../src/db/schema.js";

export const MAX_PROFILES = 20;

export const WeightsSchema = z
  .record(CleanString(1, 60), z.number().min(0).max(10))
  .refine((value) => Object.keys(value).length <= 40, { message: "Up to 40 weighted criteria." });

export const MustHavesSchema = z.array(CleanString(1, 60)).max(12);

export const BudgetSchema = z.object({
  amount: z.number().min(0).max(10_000_000),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code."),
  period: z.enum(["one_time", "month", "year"]),
});

const CreateSchema = z.object({
  name: CleanString(1, 60),
  description: CleanString(0, 300).optional().nullable(),
  weights: WeightsSchema.default({}),
  mustHaves: MustHavesSchema.default([]),
  budget: BudgetSchema.nullable().optional(),
  isDefault: z.boolean().optional(),
});

const UpdateSchema = CreateSchema.partial().refine((value) => Object.keys(value).length > 0, { message: "Nothing to update." });

const serialize = (row: typeof priorityProfiles.$inferSelect) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  weights: row.weights ?? {},
  mustHaves: row.mustHaves ?? [],
  budget: row.budget ?? null,
  isDefault: row.isDefault,
  updatedAt: row.updatedAt.toISOString(),
});

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();
    const hasId = Boolean(queryParam(request, "id"));

    const clearOtherDefaults = (keepId: string | null) =>
      db
        .update(priorityProfiles)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          keepId
            ? and(eq(priorityProfiles.userId, auth.userId), eq(priorityProfiles.isDefault, true), ne(priorityProfiles.id, keepId))
            : and(eq(priorityProfiles.userId, auth.userId), eq(priorityProfiles.isDefault, true)),
        );

    if (!hasId) {
      if (request.method === "GET") {
        const rows = await db
          .select()
          .from(priorityProfiles)
          .where(eq(priorityProfiles.userId, auth.userId))
          .orderBy(asc(priorityProfiles.name))
          .limit(MAX_PROFILES);
        return sendJson(response, { profiles: rows.map(serialize) });
      }
      if (request.method === "POST") {
        const body = CreateSchema.parse(request.body ?? {});
        const [{ value: existing }] = await db.select({ value: count() }).from(priorityProfiles).where(eq(priorityProfiles.userId, auth.userId));
        if (Number(existing) >= MAX_PROFILES) throw httpError(409, `You can keep up to ${MAX_PROFILES} priority profiles.`, "PROFILE_LIMIT");
        const makeDefault = body.isDefault ?? Number(existing) === 0;
        if (makeDefault) await clearOtherDefaults(null);
        try {
          const [row] = await db
            .insert(priorityProfiles)
            .values({
              userId: auth.userId,
              name: body.name,
              description: body.description || null,
              weights: body.weights,
              mustHaves: body.mustHaves,
              budget: body.budget ?? null,
              isDefault: makeDefault,
            })
            .returning();
          captureServerEvent(auth.userId, "priority_profile_created", { criteria: Object.keys(body.weights).length, has_budget: Boolean(body.budget) });
          await Promise.all([
            publishUserSyncEvent(auth.userId, { type: "priority_profile.updated", entityId: row.id }),
            notifySilentDeviceSync(auth.userId, "priority_profile.updated", null, db),
          ]).catch(() => undefined);
          return sendJson(response, { profile: serialize(row) }, 201);
        } catch (error) {
          if (isUniqueViolationError(error)) throw httpError(409, "A profile with that name already exists.", "PROFILE_EXISTS");
          throw error;
        }
      }
      return methodNotAllowed(response, ["GET", "POST"]);
    }

    const id = requireUuidParam(request, "id", "Profile");
    const [existing] = await db
      .select()
      .from(priorityProfiles)
      .where(and(eq(priorityProfiles.id, id), eq(priorityProfiles.userId, auth.userId)))
      .limit(1);
    if (!existing) throw httpError(404, "Profile not found.");

    if (request.method === "PATCH") {
      const body = UpdateSchema.parse(request.body ?? {});
      if (body.isDefault) await clearOtherDefaults(id);
      const patch: Partial<typeof priorityProfiles.$inferInsert> = { updatedAt: new Date() };
      if (body.name !== undefined) patch.name = body.name;
      if (body.description !== undefined) patch.description = body.description || null;
      if (body.weights !== undefined) patch.weights = body.weights;
      if (body.mustHaves !== undefined) patch.mustHaves = body.mustHaves;
      if (body.budget !== undefined) patch.budget = body.budget ?? null;
      if (body.isDefault !== undefined) patch.isDefault = body.isDefault;
      try {
        const [row] = await db.update(priorityProfiles).set(patch).where(eq(priorityProfiles.id, id)).returning();
        await Promise.all([
          publishUserSyncEvent(auth.userId, { type: "priority_profile.updated", entityId: row.id }),
          notifySilentDeviceSync(auth.userId, "priority_profile.updated", null, db),
        ]).catch(() => undefined);
        return sendJson(response, { profile: serialize(row) });
      } catch (error) {
        if (isUniqueViolationError(error)) throw httpError(409, "A profile with that name already exists.", "PROFILE_EXISTS");
        throw error;
      }
    }
    if (request.method === "DELETE") {
      await db.delete(priorityProfiles).where(eq(priorityProfiles.id, id));
      await Promise.all([
        publishUserSyncEvent(auth.userId, { type: "priority_profile.updated", entityId: id }),
        notifySilentDeviceSync(auth.userId, "priority_profile.updated", null, db),
      ]).catch(() => undefined);
      return sendJson(response, { deleted: true });
    }
    return methodNotAllowed(response, ["PATCH", "DELETE"]);
  } catch (error) {
    return sendRouteError(response, error, "Unable to manage priority profiles.");
  }
}
