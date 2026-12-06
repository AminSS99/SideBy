/**
 * GET /api/ai-ledger?days=30 — the caller's AI spend: estimated provider cost
 * and tokens per day, per category, and the costliest comparisons. Figures
 * are the pipeline's own per-call cost estimates stored on each comparison.
 */
import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth.js";
import { sendJson } from "../_lib/sideby.js";
import { methodNotAllowed, queryParam, sendRouteError } from "../_lib/route-utils.js";
import { createDbClient } from "../../src/db/index.js";
import { comparisons } from "../../src/db/schema.js";

export type LedgerDay = { day: string; cost: number; tokens: number; comparisons: number };

/** Fill missing days with zeros so charts have a continuous axis. */
export const fillDays = (rows: LedgerDay[], days: number, now = new Date()): LedgerDay[] => {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const out: LedgerDay[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const day = date.toISOString().slice(0, 10);
    out.push(byDay.get(day) ?? { day, cost: 0, tokens: 0, comparisons: 0 });
  }
  return out;
};

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") return methodNotAllowed(response, ["GET"]);
  try {
    const auth = await requireAuth(request);
    const requested = Number(queryParam(request, "days") ?? 30);
    const days = Number.isFinite(requested) ? Math.min(Math.max(Math.round(requested), 7), 90) : 30;
    const since = new Date(Date.now() - days * 86_400_000);
    const db = createDbClient();
    const scope = and(eq(comparisons.clerkUserId, auth.userId), gte(comparisons.createdAt, since));
    const dayExpr = sql<string>`to_char(date_trunc('day', ${comparisons.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`;

    const [daily, categories, top, totals] = await Promise.all([
      db
        .select({
          day: dayExpr,
          cost: sql<number>`coalesce(sum(${comparisons.totalCost}), 0)::float`,
          tokens: sql<number>`coalesce(sum(coalesce(${comparisons.aiTokensIn}, 0) + coalesce(${comparisons.aiTokensOut}, 0)), 0)::int`,
          comparisons: sql<number>`count(*)::int`,
        })
        .from(comparisons)
        .where(scope)
        .groupBy(dayExpr),
      db
        .select({
          category: comparisons.taxonomyCategory,
          cost: sql<number>`coalesce(sum(${comparisons.totalCost}), 0)::float`,
          comparisons: sql<number>`count(*)::int`,
        })
        .from(comparisons)
        .where(scope)
        .groupBy(comparisons.taxonomyCategory),
      db
        .select({
          id: comparisons.id,
          query: comparisons.query,
          status: comparisons.status,
          cost: sql<number>`${comparisons.totalCost}::float`,
          tokensIn: comparisons.aiTokensIn,
          tokensOut: comparisons.aiTokensOut,
          searches: comparisons.searchesUsed,
          createdAt: comparisons.createdAt,
        })
        .from(comparisons)
        .where(and(scope, isNotNull(comparisons.totalCost)))
        .orderBy(desc(comparisons.totalCost))
        .limit(5),
      db
        .select({
          cost: sql<number>`coalesce(sum(${comparisons.totalCost}), 0)::float`,
          tokensIn: sql<number>`coalesce(sum(${comparisons.aiTokensIn}), 0)::int`,
          tokensOut: sql<number>`coalesce(sum(${comparisons.aiTokensOut}), 0)::int`,
          searches: sql<number>`coalesce(sum(${comparisons.searchesUsed}), 0)::int`,
          count: sql<number>`count(*)::int`,
          reused: sql<number>`count(*) filter (where ${comparisons.reuseSourceId} is not null)::int`,
        })
        .from(comparisons)
        .where(scope),
    ]);

    const total = totals[0] ?? { cost: 0, tokensIn: 0, tokensOut: 0, searches: 0, count: 0, reused: 0 };
    return sendJson(response, {
      days,
      daily: fillDays(daily.map((row) => ({ day: row.day, cost: Number(row.cost), tokens: Number(row.tokens), comparisons: Number(row.comparisons) })), days),
      categories: categories.map((row) => ({ category: row.category, cost: Number(row.cost), comparisons: Number(row.comparisons) })).sort((x, y) => y.cost - x.cost),
      top: top.map((row) => ({ ...row, cost: Number(row.cost), createdAt: row.createdAt.toISOString() })),
      totals: {
        cost: Number(total.cost),
        tokensIn: Number(total.tokensIn),
        tokensOut: Number(total.tokensOut),
        searches: Number(total.searches),
        comparisons: Number(total.count),
        reused: Number(total.reused),
        averageCost: Number(total.count) ? Number(total.cost) / Number(total.count) : 0,
      },
    });
  } catch (error) {
    return sendRouteError(response, error, "Unable to load the AI ledger.");
  }
}
