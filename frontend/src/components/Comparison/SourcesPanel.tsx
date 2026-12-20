/* eslint-disable react-refresh/only-export-components */
import React, { useRef } from 'react';
import { BookOpen, ExternalLink, Shield, FileText, Newspaper, Globe } from "@/components/icons";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { panelClass } from "./constants";
import type { ComparisonSource } from "./types";
import { safeHref } from "@/lib/safe-url";
import { formatDate, useI18n, type MessageKey } from "@/i18n";
import { useOptionalBilling } from "@/contexts/BillingContext";
import { UpgradeGateOverlay } from "@/components/billing/UpgradeGateOverlay";
import { FLOW_MAX_VISIBLE_CITATIONS } from "@/lib/snapsolve-plans";

const reliabilityConfig: Record<string, { icon: React.ComponentType<{ className?: string }>; color: string; bg: string; label: string; labelKey: MessageKey }> = {
  official: { icon: Shield, color: "text-emerald-400", bg: "bg-emerald-500/10 border-emerald-500/20", label: "Official", labelKey: "src.official" },
  docs: { icon: FileText, color: "text-blue-400", bg: "bg-blue-500/10 border-blue-500/20", label: "Docs", labelKey: "src.docs" },
  pricing: { icon: FileText, color: "text-amber-400", bg: "bg-amber-500/10 border-amber-500/20", label: "Pricing", labelKey: "src.pricing" },
  statistics: { icon: Shield, color: "text-cyan-400", bg: "bg-cyan-500/10 border-cyan-500/20", label: "Stats", labelKey: "src.stats" },
  review: { icon: Newspaper, color: "text-purple-400", bg: "bg-purple-500/10 border-purple-500/20", label: "Review", labelKey: "src.review" },
  news: { icon: Newspaper, color: "text-orange-400", bg: "bg-orange-500/10 border-orange-500/20", label: "News", labelKey: "src.news" },
  encyclopedia: { icon: Globe, color: "text-teal-400", bg: "bg-teal-500/10 border-teal-500/20", label: "Wiki", labelKey: "src.wiki" },
  database: { icon: Shield, color: "text-indigo-400", bg: "bg-indigo-500/10 border-indigo-500/20", label: "Database", labelKey: "src.database" },
};

function getReliabilityInfo(reliability?: string) {
  const key = (reliability || "review").toLowerCase();
  return reliabilityConfig[key] || reliabilityConfig.review;
}

function getDomain(url?: string) {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export type ParsedSourceMeta = {
  domain: string | null;
  rel: (typeof reliabilityConfig)[string];
};

const parsedSourceCache = new WeakMap<ComparisonSource, ParsedSourceMeta>();

export function getParsedSourceMeta(source: ComparisonSource): ParsedSourceMeta {
  let cached = parsedSourceCache.get(source);
  if (!cached) {
    cached = {
      domain: getDomain(source.url),
      rel: getReliabilityInfo(source.reliability),
    };
    parsedSourceCache.set(source, cached);
  }
  return cached;
}

export const SourcesPanel = ({
  sources,
  isPublicSeoView = false,
}: {
  sources: ComparisonSource[];
  isPublicSeoView?: boolean;
}) => {
  const { t, lang } = useI18n();
  const billing = useOptionalBilling();
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    if (!containerRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    gsap.from(".sp-item", {
      y: 4,
      stagger: { amount: 0.1 },
      duration: 0.2,
      ease: "power2.out",
      clearProps: "transform,opacity",
    });
  }, { scope: containerRef });

  if (!sources || sources.length === 0) return null;

  const hasServerLocked = sources.some((source) => source.locked === true);
  const shouldGate =
    !isPublicSeoView &&
    (hasServerLocked || Boolean(billing?.hasLoaded && !billing.isPaid));
  const maxVisible = shouldGate
    ? (billing?.features.maxVisibleCitations ?? FLOW_MAX_VISIBLE_CITATIONS)
    : sources.length;
  const visibleSources = shouldGate
    ? sources.filter((source, index) => index < maxVisible && !source.locked)
    : sources;
  const lockedSources = shouldGate
    ? sources.filter((source, index) => index >= maxVisible || source.locked)
    : [];

  return (
    <div ref={containerRef} className={`${panelClass} p-5 sm:p-7`}>
      <div className="mb-5 flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-300/15 bg-emerald-400/[0.07] text-emerald-300"><BookOpen className="h-4 w-4" /></span>
        <div><p className="text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-300">{t("src.kicker")}</p><h3 className="mt-0.5 font-serif text-2xl tracking-tight text-[#fffaf1]">{t("src.title")}</h3></div>
        <span className="ml-auto text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
          {t("src.count", { count: sources.length })}
        </span>
      </div>

      <ul className="space-y-3">
        {visibleSources.map((source) => {
          const { domain, rel } = getParsedSourceMeta(source);
          const RelIcon = rel.icon;

          return (
            <li key={`${source.url}-${source.title}`} className="sp-item">
              <a
                href={safeHref(source.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex min-h-24 flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.025] p-4 transition-colors hover:border-orange-500/25 hover:bg-orange-500/[0.035]"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="text-sm font-serif text-[#fdfbf7] line-clamp-2 group-hover:text-orange-400 transition-colors leading-snug">
                    {source.title || "Reference Link"}
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#fdfbf7]/60 group-hover:text-orange-400 mt-0.5 transition-colors" />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-sm border text-[9px] font-bold uppercase tracking-widest ${rel.bg} ${rel.color}`}>
                    <RelIcon className="h-3 w-3" />
                    {t(rel.labelKey)}
                  </span>
                  {domain && (
                    <span className="text-[10px] text-[#fdfbf7]/60 uppercase tracking-widest truncate max-w-[150px]">
                      {domain}
                    </span>
                  )}
                  {source.confidence !== undefined && (
                    <span className="ml-auto text-[9px] text-[#fdfbf7]/60 uppercase tracking-widest">
                      {Math.round((source.confidence || 0) * 100)}% confidence
                    </span>
                  )}
                  {source.fetchedAt && Number.isFinite(new Date(source.fetchedAt).getTime()) && (
                    <span className="text-[9px] text-[#fdfbf7]/60 uppercase tracking-widest">
                      {t("exp.x.retrieved", { date: formatDate(source.fetchedAt, lang) })}
                    </span>
                  )}
                </div>

                {source.summary && (
                  <p className="text-[11px] text-[#fdfbf7]/60 line-clamp-2 leading-relaxed">
                    {source.summary}
                  </p>
                )}
              </a>
            </li>
          );
        })}
      </ul>

      {lockedSources.length > 0 && (
        <div className="group/peek relative mt-3 min-h-[220px] overflow-hidden rounded-2xl">
          <ul aria-hidden="true" className="pointer-events-none select-none space-y-3 blur-[6px] opacity-45 transition-[filter,opacity] duration-500 ease-out group-hover/peek:blur-[3px] group-hover/peek:opacity-60 motion-reduce:transition-none">
            {lockedSources.slice(0, 3).map((source, idx) => (
              <li
                key={`locked-${idx}-${source.title}`}
                className="flex min-h-20 flex-col gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4"
              >
                <span className="h-4 w-3/4 rounded bg-white/15" />
                <div className="flex items-center gap-2">
                  <span className="h-5 w-16 rounded bg-emerald-400/20" />
                  <span className="text-[10px] uppercase tracking-widest text-white/50">
                    {source.domain || "verified-source.com"}
                  </span>
                </div>
                <span className="h-3 w-full rounded bg-white/10" />
              </li>
            ))}
          </ul>
          <div className="absolute inset-0 flex items-center justify-center p-3 sm:p-4">
            <UpgradeGateOverlay
              compact
              feature="citations"
              lockedCount={lockedSources.length}
              title={`${lockedSources.length} more primary source${lockedSources.length === 1 ? "" : "s"} locked`}
              description="Flow shows the first 2 citations. Unlock every primary source URL & proof with Pulse."
              onUpgrade={(feature, recommendedPlan) =>
                billing?.openUpgradeDrawer({ feature, recommendedPlan })
              }
              className="w-full max-w-md shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default SourcesPanel;
