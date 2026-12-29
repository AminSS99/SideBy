/** Shared lookups for comparison-scoped collaboration routes. */
import { eq } from "drizzle-orm";
import type { DbClient } from "../../src/db/index.js";
import { comparisons } from "../../src/db/schema.js";
import { canAccessWorkspace } from "./db-auth.js";
import { httpError } from "./route-utils.js";
import type { InsightResult } from "../../src/lib/insights/index.js";

export type ComparisonRow = {
  id: string;
  query: string;
  status: string;
  clerkUserId: string | null;
  workspaceId: string | null;
  taxonomyCategory: string;
  result: InsightResult | null;
};

/** Member-only access (owner or workspace member) — never granted by public visibility. */
export async function requireMemberComparison(
  db: DbClient,
  userId: string,
  comparisonId: string,
  options?: { includeResult?: boolean },
): Promise<ComparisonRow> {
  if (!userId) throw httpError(404, "Comparison not found.");
  const includeResult = options?.includeResult !== false;
  const [row] = await db
    .select({
      id: comparisons.id,
      query: comparisons.query,
      status: comparisons.status,
      clerkUserId: comparisons.clerkUserId,
      workspaceId: comparisons.workspaceId,
      taxonomyCategory: comparisons.taxonomyCategory,
      ...(includeResult ? { result: comparisons.result } : {}),
    })
    .from(comparisons)
    .where(eq(comparisons.id, comparisonId))
    .limit(1);
  if (!row) throw httpError(404, "Comparison not found.");
  const allowed = row.workspaceId
    ? await canAccessWorkspace(db, userId, row.workspaceId)
    : row.clerkUserId === userId;
  if (!allowed) throw httpError(404, "Comparison not found.");
  return {
    ...row,
    result: includeResult ? ((row as { result?: unknown }).result as InsightResult | null) ?? null : null,
  };
}

export const entityName = (row: ComparisonRow, key: "a" | "b") => row.result?.entities?.[key]?.name?.trim() || key.toUpperCase();

export const comparisonTitle = (row: ComparisonRow) => {
  const a = row.result?.entities?.a?.name;
  const b = row.result?.entities?.b?.name;
  return a && b ? `${a} vs ${b}` : row.query.slice(0, 80);
};
