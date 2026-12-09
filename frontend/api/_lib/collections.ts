/**
 * Collections: user-curated groups of comparisons with a computed
 * multi-entity leaderboard, optionally shared through an unguessable slug.
 *
 * Public reads re-check every item against the same publication gate the
 * public comparison page uses, so a collection can never expose a comparison
 * that is not itself publicly servable.
 */
import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { DbClient } from "../../src/db/index.js";
import { collectionItems, collections, comparisons } from "../../src/db/schema.js";
import { buildLeaderboard, pairOutcomeFromResult, type LeaderboardRow, type PairwiseMatch } from "../../src/lib/insights/index.js";
import { projectPublicResult } from "../../src/lib/publicComparison.js";
import { assessPublishEligibility } from "./public-eligibility.js";
import { loadPublishEvidence } from "./sideby.js";
import { canAccessComparisonAsMember } from "./db-auth.js";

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
  const rows = await loadItems(db, collectionId);
  const visible: typeof rows = [];
  for (const row of rows) {
    // Access can be lost (left a workspace); such items stay hidden, not deleted.
    if (await canAccessComparisonAsMember(db, userId, row.comparisonId)) visible.push(row);
  }
  const items = visible.map((row) => toItemView(row, asResult(row.result)));
  const leaderboard = leaderboardFrom(
    visible.filter((row) => row.status === "completed").map((row) => ({ id: row.comparisonId, result: asResult(row.result) })),
  );
  return { items, leaderboard, hiddenCount: rows.length - visible.length };
}

/** Public view: only items that pass the public comparison gate, projected through the public allowlist. */
export async function buildPublicCollectionView(db: DbClient, collectionId: string) {
  const rows = await loadItems(db, collectionId);
  const items: CollectionItemView[] = [];
  const scored: Array<{ id: string; result: ResultLike | null }> = [];
  for (const row of rows) {
    if (row.visibility !== "public" || row.status !== "completed" || !row.result) continue;
    const projected = projectPublicResult({ ...(row.result as Record<string, unknown>), slug: row.slug });
    if (!projected) continue;
    const eligibility = assessPublishEligibility(row.result as Record<string, unknown>, await loadPublishEvidence(db, row.comparisonId));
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
    .select({ id: collectionItems.collectionId })
    .from(collectionItems)
    .where(inArray(collectionItems.collectionId, collectionIds));
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.id, (counts.get(row.id) ?? 0) + 1);
  return counts;
}
