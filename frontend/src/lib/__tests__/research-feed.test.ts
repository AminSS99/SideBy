// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch }));

import { RESEARCH_STARTED_EVENT } from "@/lib/background-research";
import { useResearchFeed } from "../research-feed";
import { groupResearch } from "@/components/layout/ResearchNav";

const item = (id: string, extra: Record<string, unknown> = {}) => ({
  id, query: id, status: "completed" as const, progress: 100, entityA: null, entityB: null, ...extra,
});
const response = (comparisons: unknown[]) => ({ ok: true, json: async () => ({ comparisons }) });

describe("research feed", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });
  afterEach(cleanup);

  it("shares one request between subscribers and forgets on the last unmount", async () => {
    apiFetch.mockResolvedValue(response([item("a")]));
    const first = renderHook(() => useResearchFeed());
    const second = renderHook(() => useResearchFeed());
    await act(async () => undefined);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(second.result.current).toHaveLength(1);

    first.unmount();
    second.unmount();
    apiFetch.mockReturnValue(new Promise(() => undefined));
    // The next person to sign in must not see the previous list.
    expect(renderHook(() => useResearchFeed()).result.current).toBeNull();
  });

  it("asks again when research starts while a request is in flight", async () => {
    let finish!: (value: unknown) => void;
    apiFetch.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    apiFetch.mockResolvedValue(response([item("new")]));
    const hook = renderHook(() => useResearchFeed());
    await act(async () => {
      window.dispatchEvent(new Event(RESEARCH_STARTED_EVENT));
      finish(response([]));
    });
    await act(async () => undefined);
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(hook.result.current?.[0]?.id).toBe("new");
  });
});

describe("sidebar grouping", () => {
  const items = [
    item("run", { status: "running", isFavorited: true }),
    item("pin", { isFavorited: true }),
    item("plain", { entityA: "Neon", entityB: "Turso", tags: ["database"] }),
  ];

  it("lists every comparison in one group only", () => {
    const groups = groupResearch(items);
    expect(groups.running.map((i) => i.id)).toEqual(["run"]);
    expect(groups.pinned.map((i) => i.id)).toEqual(["pin"]);
    expect(groups.recent.map((i) => i.id)).toEqual(["plain"]);
  });

  it("filters by entity or tag", () => {
    expect(groupResearch(items, "turso").recent.map((i) => i.id)).toEqual(["plain"]);
    expect(groupResearch(items, "database").recent.map((i) => i.id)).toEqual(["plain"]);
    expect(groupResearch(items, "zzz").recent).toEqual([]);
  });
});
