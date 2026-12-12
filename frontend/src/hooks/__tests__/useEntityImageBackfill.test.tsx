// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ComparisonData } from "@/components/Comparison/types";
import { useEntityImageBackfill } from "../useEntityImageBackfill";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch }));
vi.mock("@/config/env", () => ({ buildApiUrl: (url: string) => url }));
afterEach(() => apiFetch.mockReset());

const result = { entities: { a: { name: "SnapSolve" }, b: { name: "SideBy" } } } as ComparisonData;

it("refreshes the active result after a shared request outlives a remount", async () => {
  let finish!: (value: Response) => void;
  apiFetch.mockReturnValue(new Promise<Response>((resolve) => { finish = resolve; }));
  const previous = vi.fn();
  const next = vi.fn();
  const first = renderHook(() => useEntityImageBackfill("pending", result, true, previous));
  first.unmount();
  renderHook(() => useEntityImageBackfill("pending", result, true, next));

  expect(apiFetch).toHaveBeenCalledTimes(1);
  finish(Response.json({ status: "resolved" }));
  await waitFor(() => expect(next).toHaveBeenCalledOnce());
  expect(previous).not.toHaveBeenCalled();
});

it("allows a later visit to retry a transient failure", async () => {
  apiFetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
  apiFetch.mockResolvedValueOnce(Response.json({ status: "resolved" }));
  const onResolved = vi.fn();
  const first = renderHook(() => useEntityImageBackfill("retry", result, true, onResolved));
  await new Promise((resolve) => setTimeout(resolve, 0));
  first.unmount();
  renderHook(() => useEntityImageBackfill("retry", result, true, onResolved));
  await waitFor(() => expect(onResolved).toHaveBeenCalledOnce());
  expect(apiFetch).toHaveBeenCalledTimes(2);
});
