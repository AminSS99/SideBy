import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * In-memory Redis model with real TTL semantics (TTL is -1 when a key has no
 * expiry). `eval` runs the counter script's documented behaviour so the test
 * covers the contract redisIncrement relies on: increment, then set the TTL
 * whenever the key has none.
 */
const store = new Map<string, { value: number; ttl: number }>();
const commands: string[] = [];

const fake = {
  incrby: vi.fn(async (key: string, amount: number) => {
    commands.push("incrby");
    const entry = store.get(key) ?? { value: 0, ttl: -1 };
    entry.value += amount;
    store.set(key, entry);
    return entry.value;
  }),
  expire: vi.fn(async (key: string, seconds: number) => {
    commands.push("expire");
    const entry = store.get(key);
    if (!entry) return 0;
    entry.ttl = seconds;
    return 1;
  }),
  eval: vi.fn(async (script: string, keys: string[], args: Array<number | string>) => {
    commands.push("eval");
    const { INCREMENT_WITH_TTL_SCRIPT } = await import("../redis.js");
    if (script !== INCREMENT_WITH_TTL_SCRIPT) throw new Error("unexpected script");
    const [key] = keys;
    const entry = store.get(key) ?? { value: 0, ttl: -1 };
    entry.value += Number(args[0]);
    if (entry.ttl < 0) entry.ttl = Number(args[1]);
    store.set(key, entry);
    return entry.value;
  }),
};

vi.mock("@upstash/redis", () => ({
  Redis: class {
    constructor() {
      return fake;
    }
  },
}));

import { INCREMENT_WITH_TTL_SCRIPT, redisIncrement } from "../redis.js";

describe("redisIncrement window expiry", () => {
  beforeAll(() => {
    vi.stubEnv("REDIS_URL", "https://redis.test.invalid");
    vi.stubEnv("REDIS_TOKEN", "test-token");
  });
  afterAll(() => vi.unstubAllEnvs());
  beforeEach(() => {
    store.clear();
    commands.length = 0;
    vi.clearAllMocks();
  });

  it("repairs a counter that was left without a TTL (previously a permanent rate limit)", async () => {
    // State left behind when the old INCRBY succeeded but its EXPIRE failed.
    store.set("rate:user:u1:comparison:0", { value: 5, ttl: -1 });

    const value = await redisIncrement("rate:user:u1:comparison:0", 1, 60);

    expect(value).toBe(6);
    expect(store.get("rate:user:u1:comparison:0")?.ttl).toBe(60);
  });

  it("sets the TTL atomically in the same command that creates the counter", async () => {
    await redisIncrement("usage:global:chat:2026-11-28", 1, 3600);

    expect(commands).toEqual(["eval"]);
    expect(fake.expire).not.toHaveBeenCalled();
    expect(store.get("usage:global:chat:2026-11-28")).toEqual({ value: 1, ttl: 3600 });
  });

  it("does not extend an existing fixed window", async () => {
    store.set("rate:ip:1.2.3.4:chat:0", { value: 2, ttl: 12 });

    await redisIncrement("rate:ip:1.2.3.4:chat:0", 1, 60);

    expect(store.get("rate:ip:1.2.3.4:chat:0")).toEqual({ value: 3, ttl: 12 });
  });

  it("keeps plain INCRBY for counters without a window", async () => {
    await redisIncrement("counter:no-ttl", 2);

    expect(commands).toEqual(["incrby"]);
    expect(store.get("counter:no-ttl")).toEqual({ value: 2, ttl: -1 });
  });

  it("only re-applies EXPIRE when the key has no TTL", () => {
    expect(INCREMENT_WITH_TTL_SCRIPT).toContain('redis.call("INCRBY", KEYS[1], ARGV[1])');
    expect(INCREMENT_WITH_TTL_SCRIPT).toMatch(/if redis\.call\("TTL", KEYS\[1\]\) < 0 then\s+redis\.call\("EXPIRE", KEYS\[1\], ARGV\[2\]\)/);
  });
});
