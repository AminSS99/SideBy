import { useEffect, useRef } from "react";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import type { ComparisonData } from "@/components/Comparison/types";

type BackfillStatus = "resolved" | "skipped" | "busy";
const inFlight = new Map<string, Promise<BackfillStatus | undefined>>();

function requestBackfill(comparisonId: string) {
  const existing = inFlight.get(comparisonId);
  if (existing) return existing;
  const pending = apiFetch(buildApiUrl(`/api/comparisons/${comparisonId}/images`), { method: "POST" })
    .then(async (response) => {
      if (!response.ok) return undefined;
      const body = (await response.json()) as { status?: BackfillStatus };
      return body.status;
    })
    .catch(() => undefined)
    .finally(() => inFlight.delete(comparisonId));
  inFlight.set(comparisonId, pending);
  return pending;
}

/**
 * Comparisons finished before entity images existed get them lazily, once, when opened.
 * Share the in-flight POST across remounts. The server enforces caps and marks checked records.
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
      (!result.entities.a.images?.length || !result.entities.b.images?.length),
  );

  useEffect(() => {
    if (!needed || !comparisonId) return;
    let mounted = true;
    void requestBackfill(comparisonId).then((status) => {
      if (mounted && status === "resolved") onResolvedRef.current();
    });
    return () => { mounted = false; };
  }, [needed, comparisonId]);
}
