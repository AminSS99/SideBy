import { describe, expect, it } from "vitest";
import {
  analyzeComparison,
  buildLeaderboard,
  buildProsCons,
  classifyDomain,
  clusterEntities,
  computeTco,
  computeValueForMoney,
  deriveCriteria,
  entitiesMatch,
  extractPricing,
  extractSpecs,
  findAmounts,
  formatBibliography,
  formatCitation,
  normalizeEntityName,
  pairOutcomeFromResult,
  parseMeasure,
  rankEntities,
  recommend,
  resolveWeights,
  scoreSource,
  valuesAgree,
  verifyFacts,
  detectPeriod,
} from "../index";
import { phoneComparison, saasComparison } from "./fixtures";

const NOW = new Date("2026-12-01T00:00:00Z");

describe("entity matching", () => {
  it("normalizes corporate noise and articles", () => {
    expect(normalizeEntityName("The Notion Labs, Inc.")).toBe("notion labs");
    expect(normalizeEntityName("Node.js")).toBe("node js");
    expect(normalizeEntityName("Python 3.12")).toBe("python 3.12");
  });

  it("matches brand prefixes but never different model numbers", () => {
    expect(entitiesMatch("Apple iPhone 15 Pro", "iPhone 15 Pro")).toBe(true);
    expect(entitiesMatch("iPhone 15", "iPhone 14")).toBe(false);
    expect(entitiesMatch("MacBook Pro", "Pro")).toBe(false);
    expect(entitiesMatch("React", "react")).toBe(true);
  });

  it("clusters spellings and keeps the most common display name", () => {
    const clusters = clusterEntities(["iPhone 16", "Apple iPhone 16", "iPhone 16", "Pixel 9"]);
    expect(clusters).toHaveLength(2);
    expect(clusters.find((cluster) => cluster.aliases.includes("Apple iPhone 16"))?.displayName).toBe("iPhone 16");
  });
});

describe("spec extraction", () => {
  it("parses units with thousands separators and normalizes them", () => {
    expect(parseMeasure("5,000 mAh")?.normalized).toBe(5000);
    expect(parseMeasure("1.2 kg", "Weight")?.normalized).toBeCloseTo(1200);
    expect(parseMeasure("2 TB")?.normalized).toBe(2000);
    expect(parseMeasure("3.2 GHz")?.normalized).toBe(3.2e9);
  });

  it("refuses ambiguous units without a matching label", () => {
    expect(parseMeasure("5G, Wi-Fi 7", "Connectivity")).toBeNull();
    expect(parseMeasure("187 g", "Weight")?.value).toBe(187);
    expect(parseMeasure("Ships in 2 h", "Delivery")).toBeNull();
  });

  it("does not treat prices as specs", () => {
    expect(parseMeasure("$799")).toBeNull();
  });

  it("decides winners only for comparable rows, respecting direction", () => {
    const rows = extractSpecs(phoneComparison);
    const battery = rows.find((row) => row.key === "battery capacity")!;
    expect(battery.winner).toBe("a");
    expect(battery.deltaPct).toBeCloseTo(32, 0);
    const weight = rows.find((row) => row.key === "weight")!;
    expect(weight.direction).toBe("lower");
    expect(weight.winner).toBe("b");
    const connectivity = rows.find((row) => row.key === "connectivity")!;
    expect(connectivity.comparable).toBe(false);
    expect(connectivity.cells.b).toBeNull();
  });
});

describe("pricing", () => {
  it("finds explicit currency amounts and ignores market sizes", () => {
    expect(findAmounts("$799")).toEqual([{ amount: 799, currency: "USD", index: 0 }]);
    expect(findAmounts("Atlassian revenue was $4.4B")).toEqual([]);
    expect(findAmounts("€5.16 per user")[0]).toMatchObject({ amount: 5.16, currency: "EUR" });
    expect(findAmounts("1,299 USD")[0]).toMatchObject({ amount: 1299, currency: "USD" });
  });

  it("detects billing periods", () => {
    expect(detectPeriod("$10/mo")).toBe("month");
    expect(detectPeriod("billed annually")).toBe("year");
    expect(detectPeriod("MSRP")).toBe("one_time");
    expect(detectPeriod("$10")).toBe("unknown");
  });

  it("compares like-for-like entry prices", () => {
    const pricing = extractPricing(phoneComparison);
    expect(pricing.byEntity.a.entry?.amount).toBe(799);
    expect(pricing.byEntity.b.entry?.amount).toBe(829);
    expect(pricing.comparable).toBe(true);
    expect(pricing.cheaper).toBe("a");
    expect(pricing.differencePct).toBeCloseTo(3.8, 1);
  });

  it("never converts currencies and flags free tiers", () => {
    const pricing = extractPricing(saasComparison);
    expect(pricing.comparable).toBe(false);
    expect(pricing.reason).toBe("currency_mismatch");
    expect(pricing.byEntity.a.hasFreeTier).toBe(true);
    expect(pricing.byEntity.a.entry?.perSeat).toBe(true);
    expect(pricing.byEntity.b.points.map((point) => point.amount)).toEqual([5.16]);
  });

  it("computes value for money only when prices are comparable", () => {
    const pricing = extractPricing(phoneComparison);
    const value = computeValueForMoney({ a: 81.7, b: 75 }, pricing);
    expect(value.available).toBe(true);
    expect(value.betterValue).toBe("a");
    expect(value.index?.a).toBe(100);
    expect(computeValueForMoney({ a: 80, b: 70 }, extractPricing(saasComparison)).available).toBe(false);
  });

  it("computes TCO from recurring and one-time prices", () => {
    const notion = extractPricing(saasComparison).byEntity.a.entry!;
    expect(computeTco(notion, { years: 2, seats: 5 })).toMatchObject({ total: 1200, currency: "USD" });
    const pixel = extractPricing(phoneComparison).byEntity.a.entry!;
    expect(computeTco(pixel, { years: 3, seats: 4 })?.total).toBe(799);
  });
});

describe("credibility", () => {
  it("classifies domains into tiers", () => {
    expect(classifyDomain("nist.gov")).toBe("government");
    expect(classifyDomain("cs.stanford.edu")).toBe("academic");
    expect(classifyDomain("store.google.com", ["Google Pixel 9"])).toBe("official");
    expect(classifyDomain("docs.python.org", ["Python"])).toBe("documentation");
    expect(classifyDomain("reddit.com")).toBe("community");
    expect(classifyDomain("airbnb.com", ["MacBook Air"])).toBe("unknown");
    expect(classifyDomain("apple.com", ["iPhone 16 Pro"])).toBe("official");
    expect(classifyDomain("store.google.com", ["Pixel 9 Pro"])).toBe("official");
    expect(classifyDomain("help.openai.com", ["ChatGPT Plus"])).toBe("documentation");
    expect(classifyDomain("apple.com.evil.test", ["iPhone 16 Pro"])).toBe("unknown");
    expect(classifyDomain("iphonexyz.com", ["iPhone 16 Pro"])).toBe("unknown");
    expect(classifyDomain("vals.ai")).toBe("expert_review");
    expect(classifyDomain("www.designarena.ai", ["Claude"])).toBe("expert_review");
    expect(classifyDomain("artificialanalysis.ai", ["GPT-4.1"])).toBe("expert_review");
  });

  it("explains every adjustment", () => {
    const scored = scoreSource({ title: "Old thread", url: "http://reddit.com/r/x", fetchedAt: "2023-01-01T00:00:00Z" }, { now: NOW });
    expect(scored.band).toBe("low");
    expect(scored.signals.map((signal) => signal.code)).toEqual(["insecure_transport", "retrieved_over_2y"]);
    expect(scoreSource({ title: "x", url: "not a url" }).domain).toBeNull();
  });
});

describe("verification", () => {
  it("agrees on equivalent measured values only", () => {
    expect(valuesAgree("4,700 mAh", "4700 mAh")).toBe(true);
    expect(valuesAgree("4,700 mAh", "5000 mAh")).toBe(false);
    expect(valuesAgree("$799", "799 USD")).toBe(true);
  });

  it("requires an independent domain to corroborate", () => {
    const summary = verifyFacts(phoneComparison);
    const byLabel = (entity: string, label: string) => summary.facts.filter((fact) => fact.evidence.entity === entity && fact.evidence.label === label);
    // Pixel battery is backed by Google's own page and a GSMArena summary.
    expect(byLabel("a", "Battery capacity")[0].status).toBe("corroborated");
    // Pixel camera appears on two independent domains.
    expect(byLabel("a", "Main camera").every((fact) => fact.status === "corroborated")).toBe(true);
    // iPhone weight: apple.com fact + GSMArena summary mentions 170 g.
    expect(byLabel("b", "Weight")[0].status).toBe("corroborated");
    expect(byLabel("b", "Ecosystem")[0].status).toBe("unsourced");
    expect(summary.counts.unsourced).toBe(1);
    expect(summary.sourcedRate).toBeLessThan(1);
  });
});

describe("ranking and recommendation", () => {
  it("derives criteria from pipeline scores, falling back to category outcomes", () => {
    expect(deriveCriteria(phoneComparison)[0]).toMatchObject({ name: "Battery", scores: { a: 85, b: 75 }, basis: "pipeline_score" });
    expect(deriveCriteria(saasComparison)[0]).toMatchObject({ scores: { a: 100, b: 0 }, basis: "category_outcome" });
  });

  it("maps profile keywords onto criteria via synonyms", () => {
    const weights = resolveWeights(deriveCriteria(phoneComparison), { camera: 10, price: 0 });
    expect(weights).toEqual({ Battery: 1, Camera: 10, "Price & value": 0 });
  });

  it("ranks with weights and finds the cheapest flip", () => {
    const criteria = deriveCriteria(phoneComparison);
    const neutral = rankEntities(["a", "b"], criteria, resolveWeights(criteria, {}));
    expect(neutral.leader).toBe("a");
    const cameraFirst = rankEntities(["a", "b"], criteria, resolveWeights(criteria, { camera: 10, price: 0, battery: 0 }));
    expect(cameraFirst.leader).toBe("b");
    expect(neutral.flipCriterion?.name).toBe("Camera");
  });

  it("recommends honestly under budget and must-have constraints", () => {
    const criteria = deriveCriteria(phoneComparison);
    const ranking = rankEntities(["a", "b"], criteria, resolveWeights(criteria, {}));
    const pricing = extractPricing(phoneComparison);
    const rec = recommend({
      result: phoneComparison,
      ranking,
      pricing,
      budget: { amount: 800, currency: "USD", period: "one_time" },
      mustHaves: ["Wi-Fi 7", "satellite SOS"],
    });
    expect(rec.fits.find((fit) => fit.key === "b")?.budget).toBe("over");
    expect(rec.fits.find((fit) => fit.key === "a")?.mustHaves).toEqual([
      { keyword: "Wi-Fi 7", met: true, evidenceLabel: "Connectivity" },
      { keyword: "satellite SOS", met: false, evidenceLabel: null },
    ]);
    // Nobody meets every must-have, so it falls back to the top-ranked option with caveats.
    expect(rec.recommended).toBe("a");
    expect(rec.caveats.map((caveat) => caveat.code)).toContain("no_evidence_for");
    expect(rec.caveats.map((caveat) => caveat.code)).toContain("over_budget");
  });
});

describe("pros and cons", () => {
  it("cites evidence for every item", () => {
    const pc = buildProsCons(phoneComparison, extractSpecs(phoneComparison));
    expect(pc.a.pros.map((item) => item.title)).toContain("Battery capacity");
    expect(pc.b.pros.map((item) => item.title)).toContain("Weight");
    for (const item of [...pc.a.pros, ...pc.a.cons, ...pc.b.pros, ...pc.b.cons]) {
      expect(item.evidence.length).toBeGreaterThan(0);
    }
    // Ties and uncited categories never become pros.
    expect(pc.b.pros.map((item) => item.title)).not.toContain("Ecosystem");
  });
});

describe("leaderboard", () => {
  it("merges spellings and ranks by Bradley–Terry strength", () => {
    const rows = buildLeaderboard([
      { comparisonId: "1", a: "iPhone 16", b: "Pixel 9", winner: "b", scoreA: 70, scoreB: 80 },
      { comparisonId: "2", a: "Apple iPhone 16", b: "Galaxy S24", winner: "a", scoreA: 78, scoreB: 72 },
      { comparisonId: "3", a: "Pixel 9", b: "Galaxy S24", winner: "a", scoreA: 82, scoreB: 70 },
    ]);
    expect(rows.map((row) => row.name)).toEqual(["Pixel 9", "iPhone 16", "Galaxy S24"]);
    expect(rows[0].wins).toBe(2);
    expect(rows[1].matches).toBe(2);
    expect(rows[0].rating).toBeGreaterThan(1500);
    expect(rows[2].rating).toBeLessThan(1500);
  });

  it("derives a match outcome from stored scores", () => {
    expect(pairOutcomeFromResult("x", phoneComparison)).toMatchObject({ a: "Google Pixel 9", winner: "a" });
    expect(pairOutcomeFromResult("x", { entities: { a: { name: "" }, b: { name: "B" } }, categories: [] })).toBeNull();
  });
});

describe("citations", () => {
  const source = { title: "Pixel 9 tech specs", url: "https://store.google.com/pixel_9", fetchedAt: "2026-11-20T00:00:00Z" };
  it("formats styles without inventing authors or dates", () => {
    expect(formatCitation(source, "apa")).toBe("Pixel 9 tech specs. (n.d.). store.google.com. Retrieved November 20, 2026, from https://store.google.com/pixel_9");
    expect(formatCitation(source, "mla")).toContain("Accessed 20 Nov. 2026.");
    expect(formatCitation(source, "bibtex")).toContain("howpublished = {\\url{https://store.google.com/pixel_9}}");
    expect(formatCitation(source, "ris")).toContain("TY  - ELEC");
  });

  it("deduplicates a bibliography", () => {
    expect(formatBibliography([source, source], "markdown", NOW).split("\n")).toHaveLength(1);
  });
});

describe("analyzeComparison", () => {
  it("produces a full, deterministic analysis", () => {
    const first = analyzeComparison(phoneComparison, { now: NOW });
    const second = analyzeComparison(phoneComparison, { now: NOW });
    expect(first).toEqual(second);
    expect(first.transparency.aiGenerated).toBeGreaterThan(0);
    expect(first.transparency.unavailable).toContainEqual({ entity: "a", category: "Ecosystem" });
    expect(first.value.available).toBe(true);
    expect(first.confidence.score).toBeGreaterThan(0);
    expect(first.credibility.sources[0].score).toBeGreaterThanOrEqual(first.credibility.sources.at(-1)!.score);
  });
});
