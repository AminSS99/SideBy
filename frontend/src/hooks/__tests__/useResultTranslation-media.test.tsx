// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ComparisonData } from "@/components/Comparison/types";
import { useResultTranslation } from "../useResultTranslation";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch, ApiError: class extends Error {} }));
vi.mock("@/i18n", () => ({ useI18n: () => ({ lang: "az" }) }));
vi.mock("@/config/env", () => ({ buildApiUrl: (url: string) => url }));

afterEach(() => localStorage.clear());

it("merges fresh backfilled media into a cached translation without another AI request", async () => {
  const original = {
    updatedAt: "2026-12-09",
    verdict: { summary: "Summary" },
    entities: { a: { name: "A" }, b: { name: "B" } },
  } as ComparisonData;
  apiFetch.mockResolvedValue({ ok: true, json: async () => ({ result: { ...original, verdict: { summary: "Tərcümə" } } }) });
  const { result, rerender } = renderHook(({ data }) => useResultTranslation("comparison", data), { initialProps: { data: original } });
  act(() => result.current.enable());
  await waitFor(() => expect(result.current.status).toBe("done"));
  const media = [{
    url: "https://example.com/image.jpg", role: "product" as const, alt: "A", source: "Commons",
    sourceUrl: "https://example.com/source", fetchedAt: "2026-12-09",
  }];
  rerender({ data: { ...original, imagesCheckedAt: "2026-12-09", entities: { ...original.entities, a: { ...original.entities.a, images: media } } } });
  expect(result.current.displayed?.entities.a.images).toEqual(media);
  expect(result.current.displayed?.verdict.summary).toBe("Tərcümə");
  expect(apiFetch).toHaveBeenCalledTimes(1);
});
