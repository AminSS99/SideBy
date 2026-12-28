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
  CROSS_DEVICE_SYNC_RESET_EVENT,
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
      await vi.advanceTimersByTimeAsync(60_000);
    });

    const invalidatedKeys = invalidateSpy.mock.calls.map((call) => call[0]?.queryKey);
    expect(invalidatedKeys).toContainEqual(["app-comparison", "cmp-1"]);
    expect(invalidatedKeys).toContainEqual(["comparison-versions", "cmp-1"]);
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

  it("rebases when the server ring resets after expiry instead of stranding on an obsolete cursor", async () => {
    const requestedUrls: string[] = [];
    const responses = [
      { seq: 100, serverTime: "2026-12-16T18:00:00.000Z", reset: false, events: [] },
      { seq: 0, serverTime: "2026-12-17T18:00:12.000Z", reset: true, events: [] },
      {
        seq: 1,
        serverTime: "2026-12-17T18:00:24.000Z",
        reset: false,
        events: [
          {
            seq: 1,
            type: "collection.updated",
            entityId: "col-rebound",
            timestamp: "2026-12-17T18:00:20.000Z",
            source: "ios",
          },
        ],
      },
    ];

    apiFetchMock.mockImplementation(async (url: string) => {
      requestedUrls.push(url);
      const payload = responses.shift() ?? { seq: 1, serverTime: "2026-12-17T18:00:36.000Z", reset: false, events: [] };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const resetEvents: Array<{ seq: number }> = [];
    const onReset = (evt: Event) => {
      resetEvents.push((evt as CustomEvent<{ seq: number }>).detail);
    };
    window.addEventListener(CROSS_DEVICE_SYNC_RESET_EVENT, onReset);

    render(
      <QueryClientProvider client={queryClient}>
        <SyncHarness enabled />
      </QueryClientProvider>,
    );

    // Baseline poll (seq=100)
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(resetEvents).toHaveLength(0);

    // Ring expired / reset to 0 (with empty events) -> must still notify ComparisonsPage!
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(resetEvents).toEqual([{ seq: 0 }]);
    expect(invalidateSpy.mock.calls.map((c) => c[0]?.queryKey)).toContainEqual(["comparisons"]);
    expect(invalidateSpy.mock.calls.map((c) => c[0]?.queryKey)).toContainEqual(studioKeys.profiles);

    // Next poll must use since=0 and receive seq=1!
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });

    expect(requestedUrls).toEqual([
      "/api/sync/events?since=0",
      "/api/sync/events?since=100",
      "/api/sync/events?since=0",
    ]);
    expect(invalidateSpy.mock.calls.map((c) => c[0]?.queryKey)).toContainEqual(
      studioKeys.collection("col-rebound"),
    );

    window.removeEventListener(CROSS_DEVICE_SYNC_RESET_EVENT, onReset);
  });

  const reply = (body: object) => ({ ok: true, json: async () => body });
  const snapshot = (extra: object = {}) => ({ seq: 1, serverTime: "2026-12-28T00:00:00.000Z", events: [], inbox: 5, ...extra });
  const mount = (userId?: string) => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    function Harness() {
      useCrossDeviceSync(true, userId);
      return null;
    }
    render(
      <QueryClientProvider client={queryClient}>
        <Harness />
      </QueryClientProvider>,
    );
    return () => invalidate.mock.calls.filter((call) => call[0]?.queryKey === studioKeys.notifications).length;
  };
  const advance = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  it("re-reads the inbox only when the server says it changed", async () => {
    let inbox = 5;
    apiFetchMock.mockImplementation(async () => reply(snapshot({ inbox })));
    const inboxReads = mount();

    await advance(3 * 60_000);
    expect(inboxReads()).toBe(0);

    inbox = 6;
    await advance(60_000);
    expect(inboxReads()).toBe(1);
  });

  it("keeps re-reading the inbox when the server sends no signal", async () => {
    apiFetchMock.mockImplementation(async () => reply(snapshot({ inbox: undefined })));
    const inboxReads = mount();

    await advance(2 * 60_000);
    expect(inboxReads()).toBe(1);
  });

  it("backs off in an untouched tab and catches up on the next touch", async () => {
    apiFetchMock.mockImplementation(async () => reply(snapshot()));
    mount();

    await advance(30 * 60_000);
    // Every minute would be 31 requests; backed off it is about one per four minutes.
    expect(apiFetchMock.mock.calls.length).toBeLessThanOrEqual(14);

    const before = apiFetchMock.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    expect(apiFetchMock.mock.calls.length).toBe(before + 1);
  });

  it("uses another window's answer instead of asking again", async () => {
    apiFetchMock.mockImplementation(async () => reply(snapshot()));
    const inboxReads = mount("user_1");
    await advance(1_000);
    const before = apiFetchMock.mock.calls.length;

    vi.useRealTimers();
    const other = new BroadcastChannel("sideby:sync");
    await act(async () => {
      other.postMessage({ userId: "someone_else", since: 1, data: snapshot({ inbox: 8 }) });
      other.postMessage({ userId: "user_1", since: 1, data: snapshot({ inbox: 9 }) });
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    other.close();

    expect(inboxReads()).toBe(1);
    expect(apiFetchMock.mock.calls.length).toBe(before);
  });

  it("catches a change that landed just before the first poll, and ignores a late shared answer", async () => {
    apiFetchMock.mockImplementation(async () => reply(snapshot({ seq: 12, inbox: Date.now() - 1_000 })));
    const inboxReads = mount("user_1");
    await advance(1_000);
    expect(inboxReads()).toBe(1);

    const resets: unknown[] = [];
    const onReset = () => resets.push(true);
    window.addEventListener(CROSS_DEVICE_SYNC_RESET_EVENT, onReset);
    vi.useRealTimers();
    const other = new BroadcastChannel("sideby:sync");
    await act(async () => {
      other.postMessage({ userId: "user_1", since: 10, data: snapshot({ seq: 11, inbox: 1 }) });
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    other.close();
    window.removeEventListener(CROSS_DEVICE_SYNC_RESET_EVENT, onReset);

    expect(resets).toEqual([]);
    expect(inboxReads()).toBe(1);
  });
});
