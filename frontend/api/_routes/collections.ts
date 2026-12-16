/**
 * Collections API (owner-only).
 *
 *   GET    /api/collections[?comparisonId=]   list (with membership flag)
 *   POST   /api/collections                   create
 *   GET    /api/collections/:id               detail + items + leaderboard
 *   PATCH  /api/collections/:id               rename / recolor / share toggle
 *   DELETE /api/collections/:id               delete
 *   POST   /api/collections/:id/items         add a comparison
 *   DELETE /api/collections/:id/items?comparisonId=  remove a comparison
 */
import { and, count, desc, eq, max } from "drizzle-orm";
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth.js";
import { canAccessComparisonAsMember } from "../_lib/db-auth.js";
import { sendJson } from "../_lib/sideby.js";
import { captureServerEvent } from "../_lib/analytics.js";
import { publishUserSyncEvent } from "../_lib/sync-bus.js";
import { notifySilentDeviceSync } from "../_lib/push.js";
import {
  COLLECTION_COLORS,
  MAX_COLLECTIONS_PER_USER,
  MAX_ITEMS_PER_COLLECTION,
  buildOwnerCollectionView,
  collectionIdsContaining,
  countItems,
  generateShareSlug,
  getOwnedCollection,
} from "../_lib/collections.js";
import { CleanString, httpError, isUuid, methodNotAllowed, queryParam, requireUuidParam, sendRouteError } from "../_lib/route-utils.js";
import { createDbClient } from "../../src/db/index.js";
import { collectionItems, collections } from "../../src/db/schema.js";

const CreateSchema = z.object({
  name: CleanString(1, 80),
  description: CleanString(0, 500).optional().nullable(),
  color: z.enum(COLLECTION_COLORS).optional(),
});

const UpdateSchema = z
  .object({
    name: CleanString(1, 80).optional(),
    description: CleanString(0, 500).optional().nullable(),
    color: z.enum(COLLECTION_COLORS).optional(),
    isPublic: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to update." });

const AddItemSchema = z.object({
  comparisonId: z.string().uuid(),
  note: CleanString(0, 500).optional().nullable(),
});

const serialize = (row: typeof collections.$inferSelect, extra: Record<string, unknown> = {}) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  color: row.color,
  isPublic: row.isPublic,
  shareSlug: row.isPublic ? row.shareSlug : null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  ...extra,
});

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();
    const id = queryParam(request, "id");
    const sub = queryParam(request, "sub");

    if (!id) {
      if (request.method === "GET") {
        const rows = await db
          .select()
          .from(collections)
          .where(eq(collections.ownerUserId, auth.userId))
          .orderBy(desc(collections.updatedAt))
          .limit(MAX_COLLECTIONS_PER_USER);
        const counts = await countItems(db, rows.map((row) => row.id));
        const comparisonId = queryParam(request, "comparisonId");
        const containing = comparisonId && isUuid(comparisonId) ? await collectionIdsContaining(db, auth.userId, comparisonId) : null;
        return sendJson(response, {
          collections: rows.map((row) =>
            serialize(row, { itemCount: counts.get(row.id) ?? 0, ...(containing ? { containsComparison: containing.has(row.id) } : {}) }),
          ),
        });
      }
      if (request.method === "POST") {
        const body = CreateSchema.parse(request.body ?? {});
        const [{ value: existing }] = await db.select({ value: count() }).from(collections).where(eq(collections.ownerUserId, auth.userId));
        if (Number(existing) >= MAX_COLLECTIONS_PER_USER) throw httpError(409, `You can keep up to ${MAX_COLLECTIONS_PER_USER} collections.`, "COLLECTION_LIMIT");
        const [row] = await db
          .insert(collections)
          .values({ ownerUserId: auth.userId, name: body.name, description: body.description || null, color: body.color ?? "amber" })
          .returning();
        captureServerEvent(auth.userId, "collection_created", { collection_id: row.id });
        await Promise.all([
          publishUserSyncEvent(auth.userId, { type: "collection.updated", entityId: row.id }),
          notifySilentDeviceSync(auth.userId, "collection.updated", null, db),
        ]).catch(() => undefined);
        return sendJson(response, { collection: serialize(row, { itemCount: 0 }) }, 201);
      }
      return methodNotAllowed(response, ["GET", "POST"]);
    }

    const collectionId = requireUuidParam(request, "id", "Collection");
    const collection = await getOwnedCollection(db, auth.userId, collectionId);
    if (!collection) throw httpError(404, "Collection not found.");

    if (sub === "items") {
      if (request.method === "POST") {
        const body = AddItemSchema.parse(request.body ?? {});
        if (!(await canAccessComparisonAsMember(db, auth.userId, body.comparisonId))) throw httpError(404, "Comparison not found.");
        const [{ value: itemCount }] = await db
          .select({ value: count() })
          .from(collectionItems)
          .where(eq(collectionItems.collectionId, collectionId));
        if (Number(itemCount) >= MAX_ITEMS_PER_COLLECTION) throw httpError(409, `A collection holds up to ${MAX_ITEMS_PER_COLLECTION} comparisons.`, "COLLECTION_FULL");
        const [{ value: lastPosition }] = await db
          .select({ value: max(collectionItems.position) })
          .from(collectionItems)
          .where(eq(collectionItems.collectionId, collectionId));
        const inserted = await db
          .insert(collectionItems)
          .values({ collectionId, comparisonId: body.comparisonId, addedBy: auth.userId, note: body.note || null, position: Number(lastPosition ?? 0) + 1 })
          .onConflictDoNothing()
          .returning({ comparisonId: collectionItems.comparisonId });
        await db.update(collections).set({ updatedAt: new Date() }).where(eq(collections.id, collectionId));
        if (inserted.length) captureServerEvent(auth.userId, "collection_item_added", { collection_id: collectionId });
        await Promise.all([
          publishUserSyncEvent(auth.userId, { type: "collection.updated", entityId: collectionId }),
          notifySilentDeviceSync(auth.userId, "collection.updated", body.comparisonId, db),
        ]).catch(() => undefined);
        return sendJson(response, { added: inserted.length > 0 }, inserted.length ? 201 : 200);
      }
      if (request.method === "DELETE") {
        const comparisonId = queryParam(request, "comparisonId");
        if (!comparisonId || !isUuid(comparisonId)) throw httpError(400, "comparisonId is required.");
        await db
          .delete(collectionItems)
          .where(and(eq(collectionItems.collectionId, collectionId), eq(collectionItems.comparisonId, comparisonId)));
        await db.update(collections).set({ updatedAt: new Date() }).where(eq(collections.id, collectionId));
        await Promise.all([
          publishUserSyncEvent(auth.userId, { type: "collection.updated", entityId: collectionId }),
          notifySilentDeviceSync(auth.userId, "collection.updated", comparisonId, db),
        ]).catch(() => undefined);
        return sendJson(response, { removed: true });
      }
      return methodNotAllowed(response, ["POST", "DELETE"]);
    }
    if (sub) throw httpError(404, "Not found.");

    if (request.method === "GET") {
      const view = await buildOwnerCollectionView(db, auth.userId, collectionId);
      return sendJson(response, { collection: serialize(collection, { itemCount: view.items.length }), ...view });
    }
    if (request.method === "PATCH") {
      const body = UpdateSchema.parse(request.body ?? {});
      const patch: Partial<typeof collections.$inferInsert> = { updatedAt: new Date() };
      if (body.name !== undefined) patch.name = body.name;
      if (body.description !== undefined) patch.description = body.description || null;
      if (body.color !== undefined) patch.color = body.color;
      if (body.isPublic !== undefined) {
        patch.isPublic = body.isPublic;
        // Reuse the slug while it exists so re-sharing keeps old links; a
        // fresh slug is minted only the first time.
        if (body.isPublic && !collection.shareSlug) patch.shareSlug = generateShareSlug();
      }
      const [row] = await db.update(collections).set(patch).where(eq(collections.id, collectionId)).returning();
      if (body.isPublic !== undefined) captureServerEvent(auth.userId, body.isPublic ? "collection_shared" : "collection_unshared", { collection_id: collectionId });
      await Promise.all([
        publishUserSyncEvent(auth.userId, { type: "collection.updated", entityId: collectionId }),
        notifySilentDeviceSync(auth.userId, "collection.updated", null, db),
      ]).catch(() => undefined);
      return sendJson(response, { collection: serialize(row) });
    }
    if (request.method === "DELETE") {
      await db.delete(collections).where(eq(collections.id, collectionId));
      await Promise.all([
        publishUserSyncEvent(auth.userId, { type: "collection.updated", entityId: collectionId }),
        notifySilentDeviceSync(auth.userId, "collection.updated", null, db),
      ]).catch(() => undefined);
      return sendJson(response, { deleted: true });
    }
    return methodNotAllowed(response, ["GET", "PATCH", "DELETE"]);
  } catch (error) {
    return sendRouteError(response, error, "Unable to manage collections.");
  }
}
