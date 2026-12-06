import { describe, expect, it, vi } from "vitest";

vi.mock("../redis.js", () => ({ redisGet: vi.fn(async () => null), redisSet: vi.fn(async () => undefined) }));
vi.mock("../log.js", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { buildEntitySearchQueries, isPrimaryAiBenchmarkUrl } from "../search.js";

describe("AI comparison source strategy", () => {
  it("uses the three primary benchmark providers and official docs within the existing search budget", () => {
    const queries = buildEntitySearchQueries("Claude Sonnet 4.5", "coding", "ai_tool");
    expect(queries).toHaveLength(4);
    expect(queries[0]).toContain('"Claude Sonnet 4.5" site:artificialanalysis.ai');
    expect(queries[1]).toContain("site:designarena.ai");
    expect(queries[2]).toContain("site:vals.ai");
    expect(queries[3]).toContain("official pricing model card privacy limits");
    expect(queries[3]).toContain("coding");
  });

  it("keeps existing topic-specific research for other comparisons", () => {
    const queries = buildEntitySearchQueries("Stanford", undefined, "education");
    expect(queries).toHaveLength(4);
    expect(queries.some(query => query.includes("curriculum tuition"))).toBe(true);
    expect(queries.some(query => query.includes("artificialanalysis"))).toBe(false);
  });

  it("does not mistake a spoofed domain, URL query or insecure transport for a benchmark provider", () => {
    expect(isPrimaryAiBenchmarkUrl("https://www.vals.ai/benchmarks")).toBe(true);
    expect(isPrimaryAiBenchmarkUrl("https://artificialanalysis.ai/models/test")).toBe(true);
    for (const url of ["https://vals.ai.evil.test", "https://evil.test/?url=https://vals.ai", "https://designarena.ai@evil.test", "http://vals.ai", "javascript:alert(1)"]) {
      expect(isPrimaryAiBenchmarkUrl(url)).toBe(false);
    }
  });

  it("retains all three evaluators and product documentation when benchmark pages dominate results", async () => {
    vi.resetModules();
    vi.stubEnv("TAVILY_API_KEY", "test-key");
    const fetchMock = vi.fn(async (_url: unknown, init: RequestInit) => {
      const { query } = JSON.parse(String(init.body));
      const domain = /site:([a-z.]+)/.exec(query)?.[1] ?? "anthropic.com";
      return new Response(JSON.stringify({ results: [1, 2, 3].map(index => ({ url: `https://${domain}/page-${index}`, title: "Claude Sonnet 4.5", content: "Measured evaluation or official documentation", score: 0.9 })) }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const { searchEntitySources } = await import("../search.js");
      const results = await searchEntitySources("Claude Sonnet 4.5", "coding", "ai_tool");
      expect(results).toHaveLength(8);
      expect(new Set(results.map(result => new URL(result.url).hostname))).toEqual(new Set(["artificialanalysis.ai", "designarena.ai", "vals.ai", "anthropic.com"]));
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
