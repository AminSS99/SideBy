import { describe, expect, it } from "vitest";
import {
  DISCOVERY_WEEKLY_CAP,
  staleAfterDays,
  MIN_DISCOVERY_SCORE,
  bridgePairs,
  evaluateDiscoveryGate,
  generateCandidates,
  ignoredDiscoveryStreak,
  kindMultiplier,
  pickDiscovery,
  type ComparisonDigest,
  type DiscoveryRecord,
  type EntityVisual,
  type PublicDigest,
} from "./discovery-planner.js";

const NOW = new Date("2026-12-11T10:00:00Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);

const entity = (name: string): EntityVisual => ({ name, mark: name.slice(0, 2), hex: "#f97316", imageUrl: null, logoUrl: null });

let counter = 0;
const digest = (a: string, b: string, overrides: Partial<ComparisonDigest> = {}): ComparisonDigest => {
  counter += 1;
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`,
    slug: `${a}-vs-${b}`.toLowerCase().replace(/\s+/g, "-"),
    query: `${a} vs ${b}`,
    category: "product",
    safetyLevel: "standard",
    isFavorited: false,
    createdAt: ago(5),
    updatedAt: ago(5),
    lastRefreshedAt: null,
    freshnessClass: "medium",
    sourceCount: 12,
    overallConfidence: 0.8,
    a: entity(a),
    b: entity(b),
    changedFacts: 0,
    scoreA: 7,
    scoreB: 5,
    fullMark: 10,
    dimensionCount: 6,
    questionCount: 2,
    ...overrides,
  };
};

const record = (overrides: Partial<DiscoveryRecord> = {}): DiscoveryRecord => ({
  kind: "close_call",
  dedupeKey: `k:${Math.random()}`,
  variant: 0,
  createdAt: ago(10),
  shownAt: ago(10),
  pushedAt: null,
  openedAt: null,
  dismissedAt: null,
  notInterestedAt: null,
  ...overrides,
});

const snapshot = (mine: ComparisonDigest[], history: DiscoveryRecord[] = [], publicPool: PublicDigest[] = []) => ({
  now: NOW,
  mine,
  publicPool,
  history,
});

describe("candidate generation", () => {
  it("returns nothing when nothing is genuinely interesting", () => {
    expect(pickDiscovery(snapshot([digest("Pixel 9", "Galaxy S25")]))).toBeNull();
    expect(pickDiscovery(snapshot([]))).toBeNull();
  });

  it("flags facts a recent refresh marked as changed", () => {
    const item = digest("React", "Vue", { lastRefreshedAt: ago(2), changedFacts: 4 });
    const pick = pickDiscovery(snapshot([item]));
    expect(pick?.kind).toBe("facts_changed");
    expect(pick?.facts.n).toBe(4);
    expect(pick?.url).toBe(`/app/comparisons/${item.id}`);
  });

  it("does not claim changes for a comparison that was never refreshed or whose refresh is old", () => {
    expect(generateCandidates(snapshot([digest("A1", "B1", { changedFacts: 3, lastRefreshedAt: null })])).some((c) => c.kind === "facts_changed")).toBe(false);
    expect(generateCandidates(snapshot([digest("A1", "B1", { changedFacts: 3, lastRefreshedAt: ago(40) })])).some((c) => c.kind === "facts_changed")).toBe(false);
  });

  it("uses the pipeline's real freshness classes (volatile / medium / stable)", () => {
    expect(staleAfterDays("volatile")).toBe(14);
    expect(staleAfterDays("medium")).toBe(45);
    expect(staleAfterDays("stable")).toBe(270);
    expect(staleAfterDays("something-else")).toBe(45);
  });

  it("suggests a refresh only past the freshness class threshold", () => {
    const fast = digest("News A", "News B", { freshnessClass: "volatile", createdAt: ago(20), updatedAt: ago(20) });
    const fresh = digest("Docs A", "Docs B", { freshnessClass: "stable", createdAt: ago(60), updatedAt: ago(60) });
    const kinds = generateCandidates(snapshot([fast, fresh])).filter((c) => c.kind === "stale_refresh");
    expect(kinds).toHaveLength(1);
    expect(kinds[0].facts.days).toBe(20);
  });

  it("measures staleness from the last refresh run, not from creation", () => {
    const refreshed = digest("Old A", "Old B", { createdAt: ago(90), updatedAt: ago(1), lastRefreshedAt: ago(1) });
    expect(generateCandidates(snapshot([refreshed])).some((c) => c.kind === "stale_refresh")).toBe(false);
  });

  it("spots a close call from real dimension scores only", () => {
    const close = digest("Notion", "Obsidian", { scoreA: 7.1, scoreB: 7.0 });
    const clear = digest("Slack", "Teams", { scoreA: 8, scoreB: 5 });
    const calls = generateCandidates(snapshot([close, clear])).filter((c) => c.kind === "close_call");
    expect(calls).toHaveLength(1);
    expect(calls[0].comparisonId).toBe(close.id);
    expect(calls[0].facts.gapPercent).toBeCloseTo(1, 5);
    expect(generateCandidates(snapshot([digest("X1", "Y1", { dimensionCount: 2, scoreA: 5, scoreB: 5 })])).some((c) => c.kind === "close_call")).toBe(false);
  });

  it("finds the missing side of a triangle in the user's own history", () => {
    const first = digest("Pixel 9", "iPhone 16");
    const second = digest("iPhone 16", "Galaxy S25");
    const found = bridgePairs([first, second], NOW);
    expect(found).toHaveLength(1);
    expect(found[0].facts.mid).toBe("iPhone 16");
    expect(found[0].url).toBe(`/app/comparisons?q=${encodeURIComponent("Pixel 9 vs Galaxy S25")}`);
  });

  it("skips a bridge the user already ran, or across categories", () => {
    const first = digest("Pixel 9", "iPhone 16");
    const second = digest("iPhone 16", "Galaxy S25");
    const direct = digest("Galaxy S25", "Pixel 9");
    expect(bridgePairs([first, second, direct], NOW)).toHaveLength(0);
    expect(bridgePairs([first, { ...second, category: "software" }], NOW)).toHaveLength(0);
  });

  it("surfaces a saved comparison only when it has sat untouched", () => {
    const stale = digest("Kindle", "Kobo", { isFavorited: true, updatedAt: ago(30) });
    const recent = digest("Zoom", "Meet", { isFavorited: true, updatedAt: ago(3) });
    const plain = digest("Vim", "Emacs", { isFavorited: false, updatedAt: ago(60), freshnessClass: "slow" });
    const saved = generateCandidates(snapshot([stale, recent, plain])).filter((c) => c.kind === "saved_shortlist");
    expect(saved.map((c) => c.comparisonId)).toEqual([stale.id]);
  });

  it("calls out thin evidence and unasked follow-ups", () => {
    const thin = digest("Tool A", "Tool B", { sourceCount: 1, createdAt: ago(4), updatedAt: ago(4), questionCount: 1 });
    const quiet = digest("Tool C", "Tool D", { createdAt: ago(4), updatedAt: ago(4), questionCount: 0 });
    const candidates = generateCandidates(snapshot([thin, quiet]));
    expect(candidates.find((c) => c.kind === "thin_evidence")?.comparisonId).toBe(thin.id);
    expect(candidates.find((c) => c.kind === "follow_up")?.comparisonId).toBe(quiet.id);
  });

  it("never uses comparisons with a non-standard safety level", () => {
    const sensitive = digest("Alpha", "Beta", { safetyLevel: "sensitive", scoreA: 5, scoreB: 5 });
    expect(generateCandidates(snapshot([sensitive]))).toHaveLength(0);
  });

  it("offers a public comparison only in the user's own categories and with real votes", () => {
    const mine = [digest("Pixel 9", "iPhone 16"), digest("Kindle", "Kobo", { category: "product" })];
    const pool: PublicDigest[] = [
      { id: "p1", slug: "oneplus-13-vs-xiaomi-15", category: "product", votes: 18, updatedAt: ago(1), a: entity("OnePlus 13"), b: entity("Xiaomi 15") },
      { id: "p2", slug: "react-vs-vue", category: "developer_tool", votes: 40, updatedAt: ago(1), a: entity("React"), b: entity("Vue") },
      { id: "p3", slug: "pixel-9-vs-iphone-16", category: "product", votes: 99, updatedAt: ago(1), a: entity("iPhone 16"), b: entity("Pixel 9") },
      { id: "p4", slug: "sony-vs-bose", category: "product", votes: 1, updatedAt: ago(1), a: entity("Sony"), b: entity("Bose") },
    ];
    const publics = generateCandidates(snapshot(mine, [], pool)).filter((c) => c.kind === "public_trending");
    expect(publics.map((c) => c.url)).toEqual(["/compare/oneplus-13-vs-xiaomi-15"]);
    expect(publics[0].facts.votes).toBe(18);
    expect(publics[0].comparisonId).toBe("p1");
  });
});

describe("scoring and suppression", () => {
  const strong = () => digest("React", "Vue", { lastRefreshedAt: ago(1), changedFacts: 3 });

  it("never shows the same discovery twice", () => {
    const item = strong();
    const first = pickDiscovery(snapshot([item]));
    expect(first).not.toBeNull();
    const again = pickDiscovery(snapshot([item], [record({ kind: first!.kind, dedupeKey: first!.dedupeKey })]));
    expect(again).toBeNull();
  });

  it("is deterministic", () => {
    const mine = [strong(), digest("Notion", "Obsidian", { scoreA: 7, scoreB: 7.1 })];
    expect(pickDiscovery(snapshot(mine))?.dedupeKey).toBe(pickDiscovery(snapshot(mine))?.dedupeKey);
  });

  it("mutes a kind after repeated 'Not interested' and halves it after one", () => {
    const one = [record({ kind: "facts_changed", notInterestedAt: ago(3), createdAt: ago(3) })];
    const two = [...one, record({ kind: "facts_changed", notInterestedAt: ago(9), createdAt: ago(9) })];
    expect(kindMultiplier(one, "facts_changed", NOW)).toBeCloseTo(0.5);
    expect(kindMultiplier(two, "facts_changed", NOW)).toBe(0);
    expect(kindMultiplier(two, "close_call", NOW)).toBe(1);
    expect(pickDiscovery(snapshot([strong()], two))).toBeNull();
  });

  it("forgets 'Not interested' after the memory window", () => {
    const old = [record({ kind: "facts_changed", notInterestedAt: ago(120), createdAt: ago(120) }), record({ kind: "facts_changed", notInterestedAt: ago(130), createdAt: ago(130) })];
    expect(kindMultiplier(old, "facts_changed", NOW)).toBe(1);
  });

  it("rewards kinds the user opens and softens ignored ones", () => {
    const opened = [record({ kind: "close_call", openedAt: ago(4), createdAt: ago(4) })];
    const ignored = [record({ kind: "close_call", createdAt: ago(5) }), record({ kind: "close_call", createdAt: ago(8) })];
    expect(kindMultiplier(opened, "close_call", NOW)).toBeGreaterThan(1);
    expect(kindMultiplier(ignored, "close_call", NOW)).toBeLessThan(1);
  });

  it("prefers variety: the same kind within a week scores lower", () => {
    const item = digest("React", "Vue", { lastRefreshedAt: ago(1), changedFacts: 3 });
    const fresh = pickDiscovery(snapshot([item]));
    const repeated = pickDiscovery(snapshot([item], [record({ kind: "facts_changed", createdAt: ago(2), dedupeKey: "other" })]));
    expect(repeated!.score).toBeLessThan(fresh!.score);
  });

  it("drops candidates under the quality bar", () => {
    const weak = digest("Tool C", "Tool D", { createdAt: ago(9), updatedAt: ago(9), questionCount: 0 });
    const result = pickDiscovery(snapshot([weak], [record({ kind: "follow_up", notInterestedAt: ago(2), createdAt: ago(2) })]));
    expect(result === null || result.score >= MIN_DISCOVERY_SCORE).toBe(true);
  });
});

describe("caps and dormancy", () => {
  const gate = (frequency: "off" | "light" | "balanced" | "lively", history: DiscoveryRecord[], enabled = true) =>
    evaluateDiscoveryGate({ now: NOW, frequency, enabled, history });

  it("honors off and the Discoveries switch completely", () => {
    expect(gate("off", [])).toEqual({ ok: false, reason: "off" });
    expect(gate("lively", [], false)).toEqual({ ok: false, reason: "disabled" });
  });

  it("allows at most one discovery in any 24 hours", () => {
    expect(gate("lively", [record({ createdAt: new Date(NOW.getTime() - 3_600_000) })])).toEqual({ ok: false, reason: "daily-cap" });
    expect(gate("lively", [record({ createdAt: ago(1.1), openedAt: ago(1) })])).toEqual({ ok: true });
  });

  it("caps the week by frequency: light 1, balanced 2, lively 3", () => {
    expect(DISCOVERY_WEEKLY_CAP).toEqual({ light: 1, balanced: 2, lively: 3 });
    const week = (count: number) => Array.from({ length: count }, (_, i) => record({ createdAt: ago(1.5 + i), openedAt: ago(1) }));
    expect(gate("light", week(1)).ok).toBe(false);
    expect(gate("balanced", week(1)).ok).toBe(true);
    expect(gate("balanced", week(2))).toEqual({ ok: false, reason: "weekly-cap" });
    expect(gate("lively", week(2)).ok).toBe(true);
    expect(gate("lively", week(3))).toEqual({ ok: false, reason: "weekly-cap" });
  });

  it("goes quiet after eight ignored discoveries and recovers once one is answered", () => {
    const ignored = Array.from({ length: 8 }, (_, i) => record({ createdAt: ago(10 + i * 8) }));
    expect(ignoredDiscoveryStreak(ignored, NOW)).toBe(8);
    expect(gate("lively", ignored)).toEqual({ ok: false, reason: "dormant" });
    const recovered = [record({ createdAt: ago(10), openedAt: ago(9) }), ...ignored.slice(1)];
    expect(gate("lively", recovered).ok).toBe(true);
  });

  it("does not count the discovery still within its grace period as ignored", () => {
    expect(ignoredDiscoveryStreak([record({ createdAt: ago(0.5) })], NOW)).toBe(0);
  });
});
