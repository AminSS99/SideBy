import { expect, it } from "vitest";
import { selectExtractionSources } from "../source-selection.js";

const rankedSources = ["Claude Sonnet 4.5", "GPT-4.1"].flatMap((entityName, entity) => [
  ...["artificialanalysis.ai", "designarena.ai", "vals.ai"].flatMap(host => [1, 2].map(index => ({ url: `https://${host}/model-${entity}/benchmark-${index}`, entityName }))),
  { url: entity === 0 ? "https://www.anthropic.com/pricing" : "https://platform.openai.com/docs/overview", entityName },
]);

it("reserves vendor documentation for both models when benchmark URLs dominate the ranked source lists", () => {
  const selected = selectExtractionSources(rankedSources, { category: "ai_tool" });
  expect(selected).toHaveLength(8);
  expect(selected.map(source => source.url)).toContain("https://www.anthropic.com/pricing");
  expect(selected.map(source => source.url)).toContain("https://platform.openai.com/docs/overview");
  expect(new Set(selected.map(source => source.url)).size).toBe(selected.length);
});

it("keeps documentation when structured benchmark packets consume some of the eight extraction slots", () => {
  const selected = selectExtractionSources(rankedSources, { category: "ai_tool", limit: 5 });
  expect(selected).toHaveLength(5);
  expect(selected.slice(0, 2).map(source => new URL(source.url).hostname)).toEqual(["www.anthropic.com", "platform.openai.com"]);
});

it("retains balanced per-entity selection for other comparison topics", () => {
  const selected = selectExtractionSources(rankedSources, { category: "software", limit: 6 });
  expect(selected.slice(0, 3).every(source => source.entityName === "Claude Sonnet 4.5")).toBe(true);
  expect(selected.slice(3).every(source => source.entityName === "GPT-4.1")).toBe(true);
  expect(selectExtractionSources(rankedSources, { category: "ai_tool", limit: 0 })).toEqual([]);
});
