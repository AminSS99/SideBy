// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { studioKeys } from "@/lib/studioApi";

const { apiFetchMock } = vi.hoisted(() => ({
  apiFetchMock: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  apiFetch: apiFetchMock,
}));

vi.mock("@/config/env", () => ({
  buildApiUrl: (path: string) => path,
}));

import {
  CROSS_DEVICE_SYNC_EVENT,
  useCrossDeviceSync,
  type ClientSyncEvent,
} from "../useCrossDeviceSync";

function SyncHarness({ enabled }: { enabled: boolean }) {
  useCrossDeviceSync(enabled);
  return null;
}

describe("useCrossDeviceSync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    apiFetchMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("treats a seq=0 baseline poll as initialized and delivers the first real event afterward", async () => {
    const responses = [
      {
        seq: 0,
        serverTime: "2026-12-16T18:00:00.000Z",
        events: [],
      },
      {
        seq: 1,
        serverTime: "2026-12-16T18:00:12.000Z",
        events: [
          {
            seq: 1,
            type: "comparison.completed",
            entityId: "cmp-1",
            timestamp: "2026-12-16T18:00:10.000Z",
            source: "ios",
          },
          {
            seq: 2,
            type: "priority_profile.updated",
            entityId: "prof-1",
            timestamp: "2026-12-16T18:00:11.000Z",
            source: "ios",
          },
          {
            seq: 3,
            type: "collection.updated",
            entityId: "col-1",
            timestamp: "2026-12-16T18:00:12.000Z",
            source: "ios",
          },
        ],
      },
    ];

    apiFetchMock.mockImplementation(async () => {
      const payload = responses.shift() ?? { seq: 1, serverTime: "2026-12-16T18:00:24.000Z", events: [] };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const dispatched: ClientSyncEvent[][] = [];
    const listener = (evt: Event) => {
      dispatched.push((evt as CustomEvent<ClientSyncEvent[]>).detail);
    };
    window.addEventListener(CROSS_DEVICE_SYNC_EVENT, listener);

    render(
      <QueryClientProvider client={queryClient}>
        <SyncHarness enabled />
      </QueryClientProvider>,
    );

    // Flush baseline seq=0 poll
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(dispatched).toHaveLength(0);

    // Advance one interval so the next poll runs with seq=1 events
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12_000);
    });

    const invalidatedKeys = invalidateSpy.mock.calls.map((call) => call[0]?.queryKey);
    expect(invalidatedKeys).toContainEqual(["app-comparison", "cmp-1"]);
    expect(invalidatedKeys).toContainEqual(["comparison-latest-change", "cmp-1"]);
    expect(invalidatedKeys).toContainEqual(studioKeys.collections("cmp-1"));
    expect(invalidatedKeys).toContainEqual(["comparisons"]);
    expect(invalidatedKeys).toContainEqual(["studio", "library"]);
    expect(invalidatedKeys).toContainEqual(studioKeys.profiles);
    expect(invalidatedKeys).toContainEqual(["studio", "collections"]);
    expect(invalidatedKeys).toContainEqual(studioKeys.collection("col-1"));

    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]?.map((e) => e.entityId)).toEqual(["cmp-1", "prof-1", "col-1"]);

    window.removeEventListener(CROSS_DEVICE_SYNC_EVENT, listener);
  });
});
