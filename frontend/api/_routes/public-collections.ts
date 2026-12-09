/**
 * GET /api/public/collections/:slug — anonymous, read-only shared collection.
 * Only items that are themselves publicly servable are returned.
 */
import { and, eq } from "drizzle-orm";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { sendJson } from "../_lib/sideby.js";
import { buildPublicCollectionView } from "../_lib/collections.js";
import { checkRateLimit, configuredQuota } from "../_lib/rate-limit.js";
import { getClientIp } from "../_lib/route-guard.js";
import { httpError, methodNotAllowed, queryParam, sendRouteError } from "../_lib/route-utils.js";
import { createDbClient } from "../../src/db/index.js";
import { collections } from "../../src/db/schema.js";

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") return methodNotAllowed(response, ["GET"]);
  try {
    const slug = queryParam(request, "slug");
    if (!slug || !/^[a-z0-9]{8,32}$/.test(slug)) throw httpError(404, "Collection not found.");
    const ip = getClientIp(request);
    if (ip) {
      const burst = await checkRateLimit("ip", ip, "public-collection-read", configuredQuota("PUBLIC_SLUG_RPM", 120)).catch(() => ({
        allowed: true as const,
        resetAt: Date.now(),
      }));
      if (!burst.allowed) throw httpError(429, "Too many requests. Please slow down.", "RATE_LIMITED");
    }
    const db = createDbClient();
    const [collection] = await db
      .select()
      .from(collections)
      .where(and(eq(collections.shareSlug, slug), eq(collections.isPublic, true)))
      .limit(1);
    if (!collection) throw httpError(404, "Collection not found.");
    const view = await buildPublicCollectionView(db, collection.id);
    response.setHeader("Cache-Control", "private, no-store, max-age=0, must-revalidate");
    return sendJson(response, {
      collection: {
        name: collection.name,
        description: collection.description,
        color: collection.color,
        updatedAt: collection.updatedAt.toISOString(),
      },
      items: view.items,
      leaderboard: view.leaderboard,
    });
  } catch (error) {
    return sendRouteError(response, error, "Unable to load this collection.");
  }
}
