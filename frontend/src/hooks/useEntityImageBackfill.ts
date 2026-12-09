import { useEffect, useRef } from "react";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import type { ComparisonData } from "@/components/Comparison/types";

const attempted = new Set<string>();

/**
 * Comparisons finished before entity images existed get them lazily, once, when opened.
 * The server enforces the global daily caps and marks the record as checked, so this never loops.
 */
export function useEntityImageBackfill(
  comparisonId: string | undefined,
  result: ComparisonData | null | undefined,
  enabled: boolean,
  onResolved: () => void,
) {
  const onResolvedRef = useRef(onResolved);
  onResolvedRef.current = onResolved;
  const needed = Boolean(
    enabled &&
      comparisonId &&
      result &&
      result.provenance !== "illustrative" &&
      !result.imagesCheckedAt &&
      !result.entities.a.images?.length &&
      !result.entities.b.images?.length,
  );

  useEffect(() => {
    if (!needed || !comparisonId || attempted.has(comparisonId)) return;
    attempted.add(comparisonId);
    const controller = new AbortController();
    void apiFetch(buildApiUrl(`/api/comparisons/${comparisonId}/images`), { method: "POST", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { status?: string };
        if (body.status === "resolved") onResolvedRef.current();
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [needed, comparisonId]);
}
