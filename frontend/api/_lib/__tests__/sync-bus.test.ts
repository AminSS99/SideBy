import { beforeEach, describe, expect, it, vi } from "vitest";

const kvStore = vi.hoisted(() => new Map<string, unknown>());
const asyncDelayMs = vi.hoisted(() => ({ value: 0 }));

vi.mock("../redis.js", () => ({
  redisGet: vi.fn(async (key: string) => {
    if (asyncDelayMs.value > 0) {
      await new Promise((resolve) => setTimeout(resolve, asyncDelayMs.value));
    }
    return kvStore.get(key) ?? null;
  }),
  redisSet: vi.fn(async (key: string, value: unknown) => {
    if (asyncDelayMs.value > 0) {
      await new Promise((resolve) => setTimeout(resolve, asyncDelayMs.value));
    }
    kvStore.set(key, value);
  }),
}));

import { listUserSyncEvents, publishUserSyncEvent } from "../sync-bus.js";

describe("Cross-device sync event bus", () => {
  beforeEach(() => {
    kvStore.clear();
    asyncDelayMs.value = 0;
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

  it("serializes concurrent publishes for the same user without sequence collisions or lost events", async () => {
    asyncDelayMs.value = 5;
    const published = await Promise.all([
      publishUserSyncEvent("user_concurrent", { type: "comparison.progress", entityId: "cmp_a", meta: { progress: 10 } }),
      publishUserSyncEvent("user_concurrent", { type: "comparison.progress", entityId: "cmp_a", meta: { progress: 30 } }),
      publishUserSyncEvent("user_concurrent", { type: "comparison.progress", entityId: "cmp_a", meta: { progress: 60 } }),
      publishUserSyncEvent("user_concurrent", { type: "comparison.completed", entityId: "cmp_a", source: "server" }),
      publishUserSyncEvent("user_concurrent", { type: "priority_profile.updated", entityId: "prof_1", source: "ios" }),
    ]);

    const seqs = published.map((e) => e?.seq);
    expect(seqs).toEqual([1, 2, 3, 4, 5]);

    const res = await listUserSyncEvents("user_concurrent", 0);
    expect(res.seq).toBe(5);
    expect(res.events).toHaveLength(5);
    expect(res.events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  it("signals reset and returns fresh events when a client presents a stale post-expiry cursor", async () => {
    await publishUserSyncEvent("user_expired", { type: "comparison.created", entityId: "cmp_new_1" });
    await publishUserSyncEvent("user_expired", { type: "collection.updated", entityId: "col_new_1" });

    const res = await listUserSyncEvents("user_expired", 100);
    expect(res.reset).toBe(true);
    expect(res.seq).toBe(2);
    expect(res.events.map((e) => e.seq)).toEqual([1, 2]);
  });
});
