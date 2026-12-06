import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { analyzeComparison, recommend, type InsightResult } from "@/lib/insights";
import { DEFAULT_RESEARCH_PREFERENCES, type ResearchPreferences } from "@/lib/researchPreferences";
import { apiJson, studioKeys, type PriorityProfile } from "@/lib/studioApi";
import { useAuth } from "@/contexts/AuthContext";

export function usePriorityProfiles() {
  const { user } = useAuth();
  return useQuery({
    queryKey: studioKeys.profiles,
    enabled: Boolean(user),
    staleTime: 60_000,
    queryFn: ({ signal }) => apiJson<{ profiles: PriorityProfile[] }>("/api/priority-profiles", { signal }).then((data) => data.profiles),
  });
}

export function useResearchPreferences(): { preferences: ResearchPreferences; isLoading: boolean } {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: studioKeys.preferences,
    enabled: Boolean(user),
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => apiJson<{ preferences: ResearchPreferences }>("/api/preferences", { signal }).then((data) => data.preferences),
  });
  return { preferences: query.data ?? DEFAULT_RESEARCH_PREFERENCES, isLoading: query.isLoading };
}

/**
 * Client-side analysis: the insights engine is pure, so the comparison page
 * computes it locally (no request, no AI cost) and recomputes instantly when
 * the user switches priority profiles.
 */
export function useComparisonInsights(
  result: InsightResult | null | undefined,
  profile: Pick<PriorityProfile, "weights" | "mustHaves" | "budget"> | null,
) {
  return useMemo(() => {
    if (!result || !result.entities?.a || !result.entities?.b) return null;
    const insights = analyzeComparison(result, { weights: profile?.weights ?? {} });
    const recommendation = recommend({
      result,
      ranking: insights.ranking,
      pricing: insights.pricing,
      budget: profile?.budget ?? null,
      mustHaves: profile?.mustHaves ?? [],
    });
    return { insights, recommendation };
  }, [result, profile]);
}
