import { useRef } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ArrowUpRight } from "@/components/icons";
import { useT } from "@/i18n";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { suggestionComposerHref, type ContextualSuggestion } from "@/lib/contextualSuggestions";

/** Research prompts open the shared composer; source links sit outside the action so links never nest. */
export function ContextualSuggestions({ suggestions }: { suggestions: ContextualSuggestion[] }) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || suggestions.length === 0) return;
      return runGsapMotion(() => {
        const cards = gsap.utils.toArray<HTMLElement>(".suggest-card", root);
        if (cards.length) {
          gsap.from(cards, {
            y: 12,
            duration: DURATION.medium,
            stagger: 0.06,
            ease: EASE.settle,
            clearProps: "transform",
          });
        }
      });
    },
    { scope: rootRef, dependencies: [suggestions] },
  );

  if (suggestions.length === 0) return null;
  return (
    <div ref={rootRef}>
      <h3 className="text-sm font-semibold text-white">{t("st.suggest.title")}</h3>
      <p className="mt-1 text-xs leading-5 text-white/60">{t("st.suggest.description")}</p>
      <ul className="mt-4 grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 18rem), 1fr))" }}>
        {suggestions.map(suggestion => (
          <li key={suggestion.id} className="suggest-card min-w-0 rounded-xl border border-white/10 bg-white/[0.025] transition-colors hover:border-yellow-300/30">
            <Link
              to={suggestionComposerHref(suggestion)}
              aria-label={t("st.suggest.reviewLabel", { query: suggestion.query })}
              className="group block rounded-xl p-4 transition-colors hover:bg-white/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
            >
              <p className="text-xs font-medium text-yellow-200">{t(`st.suggest.focus.${suggestion.focus}`)}</p>
              <p className="mt-1.5 break-words text-sm font-semibold leading-6 text-white">{suggestion.entities.a} vs {suggestion.entities.b}</p>
              <p className="mt-2 text-xs leading-5 text-white/65">{t(`st.suggest.reason.${suggestion.relationType}`)}</p>
              <span className="mt-3 flex min-h-7 items-center gap-2 text-xs font-semibold text-yellow-200">
                {t("st.suggest.review")}<ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none" />
              </span>
            </Link>
            {suggestion.evidence.length > 0 && (
              <div className="border-t border-white/[0.07] px-4 pb-2 pt-1">
                {suggestion.evidence.map(evidence => (
                  <a key={`${evidence.entity}:${evidence.sourceUrl}`} href={evidence.sourceUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-1.5 break-words text-xs leading-5 text-white/65 underline decoration-white/25 underline-offset-4 hover:text-yellow-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300">
                    {t("st.suggest.source", { name: evidence.entity })}<ArrowUpRight aria-hidden="true" className="h-3 w-3 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
