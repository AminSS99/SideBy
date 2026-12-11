import { describe, expect, it, vi } from "vitest";
import { checkEntityImageUserLimit } from "../user-limit.js";

describe("image-backfill admission", () => {
  it("enforces a per-user burst allowance across comparison IDs", async () => {
    const increment = vi.fn(async () => 4);
    const limit = await checkEntityImageUserLimit("user_a", increment, 120_000);
    expect(limit).toMatchObject({ allowed: false, limit: 3, window: "minute", resetAt: 180_000 });
    expect(increment).toHaveBeenCalledWith("images:user:user_a:minute:2", 1, 60);
    expect(increment).toHaveBeenCalledTimes(1);
  });

  it("enforces a separate daily cap without consuming comparison quotas", async () => {
    const increment = vi.fn(async (key: string) => key.includes(":day:") ? 31 : 1);
    expect(await checkEntityImageUserLimit("user_a", increment, 120_000)).toMatchObject({ allowed: false, limit: 30, remaining: 0, window: "day" });
    expect(increment).toHaveBeenCalledWith("images:user:user_a:day:0", 1, 86_400);
  });

  it("rejects anonymous users and propagates unavailable counters", async () => {
    const increment = vi.fn(async () => { throw new Error("offline"); });
    expect(await checkEntityImageUserLimit(null, increment)).toMatchObject({ allowed: false });
    expect(increment).not.toHaveBeenCalled();
    await expect(checkEntityImageUserLimit("user_a", increment)).rejects.toThrow("offline");
  });
});
