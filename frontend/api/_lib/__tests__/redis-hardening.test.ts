import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redisSet: vi.fn(async () => "OK"),
  redisEval: vi.fn(async () => 1),
  redisIncrby: vi.fn(async () => 1),
  redisExpire: vi.fn(async () => 1),
  pgCalls: 0,
  shouldFailInit: true,
  sqlMock: vi.fn(),
}));

vi.mock("@upstash/redis", () => ({
  Redis: vi.fn().mockImplementation(function MockRedis() {
    return {
      set: mocks.redisSet,
      eval: mocks.redisEval,
      incrby: mocks.redisIncrby,
      expire: mocks.redisExpire,
    };
  }),
}));

vi.mock("@neondatabase/serverless", () => ({
  neon: vi.fn(() => {
    return (strings: TemplateStringsArray, ..._values: unknown[]) => {
      const sqlText = strings.join(" ");
      mocks.pgCalls += 1;
      if (sqlText.includes("create table if not exists sideby_runtime_kv")) {
        if (mocks.shouldFailInit) {
          return Promise.reject(new Error("Neon cold start timeout"));
        }
        return Promise.resolve([]);
      }
      return mocks.sqlMock(sqlText);
    };
  }),
}));

describe("redis hardening", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    mocks.pgCalls = 0;
    mocks.shouldFailInit = true;
    mocks.sqlMock.mockResolvedValue([{ value: 1 }]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("skips oversized cache writes and clamps TTLs above 7 days", async () => {
    vi.stubEnv("REDIS_URL", "https://redis.example.test");
    vi.stubEnv("REDIS_TOKEN", "test_token");

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const {
      redisSet,
      MAX_CACHED_VALUE_BYTES,
      MAX_CACHE_TTL_SECONDS,
    } = await import("../redis.js");

    const hugePayload = { blob: "x".repeat(MAX_CACHED_VALUE_BYTES + 1024) };
    await redisSet("cmp:huge", hugePayload, 99_999_999);
    expect(mocks.redisSet).not.toHaveBeenCalled();

    await redisSet("cmp:ok", { small: true }, 99_999_999);
    expect(mocks.redisSet).toHaveBeenCalledWith(
      "cmp:ok",
      { small: true },
      { ex: MAX_CACHE_TTL_SECONDS },
    );
    warnSpy.mockRestore();
  });

  it("increments counters with an atomic Lua eval + TTL instead of separate incrby/expire calls", async () => {
    vi.stubEnv("REDIS_URL", "https://redis.example.test");
    vi.stubEnv("REDIS_TOKEN", "test_token");
    mocks.redisEval.mockResolvedValueOnce(4);

    const { redisIncrement } = await import("../redis.js");
    const count = await redisIncrement("rl:user_1:compare", 1, 86400);

    expect(count).toBe(4);
    expect(mocks.redisEval).toHaveBeenCalledTimes(1);
    expect(mocks.redisEval).toHaveBeenCalledWith(
      expect.stringMatching(/redis\.call\("incrby"/i),
      ["rl:user_1:compare"],
      [1, 86400],
    );
    expect(mocks.redisIncrby).not.toHaveBeenCalled();
    expect(mocks.redisExpire).not.toHaveBeenCalled();
  });

  it("clears failed pgStoreReady initialization so a subsequent Postgres fallback call can recover", async () => {
    vi.stubEnv("REDIS_URL", "");
    vi.stubEnv("REDIS_TOKEN", "");
    vi.stubEnv("DATABASE_URL", "postgres://user:pass@neon.example.test/db");

    const { redisGet } = await import("../redis.js");
    await expect(redisGet("key:1")).rejects.toThrow("Neon cold start timeout");

    mocks.shouldFailInit = false;
    mocks.sqlMock.mockResolvedValueOnce([{ value: { recovered: true } }]);

    await expect(redisGet("key:1")).resolves.toEqual({ recovered: true });
  });
});
