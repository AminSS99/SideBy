import { describe, expect, it } from "vitest";
import {
  DORMANT_AFTER_IGNORED,
  FREQUENCY_PROFILES,
  SUGGESTION_POOL,
  buildEngagementCopy,
  chooseEngagementKind,
  composeUrl,
  evaluateSendGate,
  isInsideSendWindow,
  isValidTimeZone,
  learnPreferredHour,
  localHour,
  normalizeLocale,
  pickSuggestions,
  planNextEligibleAt,
  planWelcomeAt,
  snapIntoSendWindow,
  type Rng,
  type Suggestion,
} from "../engagement-planner.js";

/** Deterministic RNG cycling through fixed values. */
const seq = (...values: number[]): Rng => {
  let i = 0;
  return () => values[i++ % values.length];
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe("time zones", () => {
  it("validates IANA zones and falls back to UTC", () => {
    expect(isValidTimeZone("Asia/Baku")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("x".repeat(100))).toBe(false);
    expect(localHour(new Date("2026-12-09T12:00:00Z"), "nonsense")).toBe(12);
  });

  it("computes local hours across offsets", () => {
    const at = new Date("2026-12-09T12:00:00Z");
    expect(localHour(at, "Asia/Baku")).toBe(16); // UTC+4
    expect(localHour(at, "America/New_York")).toBe(7); // UTC-5 in December
  });

  it("recognises the 09:00–21:00 local send window", () => {
    expect(isInsideSendWindow(new Date("2026-12-09T06:00:00Z"), "Asia/Baku")).toBe(true); // 10:00
    expect(isInsideSendWindow(new Date("2026-12-09T20:00:00Z"), "Asia/Baku")).toBe(false); // 00:00
    expect(isInsideSendWindow(new Date("2026-12-09T22:00:00Z"), "UTC")).toBe(false);
  });
});

describe("snapIntoSendWindow", () => {
  it("leaves in-window targets untouched when there is no preferred hour", () => {
    const target = new Date("2026-12-09T10:30:00Z");
    expect(snapIntoSendWindow(target, "UTC", null, seq(0.9)).getTime()).toBe(target.getTime());
  });

  it("pushes night-time targets to the next morning window", () => {
    const target = new Date("2026-12-09T23:30:00Z"); // 23:30 UTC
    const snapped = snapIntoSendWindow(target, "UTC", null, seq(0.5));
    expect(snapped.getTime()).toBeGreaterThan(target.getTime());
    expect(isInsideSendWindow(snapped, "UTC")).toBe(true);
    expect(localHour(snapped, "UTC")).toBe(10); // 09:00 + 60 min jitter
  });

  it("moves early-morning targets to the same day's window start", () => {
    const target = new Date("2026-12-09T03:00:00Z");
    const snapped = snapIntoSendWindow(target, "UTC", null, seq(0));
    expect(snapped.toISOString()).toBe("2026-12-09T09:00:00.000Z");
  });

  it("aims at the learned favourite hour most of the time", () => {
    const target = new Date("2026-12-09T10:00:00Z");
    const snapped = snapIntoSendWindow(target, "UTC", 18, seq(0.1, 0.5));
    expect(localHour(snapped, "UTC")).toBe(18);
  });

  it("ignores a favourite hour outside the window", () => {
    const target = new Date("2026-12-09T10:00:00Z");
    expect(snapIntoSendWindow(target, "UTC", 3, seq(0.1)).getTime()).toBe(target.getTime());
  });

  it("respects the user's own timezone, not the server's", () => {
    const target = new Date("2026-12-09T02:00:00Z"); // 06:00 in Baku → before window
    const snapped = snapIntoSendWindow(target, "Asia/Baku", null, seq(0));
    expect(localHour(snapped, "Asia/Baku")).toBe(9);
  });
});

describe("planNextEligibleAt", () => {
  const now = new Date("2026-12-09T10:00:00Z");

  it("keeps gaps inside the frequency band", () => {
    for (const frequency of ["light", "balanced", "lively"] as const) {
      const profile = FREQUENCY_PROFILES[frequency];
      for (const roll of [0, 0.5, 0.99]) {
        const at = planNextEligibleAt(
          { now, frequency, ignoredStreak: 0, timeZone: "UTC", preferredHour: null },
          seq(roll, 0.5),
        );
        const gap = at.getTime() - now.getTime();
        // Window snapping can add up to ~a day on top of the band.
        expect(gap).toBeGreaterThanOrEqual(profile.minGapMs);
        expect(gap).toBeLessThanOrEqual(profile.maxGapMs + DAY);
        expect(isInsideSendWindow(at, "UTC")).toBe(true);
      }
    }
  });

  it("stretches the gap after ignored nudges", () => {
    const base = { now, frequency: "balanced" as const, timeZone: "UTC", preferredHour: null };
    const fresh = planNextEligibleAt({ ...base, ignoredStreak: 0 }, seq(0.5, 0.5));
    const ignored = planNextEligibleAt({ ...base, ignoredStreak: 4 }, seq(0.5, 0.5));
    expect(ignored.getTime() - now.getTime()).toBeGreaterThan(2 * (fresh.getTime() - now.getTime()));
  });

  it("never schedules beyond about a month", () => {
    const at = planNextEligibleAt(
      { now, frequency: "light", ignoredStreak: 50, timeZone: "UTC", preferredHour: null },
      seq(0.99, 0.5),
    );
    expect(at.getTime() - now.getTime()).toBeLessThanOrEqual(31 * DAY + DAY);
  });
});

describe("planWelcomeAt", () => {
  it("lands 40–150 minutes out (plus window snapping) in the user's daytime", () => {
    const now = new Date("2026-12-09T10:00:00Z");
    const at = planWelcomeAt(now, "UTC", seq(0, 0.5));
    expect(at.getTime() - now.getTime()).toBe(40 * 60_000);
    const late = planWelcomeAt(new Date("2026-12-09T22:00:00Z"), "UTC", seq(0.5, 0.2));
    expect(isInsideSendWindow(late, "UTC")).toBe(true);
    expect(late.getUTCDate()).toBe(10);
  });
});

describe("evaluateSendGate", () => {
  const base = {
    now: new Date("2026-12-09T12:00:00Z"),
    frequency: "balanced" as const,
    lastActiveAt: null,
    sentInLast7Days: 0,
    ignoredStreak: 0,
    timeZone: "UTC",
  };

  it("allows a normal send", () => {
    expect(evaluateSendGate(base).ok).toBe(true);
  });

  it("blocks when off, dormant, recently active, capped or at night", () => {
    expect(evaluateSendGate({ ...base, frequency: "off" }).reason).toBe("off");
    expect(evaluateSendGate({ ...base, ignoredStreak: DORMANT_AFTER_IGNORED }).reason).toBe("dormant");
    expect(
      evaluateSendGate({ ...base, lastActiveAt: new Date(base.now.getTime() - 2 * HOUR) }).reason,
    ).toBe("recently-active");
    expect(evaluateSendGate({ ...base, sentInLast7Days: 3 }).reason).toBe("weekly-cap");
    expect(evaluateSendGate({ ...base, now: new Date("2026-12-09T02:00:00Z") }).reason).toBe("quiet-hours");
  });

  it("allows a send once the user has been away long enough", () => {
    expect(
      evaluateSendGate({ ...base, lastActiveAt: new Date(base.now.getTime() - 30 * HOUR) }).ok,
    ).toBe(true);
  });
});

describe("learnPreferredHour", () => {
  it("needs at least two opens", () => {
    expect(learnPreferredHour([new Date("2026-12-09T18:10:00Z")], "UTC")).toBeNull();
  });

  it("returns the most common in-window local hour", () => {
    const opens = ["2026-12-01T18:05:00Z", "2026-12-03T18:40:00Z", "2026-12-04T09:15:00Z"].map((s) => new Date(s));
    expect(learnPreferredHour(opens, "UTC")).toBe(18);
  });

  it("ignores opens outside the send window", () => {
    const opens = ["2026-12-01T03:00:00Z", "2026-12-02T03:30:00Z"].map((s) => new Date(s));
    expect(learnPreferredHour(opens, "UTC")).toBeNull();
  });
});

describe("pickSuggestions", () => {
  const now = new Date("2026-12-09T12:00:00Z");

  it("returns distinct, well-formed suggestions", () => {
    const picks = pickSuggestions({ now, history: [], count: 3 }, Math.random);
    expect(picks).toHaveLength(3);
    expect(new Set(picks.map((p) => p.query)).size).toBe(3);
    expect(new Set(picks.map((p) => p.category)).size).toBe(3);
    for (const pick of picks) expect(pick.query).toBe(`${pick.a} vs ${pick.b}`);
  });

  it("skips pairs the user already compared", () => {
    const history = [{ query: "React vs Vue for dashboards", category: "developer_tool", createdAt: now }];
    for (let i = 0; i < 50; i += 1) {
      const picks = pickSuggestions({ now, history, count: 3 }, Math.random);
      expect(picks.map((p) => p.query)).not.toContain("React vs Vue");
    }
  });

  it("never repeats recently suggested pairs", () => {
    const recent = SUGGESTION_POOL.slice(0, SUGGESTION_POOL.length - 4).map((t) => `${t.a} vs ${t.b}`);
    const picks = pickSuggestions({ now, history: [], recentlySuggested: recent, count: 3 }, Math.random);
    for (const pick of picks) expect(recent).not.toContain(pick.query);
  });

  it("leans toward categories the user researches", () => {
    const history = Array.from({ length: 6 }, (_, i) => ({
      query: `my software question ${i}`,
      category: "ai_tool",
      createdAt: new Date(now.getTime() - i * DAY),
    }));
    let aiLeads = 0;
    const runs = 400;
    for (let i = 0; i < runs; i += 1) {
      const [first] = pickSuggestions({ now, history, count: 1 }, Math.random);
      if (first.category === "ai_tool") aiLeads += 1;
    }
    // ai_tool is 4 of 52 pool entries (~8%) uniformly; the boost must clearly beat that.
    expect(aiLeads / runs).toBeGreaterThan(0.25);
  });

  it("falls back gracefully when the pool is exhausted", () => {
    const recent = SUGGESTION_POOL.map((t) => `${t.a} vs ${t.b}`);
    const picks = pickSuggestions({ now, history: [], recentlySuggested: recent, count: 2 }, Math.random);
    expect(picks).toHaveLength(2);
  });

  it("never suggests politics or sensitive topics", () => {
    const categories = new Set(SUGGESTION_POOL.map((t) => t.category));
    expect(categories.has("politics_policy")).toBe(false);
    expect(categories.has("sensitive")).toBe(false);
  });
});

describe("copy", () => {
  const suggestions: Suggestion[] = [
    { a: "React", b: "Vue", category: "developer_tool", query: "React vs Vue" },
    { a: "Notion", b: "Obsidian", category: "software", query: "Notion vs Obsidian" },
    { a: "ChatGPT", b: "Claude", category: "ai_tool", query: "ChatGPT vs Claude" },
  ];

  it("fits push limits in every locale, kind and variant", () => {
    for (const locale of ["en", "ru", "az"] as const) {
      for (const kind of ["engage.welcome", "engage.suggest", "engage.winback", "comparison.reminder"] as const) {
        for (let i = 0; i < 30; i += 1) {
          const copy = buildEngagementCopy(
            { locale, kind, suggestions, inactiveDays: 9, comparisonQuery: "x".repeat(300), personalized: i % 2 === 0 },
            Math.random,
          );
          expect(copy.title.length).toBeGreaterThan(0);
          expect(copy.title.length).toBeLessThanOrEqual(80);
          expect(copy.body.length).toBeGreaterThan(0);
          expect(copy.body.length).toBeLessThanOrEqual(160);
          expect(copy.title + copy.body).not.toContain("undefined");
        }
      }
    }
  });

  it("avoids repeating the previous variant", () => {
    for (let i = 0; i < 40; i += 1) {
      const copy = buildEngagementCopy(
        { locale: "en", kind: "engage.suggest", suggestions, personalized: false },
        Math.random,
        "a",
      );
      expect(copy.variant).not.toBe("a");
    }
  });

  it("mentions the suggested pairs in welcome copy", () => {
    const copy = buildEngagementCopy({ locale: "en", kind: "engage.welcome", suggestions, personalized: false }, seq(0));
    expect(copy.body).toContain("React vs Vue");
  });

  it("builds an app-relative composer deep link", () => {
    expect(composeUrl(suggestions[0])).toBe("/app/comparisons?q=React%20vs%20Vue");
    expect(composeUrl(undefined)).toBe("/app/comparisons");
    expect(/^\/(?!\/)[\w\-/.?=&%#]*$/.test(composeUrl({ a: "DALL·E", b: "Midjourney", category: "x", query: "DALL·E vs Midjourney" }))).toBe(true);
  });

  it("normalises locales and picks the nudge kind", () => {
    expect(normalizeLocale("ru-RU")).toBe("ru");
    expect(normalizeLocale("az")).toBe("az");
    expect(normalizeLocale("fr")).toBe("en");
    expect(chooseEngagementKind({ welcomeSent: false, inactiveDays: 30 })).toBe("engage.welcome");
    expect(chooseEngagementKind({ welcomeSent: true, inactiveDays: 8 })).toBe("engage.winback");
    expect(chooseEngagementKind({ welcomeSent: true, inactiveDays: 2 })).toBe("engage.suggest");
  });
});
