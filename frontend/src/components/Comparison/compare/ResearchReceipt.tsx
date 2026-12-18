/** What the research actually read: counts taken while it ran, and the source map. */
import { useState } from "react";
import { ExternalLink } from "@/components/icons";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { useI18n, type MessageKey } from "@/i18n";
import type { ResearchStats } from "@/lib/research";
import { safeHref } from "@/lib/safe-url";
import { cn } from "@/lib/utils";
import { panelClass } from "../constants";
import type { ComparisonSource } from "../types";

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

function groupByDomain(sources: readonly ComparisonSource[]): Array<{ domain: string; sources: ComparisonSource[] }> {
  const groups = new Map<string, ComparisonSource[]>();
  for (const source of sources) {
    const domain = hostOf(source.url);
    if (!domain) continue;
    if (!groups.has(domain)) groups.set(domain, []);
    groups.get(domain)!.push(source);
  }
  return [...groups].map(([domain, list]) => ({ domain, sources: list })).sort((a, b) => b.sources.length - a.sources.length);
}

const METRICS: Array<{ key: keyof ResearchStats; label: MessageKey }> = [
  { key: "pagesDiscovered", label: "exp.stats.discovered" },
  { key: "sourcesKept", label: "exp.stats.sources" },
  { key: "pagesRead", label: "exp.stats.read" },
  { key: "domains", label: "exp.stats.domains" },
  { key: "factsCited", label: "exp.stats.facts" },
  { key: "corroboratedPoints", label: "exp.stats.corroborated" },
];

export function ResearchReceipt({ stats, sources }: { stats?: ResearchStats; sources: readonly ComparisonSource[] }) {
  const { t } = useI18n();
  const domains = groupByDomain(sources);
  const [selected, setSelected] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const active = domains.find((group) => group.domain === selected) ?? null;
  const shown = showAll ? domains : domains.slice(0, 6);
  const most = domains[0]?.sources.length ?? 1;
  if (!stats && domains.length === 0) return null;

  return (
    <section aria-labelledby="research-receipt-title" className={cn(panelClass, "rounded-[24px] p-4 sm:p-6")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="research-receipt-title" className="text-[10px] font-bold uppercase tracking-[0.2em] text-orange-300">{t("exp.stats.title")}</h2>
        {stats && (
          <p className="text-[11px] text-white/60">
            {t("exp.stats.duration", { seconds: Math.max(1, Math.round(stats.durationMs / 1000)) })}
            {stats.depth === "deep" && ` · ${t("exp.depth.deep")}`}
          </p>
        )}
      </div>

      {stats && (
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {METRICS.map(({ key, label }) => (
            <div key={key} className="flex flex-col-reverse rounded-2xl border border-white/[0.07] bg-black/25 p-3">
              <dt className="mt-1 text-[10px] leading-3 text-white/50">{t(label)}</dt>
              <dd className="font-serif text-2xl leading-none text-white tabular-nums">
                <AnimatedNumber value={Number(stats[key])} />
              </dd>
            </div>
          ))}
        </dl>
      )}

      {domains.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">{t("exp.stats.where")}</p>
          <ul className="space-y-1">
            {shown.map((group) => (
              <li key={group.domain}>
                <button type="button" aria-expanded={selected === group.domain} onClick={() => setSelected(selected === group.domain ? null : group.domain)} className="relative flex min-h-10 w-full items-center justify-between gap-3 overflow-hidden rounded-lg px-2.5 text-left text-xs text-white/80 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400">
                  <span aria-hidden="true" className={cn("absolute inset-y-1 left-0 rounded-md transition-[width,background-color] duration-500", selected === group.domain ? "bg-orange-400/20" : "bg-white/[0.05]")} style={{ width: `${(group.sources.length / most) * 100}%` }} />
                  <span className="relative min-w-0 truncate">{group.domain}</span>
                  <span className="relative shrink-0 tabular-nums text-white/60">{group.sources.length}</span>
                </button>
                {active?.domain === group.domain && (
                  <ul className="space-y-1.5 py-1.5 pl-2.5 animate-in fade-in slide-in-from-top-1 motion-reduce:animate-none">
                    {active.sources.map((source) => (
                      <li key={source.url} className="rounded-lg border border-white/[0.07] bg-black/30 p-2.5">
                        <a href={safeHref(source.url)} target="_blank" rel="noopener noreferrer" className="flex items-start gap-1.5 text-xs font-medium text-white/85 hover:text-orange-200">
                          <span className="min-w-0 break-words">{source.title || source.url}</span>
                          <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
                        </a>
                        {source.summary && <p className="mt-1 line-clamp-3 text-[11px] leading-4 text-white/60">{source.summary}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          {domains.length > 6 && (
            <button type="button" onClick={() => setShowAll((value) => !value)} className="mt-2 min-h-9 text-xs font-semibold text-orange-300 underline-offset-4 hover:underline">
              {showAll ? t("exp.stats.fewer") : t("exp.stats.all", { count: domains.length })}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
