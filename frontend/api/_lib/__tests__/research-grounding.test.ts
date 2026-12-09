import { describe, expect, it } from "vitest";
import { groundFacts, validateScores, fallbackEvidence, corroborateReusableFacts, comparableDimensions } from "../research-grounding.js";

const fact = { entity: "React", dimension: "Pricing", value: "Free", confidence: 0, citation: "https://react.dev/docs" };
const entities = ["React", "Vue"];
const dimensions = ["Pricing"];

describe("research evidence boundaries", () => {
  it("rejects absent, fabricated and substring-spoofed citations", () => {
    const facts = [fact, { ...fact, citation: undefined }, { ...fact, citation: "https://react.dev/docs.evil.test" }, { ...fact, citation: "https://evil.test/?source=https://react.dev/docs" }];
    expect(groundFacts(facts, entities, dimensions, ["https://react.dev/docs"])).toEqual([fact]);
  });
  it("canonicalizes known names without assigning unknown names to an existing entity", () => {
    expect(groundFacts([{ ...fact, entity: " react ", dimension: "pricing" }, { ...fact, entity: "Angular" }, { ...fact, dimension: "Speed" }], entities, dimensions, [fact.citation])).toEqual([fact]);
  });
  it("permits only fragments to differ in citations, preserving page/query identity", () => {
    expect(groundFacts([{ ...fact, citation: `${fact.citation}#free` }], entities, dimensions, [fact.citation])).toEqual([fact]);
    expect(groundFacts([fact], entities, dimensions, [`${fact.citation}?version=2`])).toEqual([]);
  });
  it("leaves missing dimension evidence missing instead of copying an unrelated sentence", () => {
    expect(fallbackEvidence("React is a component library for building user interfaces.", "Pricing")).toBeNull();
    expect(fallbackEvidence("React pricing is free for developers and for commercial teams.", "Pricing")).toContain("pricing is free");
  });
  it("rejects unknown, unsupported, and duplicate scores", () => {
    const score = { entity: "React", dimension: "Pricing", score: 80, rationale: "Free" };
    expect(validateScores([score], entities, dimensions, [fact])).toEqual([score]);
    expect(() => validateScores([{ ...score, entity: "Angular" }], entities, dimensions, [fact])).toThrow();
    expect(() => validateScores([{ ...score, entity: "Vue" }], entities, dimensions, [fact])).toThrow();
    expect(() => validateScores([score, score], entities, dimensions, [fact])).toThrow();
  });
});


it("does not reuse private contextual claims or legacy facts without current page evidence", () => {
  const sources = [{ url: fact.citation, markdown: "React is free and uses an MIT license." }];
  const privateFact = { ...fact, value: "Our internal Project Falcon uses a secret deployment strategy." };
  expect(corroborateReusableFacts([fact, privateFact, { ...fact, citation: "https://other.example.test" }], sources)).toEqual([fact]);
});


it("never fills an omitted score with an invented midpoint", () => {
  expect(() => validateScores([], entities, dimensions, [fact])).toThrow(/omitted/);
  expect(comparableDimensions([{ name: "Pricing" }, { name: "Speed" }], entities, [
    { entity: "React", dimension: "Pricing" }, { entity: "Vue", dimension: "Pricing" },
    { entity: "React", dimension: "Speed" },
  ])).toEqual([{ name: "Pricing" }]);
});
