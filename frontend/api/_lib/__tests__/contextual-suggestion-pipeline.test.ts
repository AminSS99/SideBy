import { expect, it } from "vitest";
import { buildResultJson } from "../job-engine.js";
import { groundFacts } from "../research-grounding.js";
import { deriveContextualSuggestions } from "../../../src/lib/contextualSuggestions.js";

it("preserves atomic campus-city labels through grounded pipeline result serialization into follow-up city comparisons", () => {
  const entities = [{ name: "University of Cambridge" }, { name: "University of Oxford" }];
  const sources = [
    { url: "https://www.cam.ac.uk/about-the-university", title: "Cambridge campus", content: "The main campus city is Cambridge." },
    { url: "https://www.ox.ac.uk/about", title: "Oxford campus", content: "The main campus city is Oxford." },
  ];
  const facts = groundFacts(entities.map((entity, index) => ({ entity: entity.name, dimension: "Learning Format", label: "Campus city", value: index === 0 ? "Cambridge" : "Oxford", confidence: 0.9, citation: sources[index].url })), entities.map(entity => entity.name), ["Learning Format"], sources.map(source => source.url));
  const result = buildResultJson({ entities }, sources, facts, entities.map(entity => ({ entity: entity.name, dimension: "Learning Format", score: 70, rationale: "Documented campus" })), { summary: "Different campus cities." }, [{ name: "Learning Format", weight: 1 }]);
  const saved = JSON.parse(JSON.stringify(result));
  expect(saved.categories[0].facts.map((fact: { label: string }) => fact.label)).toEqual(["Campus city", "Campus city"]);
  expect(deriveContextualSuggestions(saved).find(suggestion => suggestion.relationType === "campus_location")).toMatchObject({ entities: { a: "Cambridge", b: "Oxford" }, category: "place", evidence: [{ sourceUrl: sources[0].url }, { sourceUrl: sources[1].url }] });
});
