import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../redis.js", () => ({ redisGet: vi.fn(async () => null), redisSet: vi.fn(async () => undefined) }));
vi.mock("../log.js", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

describe("page extraction", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ["times out", () => Promise.reject(new DOMException("timeout", "TimeoutError"))],
    ["returns a non-JSON body", () => Promise.resolve(new Response("<html>", { status: 200 }))],
  ])("returns null when a page %s, so research continues on the snippet", async (_label, reply) => {
    vi.stubEnv("FIRECRAWL_API_KEY", "test");
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn(reply));
    const { extractPage } = await import("../firecrawl.js");
    await expect(extractPage("https://example.com/page")).resolves.toBeNull();
  });
});
