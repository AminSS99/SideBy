/**
 * Collections: user-curated groups of comparisons with a computed
 * multi-entity leaderboard, optionally shared through an unguessable slug.
 *
 * Public reads re-check every item against the same publication gate the
 * public comparison page uses, so a collection can never expose a comparison
 * that is not itself publicly servable.
 */
import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { DbClient } from "../../src/db/index.js";
import {
  aiRuns,
  collectionItems,
  collections,
  comparisonFacts,
  comparisons,
  comparisonSources,
} from "../../src/db/schema.js";
import { buildLeaderboard, pairOutcomeFromResult, type LeaderboardRow, type PairwiseMatch } from "../../src/lib/insights/index.js";
import { projectPublicResult } from "../../src/lib/publicComparison.js";
import { assessPublishEligibility, isRetrievableCitation } from "./public-eligibility.js";
import { getAccessibleWorkspaceIds } from "./db-auth.js";

export const MAX_COLLECTIONS_PER_USER = 50;
export const MAX_ITEMS_PER_COLLECTION = 100;
export const COLLECTION_COLORS = ["amber", "stone", "emerald", "sky", "violet", "rose"] as const;

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
export const generateShareSlug = (length = 12): string => {
  const bytes = randomBytes(length);
  let slug = "";
  for (const byte of bytes) slug += ALPHABET[byte % ALPHABET.length];
  return slug;
};

export type CollectionItemView = {
  comparisonId: string;
  query: string;
  slug: string;
  status: string;
  visibility: string;
  entityA: string | null;
  entityB: string | null;
  bestOverall: string | null;
  note: string | null;
  updatedAt: string;
  addedAt: string;
};

type ResultLike = {
  entities?: { a?: { name?: string }; b?: { name?: string } };
  verdict?: { bestOverall?: string };
  dimensions?: Array<{ subject: string; a: number; b: number; fullMark?: number }>;
  categories?: Array<{ name: string; winner: string; facts: Array<{ entity: string; label: string; value: string }> }>;
};

const asResult = (value: unknown): ResultLike | null => (value && typeof value === "object" ? (value as ResultLike) : null);

export async function getOwnedCollection(db: DbClient, userId: string, collectionId: string) {
  const [row] = await db
    .select()
    .from(collections)
    .where(and(eq(collections.id, collectionId), eq(collections.ownerUserId, userId)))
    .limit(1);
  return row ?? null;
}

async function loadItems(db: DbClient, collectionId: string) {
  return db
    .select({
      comparisonId: collectionItems.comparisonId,
      note: collectionItems.note,
      addedAt: collectionItems.createdAt,
      position: collectionItems.position,
      query: comparisons.query,
      slug: comparisons.slug,
      status: comparisons.status,
      visibility: comparisons.visibility,
      clerkUserId: comparisons.clerkUserId,
      workspaceId: comparisons.workspaceId,
      inputScope: comparisons.inputScope,
      result: comparisons.result,
      updatedAt: comparisons.updatedAt,
    })
    .from(collectionItems)
    .innerJoin(comparisons, eq(collectionItems.comparisonId, comparisons.id))
    .where(eq(collectionItems.collectionId, collectionId))
    .orderBy(asc(collectionItems.position), asc(collectionItems.createdAt));
}

const toItemView = (row: Awaited<ReturnType<typeof loadItems>>[number], result: ResultLike | null): CollectionItemView => ({
  comparisonId: row.comparisonId,
  query: row.query,
  slug: row.slug,
  status: row.status,
  visibility: row.visibility,
  entityA: result?.entities?.a?.name ?? null,
  entityB: result?.entities?.b?.name ?? null,
  bestOverall: result?.verdict?.bestOverall ?? null,
  note: row.note,
  updatedAt: row.updatedAt.toISOString(),
  addedAt: row.addedAt.toISOString(),
});

const leaderboardFrom = (rows: Array<{ id: string; result: ResultLike | null }>): LeaderboardRow[] => {
  const matches = rows
    .map(({ id, result }) => (result ? pairOutcomeFromResult(id, result as Parameters<typeof pairOutcomeFromResult>[1]) : null))
    .filter((match): match is PairwiseMatch => match !== null);
  return buildLeaderboard(matches);
};

/** Owner view: every item the owner can still access as a member. */
export async function buildOwnerCollectionView(db: DbClient, userId: string, collectionId: string) {
  const [rows, accessibleWorkspaceIds] = await Promise.all([
    loadItems(db, collectionId),
    getAccessibleWorkspaceIds(db, userId),
  ]);
  const workspaceSet = new Set(accessibleWorkspaceIds);
  // Access can be lost (left a workspace); such items stay hidden, not deleted.
  const visible = rows.filter((row) =>
    row.workspaceId ? workspaceSet.has(row.workspaceId) : row.clerkUserId === userId,
  );
  const items = visible.map((row) => toItemView(row, asResult(row.result)));
  const leaderboard = leaderboardFrom(
    visible.filter((row) => row.status === "completed").map((row) => ({ id: row.comparisonId, result: asResult(row.result) })),
  );
  return { items, leaderboard, hiddenCount: rows.length - visible.length };
}

/** Public view: only items that pass the public comparison gate, projected through the public allowlist. */
export async function buildPublicCollectionView(db: DbClient, collectionId: string) {
  const rows = await loadItems(db, collectionId);
  const candidates: Array<{
    row: (typeof rows)[number];
    projected: NonNullable<ReturnType<typeof projectPublicResult>>;
  }> = [];
  for (const row of rows) {
    if (row.visibility !== "public" || row.status !== "completed" || !row.result) continue;
    if (row.inputScope !== "public") continue;
    const projected = projectPublicResult({ ...(row.result as Record<string, unknown>), slug: row.slug });
    if (!projected) continue;
    candidates.push({ row, projected });
  }
  if (candidates.length === 0) return { items: [] as CollectionItemView[], leaderboard: [] as LeaderboardRow[] };

  const candidateIds = candidates.map((item) => item.row.comparisonId);
  const [runRows, factRows, sourceRows] = await Promise.all([
    db
      .select({ comparisonId: aiRuns.comparisonId })
      .from(aiRuns)
      .where(and(inArray(aiRuns.comparisonId, candidateIds), eq(aiRuns.status, "completed"))),
    db
      .select({ comparisonId: comparisonFacts.comparisonId, sourceUrl: comparisonFacts.sourceUrl })
      .from(comparisonFacts)
      .where(inArray(comparisonFacts.comparisonId, candidateIds)),
    db
      .select({
        comparisonId: comparisonSources.comparisonId,
        url: comparisonSources.url,
        canonicalUrl: comparisonSources.canonicalUrl,
      })
      .from(comparisonSources)
      .where(inArray(comparisonSources.comparisonId, candidateIds)),
  ]);

  const completedRunIds = new Set(runRows.map((run) => run.comparisonId));
  const factCounts = new Map<string, { cited: number; uncited: number }>();
  for (const fact of factRows) {
    const entry = factCounts.get(fact.comparisonId) ?? { cited: 0, uncited: 0 };
    if (isRetrievableCitation(fact.sourceUrl)) entry.cited += 1;
    else entry.uncited += 1;
    factCounts.set(fact.comparisonId, entry);
  }
  const sourceInventories = new Map<string, Set<string>>();
  for (const source of sourceRows) {
    let set = sourceInventories.get(source.comparisonId);
    if (!set) {
      set = new Set<string>();
      sourceInventories.set(source.comparisonId, set);
    }
    if (typeof source.url === "string" && source.url) set.add(source.url);
    if (typeof source.canonicalUrl === "string" && source.canonicalUrl) set.add(source.canonicalUrl);
  }

  const items: CollectionItemView[] = [];
  const scored: Array<{ id: string; result: ResultLike | null }> = [];
  for (const { row, projected } of candidates) {
    const counts = factCounts.get(row.comparisonId) ?? { cited: 0, uncited: 0 };
    const eligibility = assessPublishEligibility(row.result as Record<string, unknown>, {
      inputScope: row.inputScope,
      pipelineRunPresent: completedRunIds.has(row.comparisonId),
      citedFactCount: counts.cited,
      uncitedFactCount: counts.uncited,
      sourceInventory: Array.from(sourceInventories.get(row.comparisonId) ?? []),
    });
    if (!eligibility.eligible) continue;
    const result = asResult(projected);
    // Owner notes are private annotations and never leave the owner's view.
    items.push({ ...toItemView(row, result), note: null });
    scored.push({ id: row.comparisonId, result });
  }
  return { items, leaderboard: leaderboardFrom(scored) };
}

export async function collectionIdsContaining(db: DbClient, userId: string, comparisonId: string) {
  const rows = await db
    .select({ id: collectionItems.collectionId })
    .from(collectionItems)
    .innerJoin(collections, eq(collectionItems.collectionId, collections.id))
    .where(and(eq(collectionItems.comparisonId, comparisonId), eq(collections.ownerUserId, userId)));
  return new Set(rows.map((row) => row.id));
}

export async function countItems(db: DbClient, collectionIds: string[]) {
  if (collectionIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ id: collectionItems.collectionId, total: sql<number>`count(*)::int` })
    .from(collectionItems)
    .where(inArray(collectionItems.collectionId, collectionIds))
    .groupBy(collectionItems.collectionId);
  return new Map(rows.map((row) => [row.id, Number(row.total) || 0]));
}
