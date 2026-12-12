// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ComparisonData } from "@/components/Comparison/types";
import { useResultTranslation } from "../useResultTranslation";

const { apiFetch, language } = vi.hoisted(() => ({ apiFetch: vi.fn(), language: { current: "az" } }));
vi.mock("@/lib/api", () => ({ apiFetch, ApiError: class extends Error {} }));
vi.mock("@/i18n", () => ({ useI18n: () => ({ lang: language.current }) }));
vi.mock("@/config/env", () => ({ buildApiUrl: (url: string) => url }));

afterEach(() => {
  localStorage.clear();
  apiFetch.mockReset();
  language.current = "az";
});

it("merges fresh backfilled media into a cached translation without another AI request", async () => {
  const original = {
    updatedAt: "2026-12-09",
    verdict: { summary: "Summary" },
    entities: { a: { name: "A" }, b: { name: "B" } },
  } as ComparisonData;
  apiFetch.mockResolvedValue({ ok: true, json: async () => ({ result: { ...original, verdict: { summary: "Tərcümə" } } }) });
  const { result, rerender } = renderHook(({ data }) => useResultTranslation("comparison", data), { initialProps: { data: original } });
  await waitFor(() => expect(result.current.status).toBe("done"));
  const beforeBackfill = result.current.displayed;
  rerender({ data: original });
  expect(result.current.displayed).toBe(beforeBackfill);
  const media = [{
    url: "https://example.com/image.jpg", role: "product" as const, alt: "A", source: "Commons",
    sourceUrl: "https://example.com/source", fetchedAt: "2026-12-09",
  }];
  const updated = { ...original, imagesCheckedAt: "2026-12-09", entities: { ...original.entities, a: { ...original.entities.a, images: media } } };
  rerender({ data: updated });
  const afterBackfill = result.current.displayed;
  expect(afterBackfill).not.toBe(beforeBackfill);
  rerender({ data: updated });
  expect(result.current.displayed).toBe(afterBackfill);
  expect(result.current.displayed?.entities.a.images).toEqual(media);
  expect(result.current.displayed?.verdict.summary).toBe("Tərcümə");
  expect(apiFetch).toHaveBeenCalledTimes(1);
});

it("uses Russian by default and remembers a deliberate switch to the original", async () => {
  language.current = "ru";
  const original = {
    updatedAt: "2026-12-09", verdict: { summary: "Original verdict" },
    entities: { a: { name: "SnapSolve" }, b: { name: "SideBy" } },
  } as ComparisonData;
  apiFetch.mockResolvedValue({ ok: true, json: async () => ({
    translated: true, result: { ...original, verdict: { summary: "Итог сравнения" } },
  }) });
  const hook = renderHook(() => useResultTranslation("russian", original));
  await waitFor(() => expect(hook.result.current.displayed?.verdict.summary).toBe("Итог сравнения"));
  expect(apiFetch).toHaveBeenCalledWith("/api/comparisons/russian/translate", expect.objectContaining({ body: '{"language":"ru"}' }));
  act(() => hook.result.current.disable());
  expect(hook.result.current.displayed).toBe(original);
  hook.unmount();
  const next = renderHook(() => useResultTranslation("another", original));
  expect(next.result.current.wanted).toBe(false);
  expect(apiFetch).toHaveBeenCalledTimes(1);
});
