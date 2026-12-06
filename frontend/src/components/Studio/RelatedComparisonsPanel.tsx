import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Network } from "@/components/icons";
import { useT } from "@/i18n";
import { apiJson, studioKeys, type RelatedItem } from "@/lib/studioApi";
import { deriveContextualSuggestions, type ContextualSuggestion, type SuggestionInput } from "@/lib/contextualSuggestions";
import { ContextualSuggestions } from "./ContextualSuggestions";
import { StudioPanel } from "./primitives";

/** Other comparisons sharing an option with this one: the user's own first, then published research. */
export function RelatedComparisonsPanel({ comparisonId, result }: { comparisonId: string; result?: SuggestionInput }) {
  const t = useT();
  const related = useQuery({
    queryKey: studioKeys.related(comparisonId),
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => apiJson<{ mine: RelatedItem[]; public: RelatedItem[]; suggestions: ContextualSuggestion[] }>(`/api/comparisons/${comparisonId}/related`, { signal }),
  });
  const mine = related.data?.mine ?? [];
  const published = related.data?.public ?? [];
  // Show prompts immediately from the viewed snapshot. Saved-match lookup must
  // not delay suggestions or replace a historical report's evidence with today's.
  const suggestions = useMemo(() => result ? deriveContextualSuggestions(result) : related.data?.suggestions ?? [], [result, related.data?.suggestions]);
  if (mine.length === 0 && published.length === 0 && suggestions.length === 0) return null;
  const title = (item: RelatedItem) => (item.entityA && item.entityB ? `${item.entityA} vs ${item.entityB}` : item.query);
  return (
    <StudioPanel kicker={t("st.related.kicker")} title={t("st.related.title")} icon={Network}>
      <div className="space-y-6">
        <ContextualSuggestions suggestions={suggestions} />
        {mine.length > 0 && (
          <RelatedList label={t("st.related.mine")} items={mine.map((item) => ({ key: item.id ?? item.slug, href: `/app/comparisons/${item.id}`, title: title(item), samePair: item.samePair }))} />
        )}
        {published.length > 0 && (
          <RelatedList label={t("st.related.public")} items={published.map((item) => ({ key: item.slug, href: `/compare/${item.slug}`, title: title(item), samePair: item.samePair }))} />
        )}
      </div>
    </StudioPanel>
  );
}

function RelatedList({ label, items }: { label: string; items: Array<{ key: string; href: string; title: string; samePair: boolean }> }) {
  const t = useT();
  return (
    <div>
      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-white/60">{label}</p>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.key}>
            <Link to={item.href} className="group flex min-h-10 items-center justify-between gap-2 rounded-lg px-2 text-xs text-white/75 hover:bg-white/[0.04] hover:text-yellow-200">
              <span className="truncate">{item.title}</span>
              <span className="flex shrink-0 items-center gap-1.5">
                {item.samePair && <span className="rounded-full bg-yellow-300/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-yellow-200">{t("st.related.samePair")}</span>}
                <ArrowUpRight className="h-3.5 w-3.5 opacity-50 group-hover:opacity-100" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
