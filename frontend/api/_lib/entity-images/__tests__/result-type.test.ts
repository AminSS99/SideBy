import { expect, it } from "vitest";
import { buildResultJson } from "../../job-engine.js";

it("persists detected entity types in the result for later typed image backfill", () => {
  const result = buildResultJson({
    entities: [{ name: "Vue", type: "JavaScript framework" }, { name: "React", type: "JavaScript library" }],
  }, [], [], [], { summary: "Comparison" }, []);
  expect(result.entities.a.type).toBe("JavaScript framework");
  expect(result.entities.b.type).toBe("JavaScript library");
});
