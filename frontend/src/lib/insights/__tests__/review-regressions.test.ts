import { describe, expect, it } from "vitest";
import { checkMustHaves, recommend } from "../recommend";
import { computeValueForMoney, extractPricing } from "../pricing";
import { deriveCriteria, rankEntities, resolveWeights } from "../ranking";
import { verifyFacts } from "../verification";
import type { InsightFact, InsightResult } from "../types";

const sourceA = "https://vendor-a.example/specs";
const sourceB = "https://independent.example/specs";
const fact = (entity: "a" | "b", label: string, value: string, sourceUrl = sourceA): InsightFact => ({
  entity, label, value, sourceUrl,
});
const result = (facts: InsightFact[], summary?: string): InsightResult => ({
  entities: { a: { name: "Google Pixel 9" }, b: { name: "Apple iPhone 16" } },
  categories: [{ name: "Features", winner: "a", facts }],
  dimensions: [{ subject: "Features", a: 90, b: 70, fullMark: 100 }],
  sources: summary ? [{ title: "Independent specs", url: sourceB, summary }] : [],
});

describe("affirmative must-have evidence", () => {
  it.each([
    ["SSO", "Not supported"],
    ["SSO", "Does not support SSO"],
    ["SSO", "Unknown"],
    ["SSO", "SSO may be available"],
    ["SSO (not supported)", "SSO"],
    ["SSO", "No"],
    ["SSO", "Planned"],
    ["SSO", "Only on a custom plan"],
  ])("does not mark %s / %s as satisfied", (label, value) => {
    expect(checkMustHaves(result([fact("a", label, value)]), "a", ["SSO"])[0]).toMatchObject({ met: false, evidenceLabel: null });
  });

  it("requires a citation and whole feature boundaries", () => {
    expect(checkMustHaves(result([fact("a", "SSO", "Supported", "")]), "a", ["SSO"])[0].met).toBe(false);
    expect(checkMustHaves(result([fact("a", "SSO2", "Supported")]), "a", ["SSO"])[0].met).toBe(false);
    expect(checkMustHaves(result([fact("a", "SSO", "Yes")]), "a", ["SSO"])[0].met).toBe(true);
  });

  it("does not resolve conflicting cited statements by taking the first positive", () => {
    expect(checkMustHaves(result([fact("a", "SSO", "Supported"), fact("a", "SSO", "Not supported", sourceB)]), "a", ["SSO"])[0].met).toBe(false);
  });

  it("does not satisfy offline from an explicit lack of offline support", () => {
    expect(checkMustHaves(result([fact("a", "Offline support", "Does not support offline mode")]), "a", ["offline"])[0].met).toBe(false);
  });

  it("keeps an explicitly unsupported higher-scoring option outside the eligible pool", () => {
    const comparison = result([fact("a", "SSO", "Not supported"), fact("b", "SSO", "Supported", sourceB)]);
    const criteria = deriveCriteria(comparison);
    const ranking = rankEntities(["a", "b"], criteria, resolveWeights(criteria, {}));
    expect(recommend({ result: comparison, ranking, pricing: extractPricing(comparison), mustHaves: ["SSO"] }).recommended).toBe("b");
  });
});

describe("entity- and criterion-bound corroboration", () => {
  it.each([
    ["Apple iPhone 16 has a 5000 mAh battery.", "b", "Weight", "170 g"],
    ["Pixel 9 has a 5000 mAh battery.", "b", "Weight", "170 g"],
    ["Apple iPhone 16 has a 5000 mAh battery.", "a", "Weight", "198 g"],
    ["Pixel 9 accessory battery has 5000 mAh.", "a", "Weight", "198 g"],
  ] as const)("does not corroborate Pixel battery from unrelated passage %s", (summary, owner, label, value) => {
    const verification = verifyFacts(result([fact("a", "Battery capacity", "5000 mAh"), fact(owner, label, value, sourceB)], summary));
    expect(verification.facts[0].status).toBe("single_source");
    expect(verification.corroborationsBySource[sourceB]).toBeUndefined();
  });

  it("does not infer summary attribution for an unowned or mixed-entity source", () => {
    for (const facts of [
      [fact("a", "Battery capacity", "5000 mAh")],
      [fact("a", "Battery capacity", "5000 mAh"), fact("a", "Weight", "198 g", sourceB), fact("b", "Weight", "170 g", sourceB)],
    ]) {
      expect(verifyFacts(result(facts, "Pixel 9 has a 5000 mAh battery.")).facts[0].status).toBe("single_source");
    }
  });

  it.each(["Pro", "Ultra", "XL", "Max", "Plus", "a", "10", "Edition", "Pro XL", "(Pro)"])("does not borrow a matching battery value from Pixel 9 %s", suffix => {
    const verification = verifyFacts(result([
      fact("a", "Battery capacity", "5000 mAh"), fact("a", "Weight", "198 g", sourceB),
    ], `Pixel 9 ${suffix} has a 5000 mAh battery.`));
    expect(verification.facts[0].status).toBe("single_source");
    expect(verification.corroborationsBySource[sourceB]).toBeUndefined();
  });

  it("preserves base-model measurements immediately after the entity name", () => {
    expect(verifyFacts(result([
      fact("a", "Battery capacity", "5000 mAh"), fact("a", "Weight", "198 g", sourceB),
    ], "Pixel 9: 5000 mAh, 50 MP main camera.")).facts[0].status).toBe("corroborated");
  });

  it("permits a variant when it is the actual compared entity", () => {
    const comparison = result([
      fact("a", "Battery capacity", "5000 mAh"), fact("a", "Weight", "198 g", sourceB),
    ], "Pixel 9 Pro has a 5000 mAh battery.");
    comparison.entities.a.name = "Google Pixel 9 Pro";
    expect(verifyFacts(comparison).facts[0].status).toBe("corroborated");
  });

  it.each([
    "Pixel 9 Pro has 4700 mAh, while Pixel 9 has 5000 mAh.",
    "Pixel 9 Pro has 4700 mAh; Pixel 9: 5000 mAh.",
    "Pixel 9 Pro has 4700 mAh. Pixel 9 has 5000 mAh.",
    "Pixel 9 Pro has 4700 mAh, Pixel 9 has 5000 mAh.",
    "Pixel 9 has 5000 mAh, while Pixel 9 Pro has 4700 mAh.",
    "Pixel 9: 5,000 mAh, while Pixel 9 Pro has 4700 mAh.",
    "Pixel 9 Pro has 4700 mAh Pixel 9 has 5000 mAh.",
    "Google Pixel 9 Pro has 4700 mAh Google Pixel 9 has 5000 mAh.",
  ])("finds the attributed base-model clause in %s", summary => {
    expect(verifyFacts(result([
      fact("a", "Battery capacity", "5000 mAh"), fact("a", "Weight", "198 g", sourceB),
    ], summary)).facts[0].status).toBe("corroborated");
  });

  it.each([
    "Pixel 9 has 8 GB RAM, while Pixel 9 Pro has a 5000 mAh battery.",
    "Pixel 9 has 8 GB RAM and Pixel 9 Pro has a 5000 mAh battery.",
    "Pixel 9 has 8 GB RAM Pixel 9 Pro has a 5000 mAh battery.",
    "Pixel 9 Pro has 5000 mAh, while Pixel 9 has 4700 mAh.",
    "Pixel 9 weighs 198 g, whereas Pixel 9 Pro has a 5000 mAh battery.",
    "Pixel 9 Pro has 5000 mAh, Pixel 9 has 8 GB RAM.",
    "Pixel 9 has 8 GB RAM Samsung Galaxy S24 has a 5000 mAh battery.",
    "Pixel 9 has x5000 mAh rather than a measured battery specification.",
  ])("does not move another clause's measurement onto the base model in %s", summary => {
    const verification = verifyFacts(result([
      fact("a", "Battery capacity", "5000 mAh"), fact("a", "Weight", "198 g", sourceB),
    ], summary));
    expect(verification.facts[0].status).toBe("single_source");
    expect(verification.corroborationsBySource[sourceB]).toBeUndefined();
  });

  it.each([
    ["Weight", "1.37 kg", "Pixel 9 weighs 1.37 kg."],
    ["Weight", "1.37 kg", "Pixel 9 weighs 1,37 kg."],
    ["Battery energy", "59.5 Wh", "Pixel 9 has a 59.5 Wh battery."],
    ["Battery energy", "59.5 Wh", "Pixel 9 has a 59,5 Wh battery."],
    ["Battery capacity", "5000.5 mAh", "Pixel 9 has a 5,000.5 mAh battery."],
    ["Weight", "1.37 kg", "Pixel 9 Pro weighs 1.5 kg, while Pixel 9 weighs 1.37 kg."],
  ])("preserves decimal corroboration for %s / %s in %s", (label, value, summary) => {
    const verification = verifyFacts(result([
      fact("a", label, value), fact("a", "Specification page", "Available", sourceB),
    ], summary));
    expect(verification.facts[0].status).toBe("corroborated");
    expect(verification.corroborationsBySource[sourceB]).toBe(1);
  });

  it.each([
    ["Weight", "1.37 kg", "Pixel 9 weighs 13.7 kg."],
    ["Weight", "1.37 kg", "Pixel 9 weighs 11.37 kg."],
    ["Weight", "1.37 kg", "Pixel 9 Pro weighs 1.37 kg."],
    ["Weight", "1.37 kg", "Pixel 9 has 8 GB RAM, while Pixel 9 Pro weighs 1.37 kg."],
    ["Weight", "1.37 kg", "Pixel 9 weighs 1 kg; 37 kg is another measurement."],
    ["Battery energy", "59.5 Wh", "Pixel 9 has 8 GB RAM and Samsung Galaxy S24 has a 59.5 Wh battery."],
  ])("does not borrow a decimal measurement for %s / %s from %s", (label, value, summary) => {
    const verification = verifyFacts(result([
      fact("a", label, value), fact("a", "Specification page", "Available", sourceB),
    ], summary));
    expect(verification.facts[0].status).toBe("single_source");
    expect(verification.corroborationsBySource[sourceB]).toBeUndefined();
  });

  it.each([
    ["Pixel 9.5 weighs 1.37 kg.", "corroborated"],
    ["Pixel 9x5 weighs 1.37 kg.", "single_source"],
  ])("matches punctuation in model names literally in %s", (summary, status) => {
    const comparison = result([
      fact("a", "Weight", "1.37 kg"), fact("a", "Specification page", "Available", sourceB),
    ], summary);
    comparison.entities.a.name = "Google Pixel 9.5";
    expect(verifyFacts(comparison).facts[0].status).toBe(status);
  });

  it.each([
    ["Storage", "8 GB", "Pixel 9 has 8 GB RAM."],
    ["Main camera", "48 MP", "Pixel 9 has a 48 MP front camera."],
    ["Starting price", "$10 per month", "Pixel 9 accessory costs $10 per month."],
    ["Starting price", "$10 per month", "Pixel 9 costs €10 per month."],
  ])("does not corroborate %s from a different criterion or price claim", (label, value, summary) => {
    const verification = verifyFacts(result([fact("a", label, value), fact("a", "Weight", "198 g", sourceB)], summary));
    expect(verification.facts[0].status).toBe("single_source");
    expect(verification.corroborationsBySource[sourceB]).toBeUndefined();
  });
});

describe("comparable pricing units", () => {
  it("does not rank a per-seat entry price against a flat subscription", () => {
    const pricing = extractPricing(result([fact("a", "Price", "$10 per user per month"), fact("b", "Price", "$30 per month")]));
    expect(pricing).toMatchObject({ comparable: false, reason: "unit_mismatch", cheaper: null, differencePct: null });
    expect(computeValueForMoney({ a: 90, b: 70 }, pricing)).toMatchObject({ available: false, betterValue: null });
  });

  it("still compares monthly and annual prices with the same seat basis", () => {
    const pricing = extractPricing(result([fact("a", "Price", "$10 per user per month"), fact("b", "Price", "$240 per user per year")]));
    expect(pricing).toMatchObject({ comparable: true, cheaper: "a" });
  });

  it("chooses a same-unit alternative without reintroducing the mixed cheapest pair", () => {
    const pricing = extractPricing(result([
      fact("a", "Entry price", "$10 per user per month"),
      fact("a", "Flat plan", "$40 per month"),
      fact("b", "Price", "$30 per month"),
    ]));
    expect(pricing).toMatchObject({ comparable: true, cheaper: "b" });
    expect(pricing.byEntity.a.entry).toMatchObject({ amount: 40, perSeat: false });
  });
});
