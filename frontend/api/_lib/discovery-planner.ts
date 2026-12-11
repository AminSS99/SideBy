/**
 * Proactive discoveries — pure candidate generation, scoring and caps.
 *
 * Every candidate is derived deterministically from the user's own comparisons
 * (or from public comparisons that already passed the publication gate); nothing
 * is invented and no model is involved. `discovery-engine.ts` loads the data and
 * persists the outcome; copy lives in `discovery-copy.ts`.
 */
import { entitiesMatch } from "../../src/lib/insights/entity-match.js";
import { DORMANT_AFTER_IGNORED, type EngagementFrequency } from "./engagement-planner.js";
import { freshnessMaxAge, type FreshnessClass } from "./reuse-engine.js";
import type { DiscoveryKind } from "./discovery-copy.js";

const DAY = 86_400_000;

// ─── Input shapes ───────────────────────────────────────────────────────────

export interface EntityVisual {
  name: string;
  mark: string;
  hex: string;
  imageUrl: string | null;
  logoUrl: string | null;
}

/** What the planner needs to know about one finished comparison of the user. */
export interface ComparisonDigest {
  id: string;
  slug: string;
  query: string;
  category: string;
  safetyLevel: string;
  isFavorited: boolean;
  createdAt: Date;
  updatedAt: Date;
  freshnessClass: string;
  sourceCount: number;
  overallConfidence: number | null;
  a: EntityVisual;
  b: EntityVisual;
  /** When the latest refresh run (comparison_versions, version > 1) finished; null if never refreshed. */
  lastRefreshedAt: Date | null;
  /** Facts that run added or removed versus the previous run (its stored diff). */
  changedFacts: number;
  /** Mean dimension score per side and the scale they are on. */
  scoreA: number | null;
  scoreB: number | null;
  fullMark: number | null;
  dimensionCount: number;
  questionCount: number;
}

/** A public comparison that already passed the publication gate. */
export interface PublicDigest {
  id: string;
  slug: string;
  category: string;
  votes: number;
  updatedAt: Date;
  a: EntityVisual;
  b: EntityVisual;
}

export interface DiscoveryRecord {
  kind: string;
  dedupeKey: string;
  variant: number;
  createdAt: Date;
  shownAt: Date | null;
  pushedAt: Date | null;
  openedAt: Date | null;
  dismissedAt: Date | null;
  notInterestedAt: Date | null;
}

export interface DiscoverySnapshot {
  now: Date;
  mine: ComparisonDigest[];
  publicPool: PublicDigest[];
  history: DiscoveryRecord[];
}

export interface DiscoveryFacts {
  n?: number;
  days?: number;
  /** Raw gap in percent points (formatted per locale at render time). */
  gapPercent?: number;
  votes?: number;
  mid?: string;
}

export interface DiscoveryCandidate {
  kind: DiscoveryKind;
  dedupeKey: string;
  baseScore: number;
  comparisonId: string | null;
  category: string;
  url: string;
  a: EntityVisual;
  b: EntityVisual;
  facts: DiscoveryFacts;
}

export interface ScoredCandidate extends DiscoveryCandidate {
  score: number;
}

// ─── Thresholds ─────────────────────────────────────────────────────────────

export const MIN_DISCOVERY_SCORE = 44;
export const DISCOVERY_TTL_MS = 3 * DAY;
/** Nudge a refresh 1.5x past the pipeline's own max age, never sooner than every two weeks. */
export const staleAfterDays = (freshnessClass: string): number =>
  Math.max(14, Math.round((freshnessMaxAge[freshnessClass as FreshnessClass] ?? freshnessMaxAge.medium) * 1.5));
const MAX_STALE_DAYS = 365;
const CLOSE_CALL_MAX_GAP = 0.03;
const THIN_SOURCE_MAX = 3;
const THIN_CONFIDENCE_MAX = 0.55;

export const DISCOVERY_WEEKLY_CAP: Record<Exclude<EngagementFrequency, "off">, number> = {
  light: 1,
  balanced: 2,
  lively: 3,
};
/** Never more than one discovery in any rolling 24 hours, on any channel. */
export const DISCOVERY_DAILY_CAP = 1;

const daysBetween = (later: Date, earlier: Date) => Math.max(0, (later.getTime() - earlier.getTime()) / DAY);
const epochDay = (date: Date) => Math.floor(date.getTime() / DAY);
const keyOf = (name: string) => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const encodeQuery = (query: string) => `/app/comparisons?q=${encodeURIComponent(query)}`;
const detailUrl = (id: string) => `/app/comparisons/${id}`;

// ─── Generators ─────────────────────────────────────────────────────────────

function eligibleMine(snapshot: DiscoverySnapshot): ComparisonDigest[] {
  return snapshot.mine.filter((item) => item.safetyLevel === "standard" && item.a.name && item.b.name);
}

function factsChanged(item: ComparisonDigest, now: Date): DiscoveryCandidate | null {
  if (!item.lastRefreshedAt || item.changedFacts < 1) return null;
  const age = daysBetween(now, item.lastRefreshedAt);
  if (age > 21) return null;
  return {
    kind: "facts_changed",
    dedupeKey: `facts_changed:${item.id}:${epochDay(item.lastRefreshedAt)}`,
    baseScore: 72 + Math.min(item.changedFacts, 5) * 3 - age,
    comparisonId: item.id,
    category: item.category,
    url: detailUrl(item.id),
    a: item.a,
    b: item.b,
    facts: { n: item.changedFacts, days: Math.round(age) },
  };
}

function staleRefresh(item: ComparisonDigest, now: Date): DiscoveryCandidate | null {
  const checked = item.lastRefreshedAt ?? item.createdAt;
  const age = daysBetween(now, checked);
  const threshold = staleAfterDays(item.freshnessClass);
  if (age < threshold || age > MAX_STALE_DAYS) return null;
  return {
    kind: "stale_refresh",
    dedupeKey: `stale_refresh:${item.id}:${epochDay(checked)}`,
    baseScore: 48 + Math.min(age / threshold, 3) * 6 + (item.isFavorited ? 8 : 0),
    comparisonId: item.id,
    category: item.category,
    url: detailUrl(item.id),
    a: item.a,
    b: item.b,
    facts: { days: Math.floor(age) },
  };
}

function closeCall(item: ComparisonDigest, now: Date): DiscoveryCandidate | null {
  if (item.scoreA === null || item.scoreB === null || !item.fullMark || item.fullMark <= 0) return null;
  if (item.dimensionCount < 3 || daysBetween(now, item.createdAt) < 2) return null;
  const gap = Math.abs(item.scoreA - item.scoreB) / item.fullMark;
  if (gap > CLOSE_CALL_MAX_GAP) return null;
  return {
    kind: "close_call",
    dedupeKey: `close_call:${item.id}`,
    baseScore: 56 + ((CLOSE_CALL_MAX_GAP - gap) / CLOSE_CALL_MAX_GAP) * 10,
    comparisonId: item.id,
    category: item.category,
    url: detailUrl(item.id),
    a: item.a,
    b: item.b,
    facts: { gapPercent: gap * 100 },
  };
}

function savedShortlist(item: ComparisonDigest, now: Date): DiscoveryCandidate | null {
  if (!item.isFavorited) return null;
  const idle = daysBetween(now, item.updatedAt);
  if (idle < 14 || idle > 180) return null;
  return {
    kind: "saved_shortlist",
    dedupeKey: `saved_shortlist:${item.id}:${epochDay(item.updatedAt)}`,
    baseScore: 50 + Math.min(idle / 30, 3) * 5,
    comparisonId: item.id,
    category: item.category,
    url: detailUrl(item.id),
    a: item.a,
    b: item.b,
    facts: { days: Math.floor(idle) },
  };
}

function thinEvidence(item: ComparisonDigest, now: Date): DiscoveryCandidate | null {
  const thin = item.sourceCount <= THIN_SOURCE_MAX || (item.overallConfidence !== null && item.overallConfidence < THIN_CONFIDENCE_MAX);
  if (!thin || daysBetween(now, item.createdAt) < 2) return null;
  const checked = item.lastRefreshedAt ?? item.createdAt;
  return {
    kind: "thin_evidence",
    dedupeKey: `thin_evidence:${item.id}:${epochDay(checked)}`,
    baseScore: 46 + (item.sourceCount <= 1 ? 10 : item.sourceCount === 2 ? 5 : 0),
    comparisonId: item.id,
    category: item.category,
    url: detailUrl(item.id),
    a: item.a,
    b: item.b,
    facts: { n: item.sourceCount },
  };
}

function followUp(item: ComparisonDigest, now: Date): DiscoveryCandidate | null {
  if (item.questionCount > 0) return null;
  const age = daysBetween(now, item.createdAt);
  if (age < 2 || age > 10) return null;
  return {
    kind: "follow_up",
    dedupeKey: `follow_up:${item.id}`,
    baseScore: 44 + (10 - age) * 0.6,
    comparisonId: item.id,
    category: item.category,
    url: detailUrl(item.id),
    a: item.a,
    b: item.b,
    facts: {},
  };
}

/**
 * "You compared X vs Y and Y vs Z but never X vs Z": the missing side of a
 * triangle in the user's own history, within one category.
 */
export function bridgePairs(mine: ComparisonDigest[], now: Date): DiscoveryCandidate[] {
  const out: DiscoveryCandidate[] = [];
  const already = (x: string, z: string) =>
    mine.some(
      (item) =>
        (entitiesMatch(item.a.name, x) && entitiesMatch(item.b.name, z)) ||
        (entitiesMatch(item.a.name, z) && entitiesMatch(item.b.name, x)),
    );
  const seen = new Set<string>();

  for (let i = 0; i < mine.length; i += 1) {
    for (let j = i + 1; j < mine.length; j += 1) {
      const first = mine[i];
      const second = mine[j];
      if (first.category !== second.category) continue;
      const firstSides = [first.a, first.b] as const;
      const secondSides = [second.a, second.b] as const;
      for (const [fi, fOther] of [[0, 1], [1, 0]] as const) {
        for (const [si, sOther] of [[0, 1], [1, 0]] as const) {
          const mid = firstSides[fi];
          if (!entitiesMatch(mid.name, secondSides[si].name)) continue;
          const x = firstSides[fOther];
          const z = secondSides[sOther];
          if (entitiesMatch(x.name, z.name) || entitiesMatch(x.name, mid.name) || entitiesMatch(z.name, mid.name)) continue;
          if (already(x.name, z.name)) continue;
          const pairKey = [keyOf(x.name), keyOf(z.name)].sort().join("|");
          if (seen.has(pairKey)) continue;
          seen.add(pairKey);
          const recent = Math.max(daysBetween(now, first.createdAt), daysBetween(now, second.createdAt));
          out.push({
            kind: "bridge_pair",
            dedupeKey: `bridge_pair:${pairKey}`,
            baseScore: 62 + (recent <= 30 ? 8 : 0) + (first.isFavorited || second.isFavorited ? 4 : 0),
            comparisonId: null,
            category: first.category,
            url: encodeQuery(`${x.name} vs ${z.name}`),
            a: x,
            b: z,
            facts: { mid: mid.name },
          });
        }
      }
    }
  }
  return out;
}

/** Public comparisons in the user's own areas, with real community votes behind them. */
export function publicTrending(snapshot: DiscoverySnapshot, affinity: Map<string, number>): DiscoveryCandidate[] {
  const { mine, publicPool } = snapshot;
  const out: DiscoveryCandidate[] = [];
  for (const item of publicPool) {
    if (item.votes < 2) continue;
    const weight = affinity.get(item.category) ?? 0;
    if (weight <= 0) continue;
    const covered = mine.some(
      (own) =>
        (entitiesMatch(own.a.name, item.a.name) && entitiesMatch(own.b.name, item.b.name)) ||
        (entitiesMatch(own.a.name, item.b.name) && entitiesMatch(own.b.name, item.a.name)),
    );
    if (covered) continue;
    out.push({
      kind: "public_trending",
      dedupeKey: `public_trending:${item.slug}`,
      baseScore: 50 + Math.min(item.votes, 20) * 0.8 + Math.min(weight, 4) * 2,
      comparisonId: item.id,
      category: item.category,
      url: `/compare/${encodeURIComponent(item.slug)}`,
      a: item.a,
      b: item.b,
      facts: { votes: item.votes },
    });
  }
  return out;
}

export function categoryAffinity(mine: ComparisonDigest[], now: Date): Map<string, number> {
  const weights = new Map<string, number>();
  for (const item of mine) {
    const decay = Math.pow(0.5, daysBetween(now, item.createdAt) / 45);
    weights.set(item.category, (weights.get(item.category) ?? 0) + decay);
  }
  return weights;
}

export function generateCandidates(snapshot: DiscoverySnapshot): DiscoveryCandidate[] {
  const mine = eligibleMine(snapshot);
  const { now } = snapshot;
  const perItem = (fn: (item: ComparisonDigest, now: Date) => DiscoveryCandidate | null) =>
    mine.flatMap((item) => {
      const candidate = fn(item, now);
      return candidate ? [candidate] : [];
    });
  return [
    ...perItem(factsChanged),
    ...perItem(staleRefresh),
    ...perItem(closeCall),
    ...perItem(savedShortlist),
    ...perItem(thinEvidence),
    ...perItem(followUp),
    ...bridgePairs(mine, now),
    ...publicTrending({ ...snapshot, mine }, categoryAffinity(mine, now)),
  ];
}

// ─── Feedback loop ──────────────────────────────────────────────────────────

const SURFACED_GRACE_MS = 2 * DAY;
const NOT_INTERESTED_MEMORY_DAYS = 90;
export const MUTE_AFTER_NOT_INTERESTED = 2;

const wasSurfaced = (row: DiscoveryRecord) => row.shownAt !== null || row.pushedAt !== null;
const wasAnswered = (row: DiscoveryRecord) =>
  row.openedAt !== null || row.dismissedAt !== null || row.notInterestedAt !== null;

/** Multiplier for one kind from what this user did with earlier discoveries of it. */
export function kindMultiplier(history: DiscoveryRecord[], kind: string, now: Date): number {
  let multiplier = 1;
  let notInterested = 0;
  let dismissed = 0;
  let ignored = 0;
  let opened = 0;
  for (const row of history) {
    if (row.kind !== kind) continue;
    const age = daysBetween(now, row.createdAt);
    if (row.notInterestedAt && age <= NOT_INTERESTED_MEMORY_DAYS) notInterested += 1;
    else if (row.dismissedAt && age <= 30) dismissed += 1;
    else if (row.openedAt && age <= 90) opened += 1;
    else if (wasSurfaced(row) && !wasAnswered(row) && now.getTime() - row.createdAt.getTime() > SURFACED_GRACE_MS && age <= 60) {
      ignored += 1;
    }
  }
  if (notInterested >= MUTE_AFTER_NOT_INTERESTED) return 0;
  multiplier *= Math.pow(0.5, notInterested);
  multiplier *= Math.pow(0.85, Math.min(dismissed, 4));
  multiplier *= Math.pow(0.92, Math.min(ignored, 5));
  multiplier *= 1 + Math.min(opened, 3) * 0.12;
  return multiplier;
}

export function scoreCandidates(
  candidates: DiscoveryCandidate[],
  history: DiscoveryRecord[],
  now: Date,
  affinity: Map<string, number>,
): ScoredCandidate[] {
  const seen = new Set(history.map((row) => row.dedupeKey));
  const lastByKind = new Map<string, Date>();
  for (const row of history) {
    const prior = lastByKind.get(row.kind);
    if (!prior || row.createdAt > prior) lastByKind.set(row.kind, row.createdAt);
  }
  return candidates
    .filter((candidate) => !seen.has(candidate.dedupeKey))
    .map((candidate) => {
      const lastOfKind = lastByKind.get(candidate.kind);
      const variety = lastOfKind && daysBetween(now, lastOfKind) < 7 ? 0.7 : 1;
      const boost = 1 + Math.min(affinity.get(candidate.category) ?? 0, 4) * 0.03;
      return { ...candidate, score: candidate.baseScore * kindMultiplier(history, candidate.kind, now) * variety * boost };
    })
    .filter((candidate) => candidate.score >= MIN_DISCOVERY_SCORE)
    .sort((x, y) => y.score - x.score || x.dedupeKey.localeCompare(y.dedupeKey));
}

/** Returns the one best candidate, or null when nothing is genuinely good. */
export function pickDiscovery(snapshot: DiscoverySnapshot): ScoredCandidate | null {
  const affinity = categoryAffinity(eligibleMine(snapshot), snapshot.now);
  return scoreCandidates(generateCandidates(snapshot), snapshot.history, snapshot.now, affinity)[0] ?? null;
}

// ─── Caps ───────────────────────────────────────────────────────────────────

export type DiscoveryGate =
  | { ok: true }
  | { ok: false; reason: "off" | "disabled" | "daily-cap" | "weekly-cap" | "dormant" };

/** Consecutive most-recent surfaced discoveries the user never responded to. */
export function ignoredDiscoveryStreak(history: DiscoveryRecord[], now: Date): number {
  const surfaced = history
    .filter((row) => wasSurfaced(row) && now.getTime() - row.createdAt.getTime() > SURFACED_GRACE_MS)
    .sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime());
  let streak = 0;
  for (const row of surfaced) {
    if (wasAnswered(row)) break;
    streak += 1;
  }
  return streak;
}

export function evaluateDiscoveryGate(input: {
  now: Date;
  frequency: EngagementFrequency;
  enabled: boolean;
  history: DiscoveryRecord[];
}): DiscoveryGate {
  if (input.frequency === "off") return { ok: false, reason: "off" };
  if (!input.enabled) return { ok: false, reason: "disabled" };
  const dayAgo = input.now.getTime() - DAY;
  const weekAgo = input.now.getTime() - 7 * DAY;
  const lastDay = input.history.filter((row) => row.createdAt.getTime() > dayAgo).length;
  if (lastDay >= DISCOVERY_DAILY_CAP) return { ok: false, reason: "daily-cap" };
  const lastWeek = input.history.filter((row) => row.createdAt.getTime() > weekAgo).length;
  if (lastWeek >= DISCOVERY_WEEKLY_CAP[input.frequency]) return { ok: false, reason: "weekly-cap" };
  if (ignoredDiscoveryStreak(input.history, input.now) >= DORMANT_AFTER_IGNORED) return { ok: false, reason: "dormant" };
  return { ok: true };
}

export const discoveryExpiry = (now: Date): Date => new Date(now.getTime() + DISCOVERY_TTL_MS);
