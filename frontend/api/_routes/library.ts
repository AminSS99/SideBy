/**
 * GET /api/library — server-side search across the caller's full comparison
 * history (own + accessible workspaces), with filters, facets and paging.
 *
 * q          text over the question and both entity names
 * status     completed | running | failed
 * category   taxonomy category id
 * visibility private | team | public
 * favorite   "1"
 * collection collection id (owned by caller)
 * from, to   ISO dates (createdAt)
 * sort       recent | oldest | sources | confidence | cost
 * page, pageSize (≤ 50)
 */
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth.js";
import { getAccessibleWorkspaces } from "../_lib/db-auth.js";
import { sendJson } from "../_lib/sideby.js";
import { methodNotAllowed, sendRouteError } from "../_lib/route-utils.js";
import { createDbClient } from "../../src/db/index.js";
import { collectionItems, collections, comparisons } from "../../src/db/schema.js";

const QuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(["completed", "running", "failed"]).optional(),
  category: z.string().trim().regex(/^[a-z_]{2,40}$/).optional(),
  visibility: z.enum(["private", "team", "public"]).optional(),
  favorite: z.enum(["1", "0"]).optional(),
  collection: z.string().uuid().optional(),
  from: z.string().datetime({ offset: true }).or(z.string().date()).optional(),
  to: z.string().datetime({ offset: true }).or(z.string().date()).optional(),
  sort: z.enum(["recent", "oldest", "sources", "confidence", "cost"]).default("recent"),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

/** Escape LIKE wildcards so user text is matched literally. */
export const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") return methodNotAllowed(response, ["GET"]);
  try {
    const auth = await requireAuth(request);
    const params = QuerySchema.parse(
      Object.fromEntries(Object.entries(request.query ?? {}).map(([key, value]) => [key, first(value)]).filter(([, value]) => value !== undefined && value !== "")),
    );
    const db = createDbClient();
    const workspaceIds = (await getAccessibleWorkspaces(db, auth.userId)).map((workspace) => workspace.id);
    const access = workspaceIds.length
      ? or(inArray(comparisons.workspaceId, workspaceIds), and(isNull(comparisons.workspaceId), eq(comparisons.clerkUserId, auth.userId)))!
      : and(isNull(comparisons.workspaceId), eq(comparisons.clerkUserId, auth.userId))!;

    const entityA = sql<string | null>`${comparisons.result}->'entities'->'a'->>'name'`;
    const entityB = sql<string | null>`${comparisons.result}->'entities'->'b'->>'name'`;
    const filters: SQL[] = [access];
    if (params.q) {
      const like = `%${escapeLike(params.q)}%`;
      filters.push(or(ilike(comparisons.query, like), sql`${entityA} ilike ${like}`, sql`${entityB} ilike ${like}`)!);
    }
    if (params.status === "running") filters.push(inArray(comparisons.status, ["queued", "running"]));
    else if (params.status) filters.push(eq(comparisons.status, params.status));
    if (params.category) filters.push(eq(comparisons.taxonomyCategory, params.category));
    if (params.visibility) filters.push(eq(comparisons.visibility, params.visibility));
    if (params.favorite === "1") filters.push(eq(comparisons.isFavorited, true));
    if (params.from) filters.push(gte(comparisons.createdAt, new Date(params.from)));
    if (params.to) {
      const to = new Date(params.to);
      // A bare date means "through the end of that day".
      if (/^\d{4}-\d{2}-\d{2}$/.test(params.to)) to.setUTCHours(23, 59, 59, 999);
      filters.push(lte(comparisons.createdAt, to));
    }
    if (params.collection) {
      filters.push(
        inArray(
          comparisons.id,
          db
            .select({ id: collectionItems.comparisonId })
            .from(collectionItems)
            .innerJoin(collections, eq(collectionItems.collectionId, collections.id))
            .where(and(eq(collections.id, params.collection), eq(collections.ownerUserId, auth.userId))),
        ),
      );
    }
    const where = and(...filters);
    const order = {
      recent: [desc(comparisons.updatedAt)],
      oldest: [asc(comparisons.createdAt)],
      sources: [desc(comparisons.sourceCount), desc(comparisons.updatedAt)],
      confidence: [sql`${comparisons.overallConfidence} desc nulls last`, desc(comparisons.updatedAt)],
      cost: [sql`${comparisons.totalCost} desc nulls last`, desc(comparisons.updatedAt)],
    }[params.sort];

    const [rows, totalRows, categoryFacets, statusFacets] = await Promise.all([
      db
        .select({
          id: comparisons.id,
          query: comparisons.query,
          slug: comparisons.slug,
          status: comparisons.status,
          visibility: comparisons.visibility,
          isFavorited: comparisons.isFavorited,
          category: comparisons.taxonomyCategory,
          sourceCount: comparisons.sourceCount,
          factsCount: comparisons.factsCount,
          confidence: sql<number | null>`${comparisons.overallConfidence}::float`,
          cost: sql<number | null>`${comparisons.totalCost}::float`,
          entityA,
          entityB,
          bestOverall: sql<string | null>`${comparisons.result}->'verdict'->>'bestOverall'`,
          createdAt: comparisons.createdAt,
          updatedAt: comparisons.updatedAt,
        })
        .from(comparisons)
        .where(where)
        .orderBy(...order)
        .limit(params.pageSize)
        .offset((params.page - 1) * params.pageSize),
      db.select({ count: sql<number>`count(*)::int` }).from(comparisons).where(where),
      db
        .select({ key: comparisons.taxonomyCategory, count: sql<number>`count(*)::int` })
        .from(comparisons)
        .where(access)
        .groupBy(comparisons.taxonomyCategory),
      db
        .select({ key: comparisons.status, count: sql<number>`count(*)::int` })
        .from(comparisons)
        .where(access)
        .groupBy(comparisons.status),
    ]);

    const total = Number(totalRows[0]?.count ?? 0);
    return sendJson(response, {
      items: rows.map((row) => ({
        ...row,
        status: row.status === "queued" ? "running" : row.status,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      page: params.page,
      pageSize: params.pageSize,
      total,
      pages: Math.max(1, Math.ceil(total / params.pageSize)),
      facets: {
        categories: categoryFacets.map((row) => ({ key: row.key, count: Number(row.count) })).sort((x, y) => y.count - x.count),
        statuses: statusFacets.map((row) => ({ key: row.key === "queued" ? "running" : row.key, count: Number(row.count) })),
      },
    });
  } catch (error) {
    return sendRouteError(response, error, "Unable to search your library.");
  }
}
