/**
 * Comparison templates — the user's own reusable research setups, optionally
 * shared with a workspace they belong to. Built-in templates live in
 * src/lib/comparisonTemplates.ts and ship with the client.
 *
 *   GET    /api/comparison-templates           { mine, shared }
 *   POST   /api/comparison-templates
 *   PATCH  /api/comparison-templates/:id       (owner)
 *   DELETE /api/comparison-templates/:id       (owner)
 *   POST   /api/comparison-templates/:id/use   (owner or workspace member)
 */
import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth.js";
import { canAccessWorkspace, getAccessibleWorkspaceIds } from "../_lib/db-auth.js";
import { sendJson } from "../_lib/sideby.js";
import { captureServerEvent } from "../_lib/analytics.js";
import { CleanString, httpError, methodNotAllowed, queryParam, requireUuidParam, sendRouteError } from "../_lib/route-utils.js";
import { MustHavesSchema, WeightsSchema } from "./priority-profiles.js";
import { createDbClient } from "../../src/db/index.js";
import { comparisonTemplates } from "../../src/db/schema.js";
import { isValidTemplatePattern } from "../../src/lib/comparisonTemplates.js";

const MAX_TEMPLATES = 50;

const BaseSchema = z.object({
  name: CleanString(1, 80),
  description: CleanString(0, 300).optional().nullable(),
  category: z.string().trim().regex(/^[a-z_]{2,40}$/).default("general_research"),
  queryPattern: CleanString(3, 300).refine(isValidTemplatePattern, { message: "The pattern must contain both {a} and {b}." }),
  criteria: z.array(CleanString(1, 60)).max(12).default([]),
  weights: WeightsSchema.default({}),
  mustHaves: MustHavesSchema.default([]),
  workspaceId: z.string().uuid().nullable().optional(),
  sharedWithWorkspace: z.boolean().default(false),
});

const UpdateSchema = BaseSchema.partial().refine((value) => Object.keys(value).length > 0, { message: "Nothing to update." });

const serialize = (row: typeof comparisonTemplates.$inferSelect, userId: string) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  category: row.category,
  queryPattern: row.queryPattern,
  criteria: row.criteria ?? [],
  weights: row.weights ?? {},
  mustHaves: row.mustHaves ?? [],
  workspaceId: row.workspaceId,
  sharedWithWorkspace: row.sharedWithWorkspace,
  usageCount: row.usageCount,
  isOwner: row.userId === userId,
  updatedAt: row.updatedAt.toISOString(),
});

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();
    const hasId = Boolean(queryParam(request, "id"));
    const sub = queryParam(request, "sub");

    if (!hasId) {
      if (request.method === "GET") {
        const [mine, workspaceIds] = await Promise.all([
          db
            .select()
            .from(comparisonTemplates)
            .where(eq(comparisonTemplates.userId, auth.userId))
            .orderBy(desc(comparisonTemplates.updatedAt))
            .limit(MAX_TEMPLATES),
          getAccessibleWorkspaceIds(db, auth.userId),
        ]);
        const shared = workspaceIds.length
          ? await db
              .select()
              .from(comparisonTemplates)
              .where(
                and(
                  inArray(comparisonTemplates.workspaceId, workspaceIds),
                  eq(comparisonTemplates.sharedWithWorkspace, true),
                  ne(comparisonTemplates.userId, auth.userId),
                ),
              )
              .orderBy(desc(comparisonTemplates.usageCount))
              .limit(MAX_TEMPLATES)
          : [];
        return sendJson(response, {
          mine: mine.map((row) => serialize(row, auth.userId)),
          shared: shared.map((row) => serialize(row, auth.userId)),
        });
      }
      if (request.method === "POST") {
        const body = BaseSchema.parse(request.body ?? {});
        if (body.workspaceId && !(await canAccessWorkspace(db, auth.userId, body.workspaceId))) throw httpError(404, "Workspace not found.");
        if (body.sharedWithWorkspace && !body.workspaceId) throw httpError(400, "Choose a workspace to share with.");
        const [{ value: existing }] = await db.select({ value: count() }).from(comparisonTemplates).where(eq(comparisonTemplates.userId, auth.userId));
        if (Number(existing) >= MAX_TEMPLATES) throw httpError(409, `You can keep up to ${MAX_TEMPLATES} templates.`, "TEMPLATE_LIMIT");
        const [row] = await db
          .insert(comparisonTemplates)
          .values({
            userId: auth.userId,
            workspaceId: body.workspaceId ?? null,
            name: body.name,
            description: body.description || null,
            category: body.category,
            queryPattern: body.queryPattern,
            criteria: body.criteria,
            weights: body.weights,
            mustHaves: body.mustHaves,
            sharedWithWorkspace: body.sharedWithWorkspace,
          })
          .returning();
        captureServerEvent(auth.userId, "comparison_template_created", { shared: body.sharedWithWorkspace });
        return sendJson(response, { template: serialize(row, auth.userId) }, 201);
      }
      return methodNotAllowed(response, ["GET", "POST"]);
    }

    const id = requireUuidParam(request, "id", "Template");
    const [row] = await db.select().from(comparisonTemplates).where(eq(comparisonTemplates.id, id)).limit(1);
    const isOwner = row?.userId === auth.userId;
    const isSharedMember =
      Boolean(row?.sharedWithWorkspace && row.workspaceId) && (await canAccessWorkspace(db, auth.userId, row!.workspaceId!));
    if (!row || (!isOwner && !isSharedMember)) throw httpError(404, "Template not found.");

    if (sub === "use") {
      if (request.method !== "POST") return methodNotAllowed(response, ["POST"]);
      await db
        .update(comparisonTemplates)
        .set({ usageCount: sql`${comparisonTemplates.usageCount} + 1` })
        .where(eq(comparisonTemplates.id, id));
      captureServerEvent(auth.userId, "comparison_template_used", { template_id: id, owner: isOwner });
      return sendJson(response, { used: true });
    }
    if (sub) throw httpError(404, "Not found.");
    if (!isOwner) throw httpError(403, "Only the template's author can change it.");

    if (request.method === "PATCH") {
      const body = UpdateSchema.parse(request.body ?? {});
      const workspaceId = body.workspaceId !== undefined ? body.workspaceId : row.workspaceId;
      if (body.workspaceId && !(await canAccessWorkspace(db, auth.userId, body.workspaceId))) throw httpError(404, "Workspace not found.");
      const shared = body.sharedWithWorkspace ?? row.sharedWithWorkspace;
      if (shared && !workspaceId) throw httpError(400, "Choose a workspace to share with.");
      const patch: Partial<typeof comparisonTemplates.$inferInsert> = { updatedAt: new Date() };
      for (const key of ["name", "category", "queryPattern", "criteria", "weights", "mustHaves", "sharedWithWorkspace"] as const) {
        if (body[key] !== undefined) (patch as Record<string, unknown>)[key] = body[key];
      }
      if (body.description !== undefined) patch.description = body.description || null;
      if (body.workspaceId !== undefined) patch.workspaceId = body.workspaceId;
      const [updated] = await db.update(comparisonTemplates).set(patch).where(eq(comparisonTemplates.id, id)).returning();
      return sendJson(response, { template: serialize(updated, auth.userId) });
    }
    if (request.method === "DELETE") {
      await db.delete(comparisonTemplates).where(eq(comparisonTemplates.id, id));
      return sendJson(response, { deleted: true });
    }
    return methodNotAllowed(response, ["PATCH", "DELETE"]);
  } catch (error) {
    return sendRouteError(response, error, "Unable to manage templates.");
  }
}
