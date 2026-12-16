import { beforeEach, describe, expect, it, vi } from "vitest";

const kvStore = vi.hoisted(() => new Map<string, unknown>());

vi.mock("../redis.js", () => ({
  redisGet: vi.fn(async (key: string) => kvStore.get(key) ?? null),
  redisSet: vi.fn(async (key: string, value: unknown) => {
    kvStore.set(key, value);
  }),
}));

import { listUserSyncEvents, publishUserSyncEvent } from "../sync-bus.js";

describe("Cross-device sync event bus", () => {
  beforeEach(() => {
    kvStore.clear();
  });

  it("publishes monotonic sequence numbers and filters by sinceSeq", async () => {
    await publishUserSyncEvent("user_1", { type: "comparison.created", entityId: "cmp_1", source: "web" });
    await publishUserSyncEvent("user_1", { type: "comparison.progress", entityId: "cmp_1", meta: { progress: 35 } });
    await publishUserSyncEvent("user_1", { type: "comparison.completed", entityId: "cmp_1", source: "server" });

    const all = await listUserSyncEvents("user_1", 0);
    expect(all.seq).toBe(3);
    expect(all.events.map((e) => e.seq)).toEqual([1, 2, 3]);

    const delta = await listUserSyncEvents("user_1", 2);
    expect(delta.seq).toBe(3);
    expect(delta.events).toHaveLength(1);
    expect(delta.events[0].type).toBe("comparison.completed");
  });

  it("bounds the per-user buffer to 50 events while advancing seq", async () => {
    for (let i = 0; i < 65; i += 1) {
      await publishUserSyncEvent("user_2", { type: "comparison.updated", entityId: `cmp_${i}` });
    }

    const res = await listUserSyncEvents("user_2", 0);
    expect(res.seq).toBe(65);
    expect(res.events).toHaveLength(50);
    expect(res.events[0].seq).toBe(16);
    expect(res.events[49].seq).toBe(65);
  });
});
