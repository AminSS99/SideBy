import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../redis.js", () => ({
  redisGet: vi.fn(async () => null),
  redisSet: vi.fn(async () => undefined),
}));
vi.mock("../log.js", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe("search provider fallback", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    process.env.TAVILY_API_KEY = "tavily-test";
    process.env.EXA_API_KEY = "exa-test";
    process.env.TINYFISH_API_KEY = "tf-test";
    delete process.env.KEENABLE_API_KEY;
    delete process.env.PARALLEL_API_KEY;
  });

  it("asks Keenable before Exa when it has a key, and keeps its page text", async () => {
    process.env.KEENABLE_API_KEY = "keen-test";
    const calls: Array<{ host: string; init?: RequestInit }> = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      calls.push({ host: url.host, init });
      if (url.host === "api.tavily.com") return new Response("quota", { status: 432 });
      return ok({ results: [{ title: "Pricing", url: "https://x.dev/pricing?utm_source=a", snippet: "p".repeat(5000) }] });
    }));
    const { searchTavily } = await import("../search.js");
    const results = await searchTavily({ query: "m vs n", maxResults: 4, includeRawContent: true });
    expect(calls.map((call) => call.host)).toEqual(["api.tavily.com", "api.keenable.ai"]);
    expect(calls[1].init?.headers).toMatchObject({ "X-API-Key": "keen-test" });
    expect(JSON.parse(String(calls[1].init?.body))).toMatchObject({ query: "m vs n", max_results: 4, snippet_max_length: 4000 });
    expect(results[0].url).toBe("https://x.dev/pricing");
    expect(results[0].content).toHaveLength(800);
    expect(results[0].rawContent).toHaveLength(4000);
  });

  it("uses Exa when Tavily fails, then TinyFish when Exa fails too", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(new URL(url).host);
      if (url.includes("tavily")) return new Response("quota", { status: 432 });
      if (url.includes("exa.ai")) return new Response("down", { status: 503 });
      return ok({ results: [{ title: "T", url: "https://example.com/a?utm_source=x", snippet: "s", position: 1 }] });
    }));
    const { searchTavily } = await import("../search.js");
    const results = await searchTavily({ query: "a vs b" });
    expect(calls).toEqual(["api.tavily.com", "api.exa.ai", "api.search.tinyfish.ai"]);
    expect(results[0].url).toBe("https://example.com/a");
  });

  it("stops at the first provider that answers", async () => {
    const fetchMock = vi.fn(async () => ok({ results: [{ title: "T", url: "https://x.dev/", content: "c", score: 0.9 }] }));
    vi.stubGlobal("fetch", fetchMock);
    const { searchTavily } = await import("../search.js");
    await searchTavily({ query: "c vs d" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws when every provider fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    const { searchTavily } = await import("../search.js");
    await expect(searchTavily({ query: "e vs f" })).rejects.toThrow(/All search providers failed/);
  });

  it("retries a transient failure when only one provider is configured", async () => {
    delete process.env.EXA_API_KEY;
    delete process.env.TINYFISH_API_KEY;
    const fetchMock = vi.fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValue(ok({ results: [{ title: "T", url: "https://x.dev/", content: "c", score: 0.9 }] }));
    vi.stubGlobal("fetch", fetchMock);
    const { searchTavily } = await import("../search.js");
    await expect(searchTavily({ query: "g vs h" })).resolves.toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("still tries the only provider while it is cooling down", async () => {
    delete process.env.EXA_API_KEY;
    delete process.env.TINYFISH_API_KEY;
    const fetchMock = vi.fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response("quota", { status: 432 }))
      .mockResolvedValue(ok({ results: [{ title: "T", url: "https://x.dev/", content: "c", score: 0.9 }] }));
    vi.stubGlobal("fetch", fetchMock);
    const { searchTavily } = await import("../search.js");
    await expect(searchTavily({ query: "i vs j" })).rejects.toThrow(/All search providers failed/);
    await expect(searchTavily({ query: "k vs l" })).resolves.toHaveLength(1);
  });
});

it("reserves each real provider attempt and stops fallback when the job budget is exhausted", async () => {
  vi.resetModules();
  vi.stubEnv("TAVILY_API_KEY", "test");
  vi.stubEnv("EXA_API_KEY", "test");
  const fetchMock = vi.fn(async () => new Response("failed", { status: 500 }));
  vi.stubGlobal("fetch", fetchMock);
  const { searchTavily } = await import("../search.js");
  const { JobBudgetExceededError } = await import("../job-limits.js");
  let attempts = 0;
  await expect(searchTavily({ query: "bounded", beforeRequest: () => {
    if (attempts >= 1) throw new JobBudgetExceededError("Search budget exhausted");
    attempts++;
  } })).rejects.toThrow("Search budget exhausted");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("keeps distinct search queries and raw-content requirements in separate cache entries", async () => {
  vi.resetModules();
  vi.stubEnv("TAVILY_API_KEY", "test");
  vi.stubGlobal("fetch", vi.fn(async () => ok({ results: [{ title: "T", url: "https://example.test/", content: "text", score: 1 }] })));
  const { redisGet } = await import("../redis.js");
  vi.mocked(redisGet).mockClear();
  const { searchTavily } = await import("../search.js");
  // These collide under the previous 32-bit polynomial query hash.
  await searchTavily({ query: "an" });
  await searchTavily({ query: "c0" });
  await searchTavily({ query: "an", includeRawContent: true });
  expect(new Set(vi.mocked(redisGet).mock.calls.map(call => call[0])).size).toBe(3);
});
