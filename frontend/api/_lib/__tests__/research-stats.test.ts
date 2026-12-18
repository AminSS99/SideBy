import { describe, expect, it } from "vitest";
import { measureResearch } from "../research-stats.js";
import { buildEntitySearchQueries } from "../search.js";
import { selectExtractionSources } from "../source-selection.js";

describe("research measurements", () => {
  it("counts only independent domains as corroboration", () => {
    const stats = measureResearch({
      depth: "standard",
      durationMs: 1234.4,
      resultsReturned: 20,
      pagesDiscovered: 14,
      sources: [
        { url: "https://www.a.com/x" },
        { url: "https://a.com/y" },
        { url: "https://b.com/z" },
      ],
      pagesRead: 2,
      facts: [
        { entity: "Neon", dimension: "Price", citation: "https://www.a.com/x" },
        { entity: "Neon", dimension: "Price", citation: "https://a.com/y" },
        { entity: "Turso", dimension: "Price", citation: "https://a.com/y" },
        { entity: "Turso", dimension: "Price", citation: "https://b.com/z" },
        { entity: "Turso", dimension: "Scale", citation: "https://elsewhere.com/" },
      ],
      dimensionsCompared: 2,
    });
    expect(stats).toMatchObject({ domains: 2, factsExtracted: 5, factsCited: 4, corroboratedPoints: 1, durationMs: 1234 });
  });

  it("deep research searches more angles and reads more pages", () => {
    expect(buildEntitySearchQueries("Neon", "for startups", "developer_tool")).toHaveLength(4);
    expect(buildEntitySearchQueries("Neon", "for startups", "developer_tool", "deep")).toHaveLength(6);
    const sources = Array.from({ length: 24 }, (_, i) => ({ url: `https://s${i}.dev/`, entityName: i % 2 ? "a" : "b" }));
    expect(selectExtractionSources(sources, { category: "developer_tool" })).toHaveLength(8);
    expect(selectExtractionSources(sources, { category: "developer_tool", maxLimit: 14, limit: 14, pagesPerEntity: 6 })).toHaveLength(14);
  });
});
