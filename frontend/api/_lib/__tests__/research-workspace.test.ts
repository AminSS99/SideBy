import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { VercelResponse } from "@vercel/node";
import { evaluateAlertRule, type AlertRule } from "../price-alerts.js";
import { sendRouteError, requireUuidParam, cleanText } from "../route-utils.js";
import { generateShareSlug } from "../collections.js";
import { tallyVotes } from "../../_routes/comparisons/[id]/votes.js";
import { relatednessScore } from "../../_routes/comparisons/[id]/related.js";
import { mergeActivity } from "../../_routes/comparisons/[id]/activity.js";
import { fillDays } from "../../_routes/ai-ledger.js";
import { escapeLike } from "../../_routes/library.js";
import { factKeyFor } from "../../_routes/comparisons/[id]/fact-flags.js";
import { readResearchPreferences, DEFAULT_RESEARCH_PREFERENCES } from "../../../src/lib/researchPreferences.js";
import { renderTemplateQuery, isValidTemplatePattern, BUILT_IN_TEMPLATES } from "../../../src/lib/comparisonTemplates.js";
import { PRIORITY_SYNONYMS } from "../../../src/lib/insights/index.js";
import type { PricePoint } from "../../../src/lib/insights/index.js";

vi.mock("../../../src/db/index.js", () => ({ createDbClient: () => ({}) }));

const point = (amount: number, currency = "USD", period: PricePoint["period"] = "one_time"): PricePoint => ({
  entity: "a",
  amount,
  currency,
  period,
  perSeat: false,
  monthly: null,
  label: "Price",
  raw: `$${amount}`,
  evidence: { entity: "a", label: "Price", value: `$${amount}`, sourceUrl: "https://example.com", sourceTitle: null, confidence: 0.9 },
});

const rule = (overrides: Partial<AlertRule>): AlertRule => ({
  condition: "below",
  targetAmount: 700,
  currency: "USD",
  lastSeenAmount: null,
  lastSeenCurrency: null,
  lastSeenPeriod: null,
  ...overrides,
});

describe("price alert rules", () => {
  it("never triggers without a cited price", () => {
    expect(evaluateAlertRule(rule({}), null)).toEqual({ triggered: false, current: null, reason: "no_cited_price" });
  });

  it("triggers thresholds only in the same currency", () => {
    expect(evaluateAlertRule(rule({}), point(699)).triggered).toBe(true);
    expect(evaluateAlertRule(rule({}), point(701)).reason).toBe("threshold_not_met");
    expect(evaluateAlertRule(rule({}), point(500, "EUR")).reason).toBe("currency_mismatch");
    expect(evaluateAlertRule(rule({ condition: "above", targetAmount: 900 }), point(950)).triggered).toBe(true);
  });

  it("detects any change in amount, currency or billing basis", () => {
    const watching = rule({ condition: "any_change", targetAmount: null, lastSeenAmount: 799, lastSeenCurrency: "USD", lastSeenPeriod: "one_time" });
    expect(evaluateAlertRule(watching, point(799)).triggered).toBe(false);
    expect(evaluateAlertRule(watching, point(749)).reason).toBe("price_changed");
    expect(evaluateAlertRule(watching, point(799, "USD", "month")).triggered).toBe(true);
  });
});

describe("collaboration helpers", () => {
  it("tallies votes and reports the leader", () => {
    expect(tallyVotes(["a", "a", "b", "abstain"])).toEqual({ a: 2, b: 1, abstain: 1, total: 4, leader: "a" });
    expect(tallyVotes(["a", "b"]).leader).toBe("tie");
    expect(tallyVotes(["abstain"]).leader).toBeNull();
  });

  it("keys fact flags by entity and normalized label", () => {
    expect(factKeyFor("a", "Battery Capacity (mAh)")).toBe("a::battery capacity");
  });

  it("merges activity newest first and caps the list", () => {
    const merged = mergeActivity(
      [
        [{ id: "1", type: "note", actor: null, isMine: true, summary: "x", at: "2026-01-01T00:00:00Z" }],
        [{ id: "2", type: "vote", actor: "Ana", isMine: false, summary: "a", at: "2026-02-01T00:00:00Z" }],
      ],
      1,
    );
    expect(merged.map((event) => event.id)).toEqual(["2"]);
  });

  it("scores relatedness by shared entities", () => {
    expect(relatednessScore(["iPhone 16", "Pixel 9"], { entityA: "Google Pixel 9", entityB: "Apple iPhone 16" })).toBe(2);
    expect(relatednessScore(["iPhone 16", "Pixel 9"], { entityA: "Pixel 9", entityB: "Galaxy S24" })).toBe(1);
    expect(relatednessScore(["iPhone 16", "Pixel 9"], { entityA: "iPhone 15", entityB: null })).toBe(0);
  });
});

describe("ledger and library", () => {
  it("fills missing days with zeros", () => {
    const days = fillDays([{ day: "2026-12-01", cost: 0.12, tokens: 900, comparisons: 2 }], 3, new Date("2026-12-02T10:00:00Z"));
    expect(days.map((day) => day.day)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(days[1].cost).toBe(0.12);
    expect(days[2].comparisons).toBe(0);
  });

  it("escapes LIKE wildcards", () => {
    expect(escapeLike("100%_off\\")).toBe("100\\%\\_off\\\\");
  });
});

describe("preferences and templates", () => {
  it("reads preferences tolerantly, field by field", () => {
    expect(readResearchPreferences(undefined)).toEqual(DEFAULT_RESEARCH_PREFERENCES);
    expect(readResearchPreferences({ currency: "eur", tcoYears: 99, persona: "developer" })).toMatchObject({
      currency: "EUR",
      tcoYears: DEFAULT_RESEARCH_PREFERENCES.tcoYears,
      persona: "developer",
    });
  });

  it("renders templates only when both slots are filled", () => {
    expect(renderTemplateQuery("{a} vs {b}: price", { a: " Notion ", b: "Coda" })).toBe("Notion vs Coda: price");
    expect(renderTemplateQuery("{a} vs {b}", { a: "Notion", b: " " })).toBeNull();
    expect(isValidTemplatePattern("{a} only")).toBe(false);
  });

  it("ships valid built-in templates whose weights map onto priority keys", () => {
    const keys = new Set(Object.keys(PRIORITY_SYNONYMS));
    for (const template of BUILT_IN_TEMPLATES) {
      expect(isValidTemplatePattern(template.queryPattern)).toBe(true);
      for (const key of Object.keys(template.weights)) expect(keys.has(key)).toBe(true);
    }
  });
});

describe("route utils", () => {
  const makeRes = () => {
    const out: { status?: number; body?: unknown } = {};
    const res = {
      hasHeader: () => false,
      setHeader: vi.fn(),
      status: (code: number) => {
        out.status = code;
        return res;
      },
      json: (body: unknown) => {
        out.body = body;
        return res;
      },
    } as unknown as VercelResponse;
    return { res, out };
  };

  it("maps zod errors to 400 with the field path", () => {
    const { res, out } = makeRes();
    const parsed = z.object({ name: z.string().min(2) }).safeParse({ name: "" });
    sendRouteError(res, parsed.error, "fallback");
    expect(out.status).toBe(400);
    expect((out.body as { error: string }).error).toMatch(/^name: /);
  });

  it("hides 5xx detail but passes 4xx messages and codes", () => {
    const hidden = makeRes();
    sendRouteError(hidden.res, new Error("relation \"x\" does not exist"), "Unable to do it.");
    expect(hidden.out).toEqual({ status: 500, body: { error: "Unable to do it." } });
    const shown = makeRes();
    sendRouteError(shown.res, Object.assign(new Error("Full."), { statusCode: 409, code: "FULL" }), "x");
    expect(shown.out).toEqual({ status: 409, body: { error: "Full.", code: "FULL" } });
  });

  it("treats malformed ids as not found", () => {
    expect(() => requireUuidParam({ query: { id: "nope" } } as never, "id", "Collection")).toThrow("Collection not found.");
    expect(() => requireUuidParam({ query: {} } as never, "id")).toThrow("Resource id is required.");
  });

  it("cleans control characters", () => {
    expect(cleanText("  a\u0000b\n\n c ")).toBe("a b c");
  });

  it("mints unguessable lowercase share slugs", () => {
    const slugs = new Set(Array.from({ length: 200 }, () => generateShareSlug()));
    expect(slugs.size).toBe(200);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]{12}$/);
  });
});
