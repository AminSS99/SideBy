import { beforeEach, describe, expect, it, vi } from "vitest";

const { appendMock, getMock } = vi.hoisted(() => ({
  appendMock: vi.fn(),
  getMock: vi.fn(async () => null),
}));

vi.mock("../redis.js", () => ({
  redisGet: getMock,
  redisSet: vi.fn(),
  redisAppendRingEvent: appendMock,
}));

import { publishUserSyncEvent } from "../sync-bus.js";

describe("Cross-device sync event bus (atomic store path)", () => {
  beforeEach(() => {
    appendMock.mockReset();
    getMock.mockClear();
  });

  it("uses redisAppendRingEvent atomically without calling redisGet/redisSet when available", async () => {
    appendMock.mockResolvedValueOnce(42);

    const published = await publishUserSyncEvent(
      "user_atomic",
      {
        type: "collection.updated",
        entityId: "col_99",
        source: "ios",
      },
      new Date("2026-12-16T18:10:00.000Z"),
    );

    expect(appendMock).toHaveBeenCalledTimes(1);
    expect(appendMock).toHaveBeenCalledWith(
      "sideby:sync:user:user_atomic",
      {
        type: "collection.updated",
        entityId: "col_99",
        timestamp: "2026-12-16T18:10:00.000Z",
        source: "ios",
      },
      50,
      86_400,
    );
    expect(getMock).not.toHaveBeenCalled();
    expect(published).toEqual({
      seq: 42,
      type: "collection.updated",
      entityId: "col_99",
      timestamp: "2026-12-16T18:10:00.000Z",
      source: "ios",
    });
  });
});
