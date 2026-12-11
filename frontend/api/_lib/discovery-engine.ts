/**
 * Proactive discoveries — database orchestration.
 *
 *  • getCurrentDiscovery   in-app card: the open discovery, or a fresh one when caps allow
 *  • prepareDiscoveryPush  push channel: the same discovery, claimed for a notification
 *  • recordDiscoveryEvent  shown / opened / dismissed / not_interested feedback
 *  • get/setDiscoveriesEnabled  the Settings switch
 *
 * One `discoveries` row serves both channels, so the daily/weekly caps, the
 * never-twice guarantee and the feedback loop are shared. The user's frequency
 * choice ("off" included) is read from the push engagement state.
 */
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { DbClient } from "../../src/db/index.js";
import { comparisons, discoveries, discoveryPreferences, pushEngagementState } from "../../src/db/schema.js";
import { pickSafePublicUrl } from "../../src/lib/publicComparison.js";
import { assessPublishEligibility } from "./public-eligibility.js";
import { loadPublishEvidence } from "./sideby.js";
import { logger } from "./log.js";
import {
  formatGap,
  isDiscoveryKind,
  pickVariant,
  renderDiscoveryCopy,
  type DiscoveryKind,
} from "./discovery-copy.js";
import {
  categoryAffinity,
  discoveryExpiry,
  evaluateDiscoveryGate,
  pickDiscovery,
  type ComparisonDigest,
  type DiscoveryFacts,
  type DiscoveryRecord,
  type DiscoverySnapshot,
  type EntityVisual,
  type PublicDigest,
  type ScoredCandidate,
} from "./discovery-planner.js";
import {
  isFrequency,
  normalizeLocale,
  type EngagementFrequency,
  type EngagementLocale,
  type Rng,
} from "./engagement-planner.js";

const MINE_LIMIT = 60;
const HISTORY_LIMIT = 300;
const PUBLIC_CANDIDATE_LIMIT = 40;
const PUBLIC_GATE_LIMIT = 4;
const DEFAULT_HEX = "#f97316";

export type DiscoveryEvent = "shown" | "opened" | "dismissed" | "not_interested";
export const DISCOVERY_EVENTS: readonly DiscoveryEvent[] = ["shown", "opened", "dismissed", "not_interested"];

type DiscoveryRow = typeof discoveries.$inferSelect;

export interface DiscoveryView {
  id: string;
  kind: DiscoveryKind;
  title: string;
  body: string;
  cta: string;
  url: string;
  visual: { a: EntityVisual; b: EntityVisual };
  createdAt: string;
  expiresAt: string;
}

// ─── Preferences ────────────────────────────────────────────────────────────

/** A missing row (or a database that has not applied migration 023) means "on". */
export async function getDiscoveriesEnabled(db: DbClient, userId: string): Promise<boolean> {
  try {
    const [row] = await db
      .select({ enabled: discoveryPreferences.enabled })
      .from(discoveryPreferences)
      .where(eq(discoveryPreferences.clerkUserId, userId))
      .limit(1);
    return row?.enabled ?? true;
  } catch {
    return true;
  }
}

export async function setDiscoveriesEnabled(db: DbClient, userId: string, enabled: boolean, now = new Date()): Promise<boolean> {
  await db
    .insert(discoveryPreferences)
    .values({ clerkUserId: userId, enabled })
    .onConflictDoUpdate({ target: discoveryPreferences.clerkUserId, set: { enabled, updatedAt: now } });
  return enabled;
}

async function loadProfile(
  db: DbClient,
  userId: string,
): Promise<{ frequency: EngagementFrequency; locale: EngagementLocale | null }> {
  try {
    const [row] = await db
      .select({ frequency: pushEngagementState.frequency, locale: pushEngagementState.locale })
      .from(pushEngagementState)
      .where(eq(pushEngagementState.clerkUserId, userId))
      .limit(1);
    if (!row) return { frequency: "balanced", locale: null };
    return { frequency: isFrequency(row.frequency) ? row.frequency : "balanced", locale: normalizeLocale(row.locale) };
  } catch {
    return { frequency: "balanced", locale: null };
  }
}

// ─── Loading ────────────────────────────────────────────────────────────────

const toRecord = (row: DiscoveryRow): DiscoveryRecord => ({
  kind: row.kind,
  dedupeKey: row.dedupeKey,
  variant: row.variant,
  createdAt: row.createdAt,
  shownAt: row.shownAt,
  pushedAt: row.pushedAt,
  openedAt: row.openedAt,
  dismissedAt: row.dismissedAt,
  notInterestedAt: row.notInterestedAt,
});

const numberOrNull = (value: unknown): number | null => {
  const parsed = typeof value === "string" || typeof value === "number" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
};

const toDate = (value: unknown): Date | null => {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isFinite(date.getTime()) ? date : null;
};

const mean = (value: unknown): number | null => {
  if (!Array.isArray(value)) return null;
  const numbers = value.map(numberOrNull).filter((entry): entry is number => entry !== null);
  return numbers.length === 0 ? null : numbers.reduce((sum, entry) => sum + entry, 0) / numbers.length;
};

const visual = (name: string | null, mark: string | null, hex: string | null, logo: string | null, image: string | null): EntityVisual => {
  const safeImage = pickSafePublicUrl(image);
  const safeLogo = pickSafePublicUrl(logo);
  return {
    name: (name ?? "").trim().slice(0, 80),
    mark: (mark ?? (name ?? "").trim().slice(0, 2)).slice(0, 3).toUpperCase(),
    hex: hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex : DEFAULT_HEX,
    imageUrl: safeImage?.startsWith("https:") ? safeImage : null,
    logoUrl: safeLogo?.startsWith("https:") ? safeLogo : null,
  };
};

const entityColumns = (side: "a" | "b") => ({
  name: sql<string | null>`${comparisons.result}->'entities'->${side}->>'name'`,
  mark: sql<string | null>`${comparisons.result}->'entities'->${side}->>'mark'`,
  hex: sql<string | null>`${comparisons.result}->'entities'->${side}->>'hex'`,
  logo: sql<string | null>`${comparisons.result}->'entities'->${side}->>'logoUrl'`,
  image: sql<string | null>`${comparisons.result}->'entities'->${side}->'images'->0->>'url'`,
});

async function loadMine(db: DbClient, userId: string): Promise<ComparisonDigest[]> {
  const a = entityColumns("a");
  const b = entityColumns("b");
  const rows = await db
    .select({
      id: comparisons.id,
      slug: comparisons.slug,
      query: comparisons.query,
      category: comparisons.taxonomyCategory,
      safetyLevel: comparisons.safetyLevel,
      isFavorited: comparisons.isFavorited,
      createdAt: comparisons.createdAt,
      updatedAt: comparisons.updatedAt,
      columnRefreshedAt: comparisons.lastRefreshedAt,
      freshnessClass: comparisons.freshnessClass,
      sourceCount: comparisons.sourceCount,
      overallConfidence: comparisons.overallConfidence,
      aName: a.name,
      aMark: a.mark,
      aHex: a.hex,
      aLogo: a.logo,
      aImage: a.image,
      bName: b.name,
      bMark: b.mark,
      bHex: b.hex,
      bLogo: b.logo,
      bImage: b.image,
      // The pipeline records every completed run in comparison_versions; version > 1 is a
      // refresh, and its stored diff is the authoritative record of what changed.
      refreshedAt: sql<string | null>`(select v.created_at from comparison_versions v where v.comparison_id = ${comparisons.id} and v.version_number > 1 order by v.version_number desc limit 1)`,
      changedFacts: sql<number | null>`(select greatest(jsonb_array_length(jsonb_path_query_array(v.change_summary, '$.diff.facts.added[*]')), jsonb_array_length(jsonb_path_query_array(v.change_summary, '$.diff.facts.removed[*]'))) from comparison_versions v where v.comparison_id = ${comparisons.id} and v.version_number > 1 order by v.version_number desc limit 1)`,
      dimA: sql<unknown>`jsonb_path_query_array(${comparisons.result}, '$.dimensions[*].a')`,
      dimB: sql<unknown>`jsonb_path_query_array(${comparisons.result}, '$.dimensions[*].b')`,
      fullMark: sql<string | null>`${comparisons.result}->'dimensions'->0->>'fullMark'`,
      questionCount: sql<number>`(select count(*)::int from comparison_questions q where q.comparison_id = ${comparisons.id})`,
    })
    .from(comparisons)
    .where(and(eq(comparisons.clerkUserId, userId), eq(comparisons.status, "completed")))
    .orderBy(desc(comparisons.updatedAt))
    .limit(MINE_LIMIT);

  return rows.flatMap((row) => {
    if (!row.aName || !row.bName) return [];
    return [
      {
        id: row.id,
        slug: row.slug,
        query: row.query,
        category: row.category,
        safetyLevel: row.safetyLevel,
        isFavorited: row.isFavorited,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        lastRefreshedAt: toDate(row.refreshedAt) ?? row.columnRefreshedAt,
        freshnessClass: row.freshnessClass ?? "medium",
        sourceCount: row.sourceCount,
        overallConfidence: numberOrNull(row.overallConfidence),
        a: visual(row.aName, row.aMark, row.aHex, row.aLogo, row.aImage),
        b: visual(row.bName, row.bMark, row.bHex, row.bLogo, row.bImage),
        changedFacts: Number(row.changedFacts) || 0,
        scoreA: mean(row.dimA),
        scoreB: mean(row.dimB),
        fullMark: numberOrNull(row.fullMark),
        dimensionCount: Array.isArray(row.dimA) ? row.dimA.length : 0,
        questionCount: Number(row.questionCount) || 0,
      },
    ];
  });
}

/** Public comparisons only: same publication gate as the public page and /related. */
async function loadPublicPool(db: DbClient, userId: string, mine: ComparisonDigest[], now: Date): Promise<PublicDigest[]> {
  const affinity = categoryAffinity(mine, now);
  const categories = [...affinity.entries()]
    .sort((x, y) => y[1] - x[1])
    .slice(0, 3)
    .map(([category]) => category);
  if (categories.length === 0) return [];

  const a = entityColumns("a");
  const b = entityColumns("b");
  const rows = await db
    .select({
      id: comparisons.id,
      slug: comparisons.slug,
      category: comparisons.taxonomyCategory,
      updatedAt: comparisons.updatedAt,
      votes: sql<number>`(select count(*)::int from comparison_votes v where v.comparison_id = ${comparisons.id} and v.choice <> 'abstain')`,
      aName: a.name,
      aMark: a.mark,
      aHex: a.hex,
      aLogo: a.logo,
      aImage: a.image,
      bName: b.name,
      bMark: b.mark,
      bHex: b.hex,
      bLogo: b.logo,
      bImage: b.image,
    })
    .from(comparisons)
    .where(
      and(
        eq(comparisons.visibility, "public"),
        eq(comparisons.status, "completed"),
        eq(comparisons.inputScope, "public"),
        eq(comparisons.safetyLevel, "standard"),
        ne(sql`coalesce(${comparisons.clerkUserId}, '')`, userId),
        inArray(comparisons.taxonomyCategory, categories),
        sql`(select count(*) from comparison_votes v where v.comparison_id = ${comparisons.id} and v.choice <> 'abstain') >= 2`,
      ),
    )
    .orderBy(desc(comparisons.updatedAt))
    .limit(PUBLIC_CANDIDATE_LIMIT);

  const pool: PublicDigest[] = [];
  for (const row of rows) {
    if (pool.length >= PUBLIC_GATE_LIMIT) break;
    if (!row.aName || !row.bName) continue;
    const [full] = await db.select({ result: comparisons.result }).from(comparisons).where(eq(comparisons.id, row.id)).limit(1);
    if (!full?.result) continue;
    const eligibility = assessPublishEligibility(full.result as Record<string, unknown>, await loadPublishEvidence(db, row.id));
    if (!eligibility.eligible) continue;
    pool.push({
      id: row.id,
      slug: row.slug,
      category: row.category,
      votes: Number(row.votes) || 0,
      updatedAt: row.updatedAt,
      a: visual(row.aName, row.aMark, row.aHex, row.aLogo, row.aImage),
      b: visual(row.bName, row.bMark, row.bHex, row.bLogo, row.bImage),
    });
  }
  return pool;
}

/**
 * Public discoveries point at someone else's comparison: re-check, every time
 * one is about to be shown or pushed, that it is still publicly servable.
 * A withdrawn one is retired (expired now) and never surfaced again.
 */
async function stillServable(db: DbClient, row: DiscoveryRow, now: Date): Promise<boolean> {
  if (row.kind !== "public_trending") return true;
  let servable = false;
  if (row.comparisonId) {
    const [source] = await db
      .select({
        visibility: comparisons.visibility,
        status: comparisons.status,
        inputScope: comparisons.inputScope,
        safetyLevel: comparisons.safetyLevel,
        result: comparisons.result,
      })
      .from(comparisons)
      .where(eq(comparisons.id, row.comparisonId))
      .limit(1);
    servable =
      !!source?.result &&
      source.visibility === "public" &&
      source.status === "completed" &&
      source.inputScope === "public" &&
      source.safetyLevel === "standard" &&
      assessPublishEligibility(source.result as Record<string, unknown>, await loadPublishEvidence(db, row.comparisonId)).eligible;
  }
  if (!servable) await db.update(discoveries).set({ expiresAt: now }).where(eq(discoveries.id, row.id));
  return servable;
}

async function loadHistoryRows(db: DbClient, userId: string): Promise<DiscoveryRow[]> {
  return db
    .select()
    .from(discoveries)
    .where(eq(discoveries.clerkUserId, userId))
    .orderBy(desc(discoveries.createdAt))
    .limit(HISTORY_LIMIT);
}

// ─── Rendering ──────────────────────────────────────────────────────────────

interface StoredPayload {
  a: EntityVisual;
  b: EntityVisual;
  facts: DiscoveryFacts;
  category: string;
}

const readPayload = (row: DiscoveryRow): StoredPayload | null => {
  const payload = row.payload as Partial<StoredPayload> | null;
  if (!payload?.a?.name || !payload?.b?.name) return null;
  return { a: payload.a, b: payload.b, facts: payload.facts ?? {}, category: payload.category ?? row.kind };
};

export function renderDiscovery(row: DiscoveryRow, locale: EngagementLocale): DiscoveryView | null {
  if (!isDiscoveryKind(row.kind)) return null;
  const payload = readPayload(row);
  if (!payload) return null;
  const copy = renderDiscoveryCopy(locale, row.kind, row.variant, {
    a: payload.a.name,
    b: payload.b.name,
    mid: payload.facts.mid,
    n: payload.facts.n,
    days: payload.facts.days,
    votes: payload.facts.votes,
    gap: payload.facts.gapPercent === undefined ? undefined : formatGap(payload.facts.gapPercent, locale),
  });
  return {
    id: row.id,
    kind: row.kind,
    ...copy,
    url: row.url,
    visual: { a: payload.a, b: payload.b },
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

// ─── Selection ──────────────────────────────────────────────────────────────

const isOpen = (row: DiscoveryRow, now: Date) =>
  row.expiresAt > now && !row.openedAt && !row.dismissedAt && !row.notInterestedAt;

async function createDiscovery(
  db: DbClient,
  userId: string,
  candidate: ScoredCandidate,
  locale: EngagementLocale,
  historyRows: DiscoveryRow[],
  now: Date,
  rng: Rng,
): Promise<DiscoveryRow | null> {
  const lastForKind = historyRows.find((row) => row.kind === candidate.kind)?.variant ?? null;
  const lastAny = historyRows[0]?.variant ?? null;
  const variant = pickVariant(locale, candidate.kind, lastForKind, rng, lastAny);
  const [row] = await db
    .insert(discoveries)
    .values({
      clerkUserId: userId,
      comparisonId: candidate.comparisonId,
      kind: candidate.kind,
      dedupeKey: candidate.dedupeKey,
      variant,
      score: candidate.score,
      url: candidate.url,
      payload: { a: candidate.a, b: candidate.b, facts: candidate.facts, category: candidate.category } satisfies StoredPayload as unknown as Record<string, unknown>,
      createdAt: now,
      expiresAt: discoveryExpiry(now),
    })
    .onConflictDoNothing()
    .returning();
  return row ?? null;
}

interface EnsureOptions {
  now?: Date;
  rng?: Rng;
  locale?: EngagementLocale | null;
}

/** The open discovery for this user, creating one when the caps and the data allow. */
async function ensureDiscovery(db: DbClient, userId: string, options: EnsureOptions): Promise<{ row: DiscoveryRow; locale: EngagementLocale; fresh: boolean } | null> {
  const now = options.now ?? new Date();
  const rng = options.rng ?? Math.random;

  const [enabled, profile] = await Promise.all([getDiscoveriesEnabled(db, userId), loadProfile(db, userId)]);
  const locale = options.locale ?? profile.locale ?? "en";
  if (profile.frequency === "off" || !enabled) return null;

  const historyRows = await loadHistoryRows(db, userId);
  const open = historyRows.find((row) => isOpen(row, now));
  if (open) {
    if (await stillServable(db, open, now)) return { row: open, locale, fresh: false };
    open.expiresAt = now;
  }

  const history = historyRows.map(toRecord);
  const gate = evaluateDiscoveryGate({ now, frequency: profile.frequency, enabled, history });
  if (!gate.ok) return null;

  const mine = await loadMine(db, userId);
  if (mine.length === 0) return null;
  const publicPool = await loadPublicPool(db, userId, mine, now).catch((error) => {
    logger.warn("Discovery public pool failed", { error: error instanceof Error ? error.message : String(error) });
    return [] as PublicDigest[];
  });
  const snapshot: DiscoverySnapshot = { now, mine, publicPool, history };
  const candidate = pickDiscovery(snapshot);
  if (!candidate) return null;

  const row = await createDiscovery(db, userId, candidate, locale, historyRows, now, rng);
  return row ? { row, locale, fresh: true } : null;
}

/** In-app card. Never throws: a failure just means no card. */
export async function getCurrentDiscovery(db: DbClient, userId: string, options: EnsureOptions = {}): Promise<DiscoveryView | null> {
  try {
    const found = await ensureDiscovery(db, userId, options);
    return found ? renderDiscovery(found.row, found.locale) : null;
  } catch (error) {
    logger.warn("Discovery lookup failed", { error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

export interface DiscoveryPush {
  id: string;
  kind: DiscoveryKind;
  title: string;
  body: string;
  url: string;
  category: string;
}

/**
 * Claims the user's open discovery for a push. Returns null when there is
 * nothing good to say or it was already pushed or seen — callers then fall back to the
 * regular suggestion nudge.
 */
export async function prepareDiscoveryPush(
  db: DbClient,
  userId: string,
  locale: EngagementLocale,
  options: Omit<EnsureOptions, "locale"> = {},
): Promise<DiscoveryPush | null> {
  try {
    const found = await ensureDiscovery(db, userId, { ...options, locale });
    // Already pushed, or already seen on the in-app card: never repeat it.
    if (!found || found.row.pushedAt || found.row.shownAt) return null;
    const view = renderDiscovery(found.row, locale);
    if (!view) return null;
    const category = readPayload(found.row)?.category ?? found.row.kind;
    return { id: view.id, kind: view.kind, title: view.title, body: view.body, url: view.url, category };
  } catch (error) {
    logger.warn("Discovery push preparation failed", { error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

export async function markDiscoveryPushed(db: DbClient, id: string, now = new Date()): Promise<void> {
  await db.update(discoveries).set({ pushedAt: now }).where(eq(discoveries.id, id));
}

// ─── Feedback ───────────────────────────────────────────────────────────────

/** First write wins; repeated events are no-ops. Returns false for unknown / foreign ids. */
export async function recordDiscoveryEvent(
  db: DbClient,
  userId: string,
  id: string,
  event: DiscoveryEvent,
  now = new Date(),
): Promise<boolean> {
  const patch = {
    shown: { shownAt: sql`coalesce(${discoveries.shownAt}, ${now})` },
    opened: { openedAt: sql`coalesce(${discoveries.openedAt}, ${now})` },
    dismissed: { dismissedAt: sql`coalesce(${discoveries.dismissedAt}, ${now})` },
    not_interested: { notInterestedAt: sql`coalesce(${discoveries.notInterestedAt}, ${now})` },
  }[event];
  const updated = await db
    .update(discoveries)
    .set(patch)
    .where(and(eq(discoveries.id, id), eq(discoveries.clerkUserId, userId)))
    .returning({ id: discoveries.id });
  return updated.length > 0;
}

/** A push open counts as the discovery being opened. */
export async function markDiscoveryOpenedFromPush(db: DbClient, userId: string, id: string, now = new Date()): Promise<void> {
  await recordDiscoveryEvent(db, userId, id, "opened", now).catch(() => false);
}
