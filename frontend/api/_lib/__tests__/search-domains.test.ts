import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../redis.js", () => ({
  redisGet: vi.fn(async () => null),
  redisSet: vi.fn(async () => undefined),
}));
vi.mock("../log.js", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

type TavilyHit = { title: string; url: string; content: string; score: number };

function stubTavily(resultsFor: (query: string) => TavilyHit[]) {
  const queries: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    // Only Tavily is configured; ignore any other provider's request shape.
    if (!String(input).includes("tavily")) return new Response("{}", { status: 503 });
    const body = JSON.parse(String(init?.body ?? "{}")) as { query: string };
    queries.push(body.query);
    return new Response(JSON.stringify({ results: resultsFor(body.query) }), { status: 200 });
  }));
  return queries;
}

describe("domain-aware entity search", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    process.env.TAVILY_API_KEY = "tavily-test";
  });

  it("reads the site itself first and ranks its own pages above third-party pages", async () => {
    const queries = stubTavily((query) =>
      query.startsWith("site:")
        ? [{ title: "Winoma", url: "https://winoma.app/", content: "Winoma helps…", score: 0.4 }]
        : [{ title: "Directory listing", url: "https://directory.example/winoma", content: "…", score: 0.9 }],
    );
    const { searchEntitySources } = await import("../search.js");

    const results = await searchEntitySources("winoma.app", undefined, "website");

    expect(queries.some((query) => query === "site:winoma.app")).toBe(true);
    expect(new URL(results[0].url).hostname).toBe("winoma.app");
  });

  it("falls back to the homepage when a new site is not indexed yet", async () => {
    stubTavily(() => []);
    const { searchEntitySources } = await import("../search.js");

    const results = await searchEntitySources("snapsolve.ink", undefined, "website");

    expect(results.map((result) => result.url)).toContain("https://snapsolve.ink/");
  });

  it("keeps category search angles for non-domain entities", async () => {
    const queries = stubTavily(() => []);
    const { searchEntitySources } = await import("../search.js");

    await searchEntitySources("Real Madrid", undefined, "sports");

    expect(queries.every((query) => !query.startsWith("site:"))).toBe(true);
    expect(queries.some((query) => query.includes("head to head"))).toBe(true);
  });
});
