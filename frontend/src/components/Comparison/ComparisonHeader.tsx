import React, { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Download, Info, RefreshCw, ShieldCheck, Smartphone } from "@/components/icons";
import { ParticleButton } from "@/components/kokonutui/particle-button";
import { ShareButton } from "@/components/ShareModal";
import { MobileHandoffModal } from "@/components/mobile/MobileHandoffModal";
import { animateAccentReveal, DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { ComparisonEntityCards } from "./EntityCard";

const ExportModal = React.lazy(() => import("./ExportModal").then((m) => ({ default: m.ExportModal })));
import { EntityMark } from "@/components/composer/EntityMark";
import { OrizonteTrackerCta } from "./OrizonteTrackerCta";
import type { ComparisonData } from "./types";
import { formatDate, useI18n, type Lang, type TFunction } from "@/i18n";

interface ComparisonHeaderProps {
  result: ComparisonData;
  onRefresh: () => void;
  comparisonId?: string | null;
  isPublic?: boolean;
  publishReasons?: string[];
  publishClassification?: string | null;
  allowMobileHandoff?: boolean;
  handoffWeights?: Record<string, number>;
  /** Rendered between the executive verdict and the option cards. */
  children?: React.ReactNode;
}

const SplitTextChars = ({ text, className }: { text: string; className?: string }) => (
  <span className={className}>{text}</span>
);

const fallbackSlug = (a: string, b: string) =>
  `${a}-vs-${b}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "comparison";

const formatUpdatedAt = (value: string, lang: Lang, t: TFunction) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return t("res.updatedUnavailable");
  return t("res.updatedOn", { date: formatDate(date, lang) });
};

export const ComparisonHeader = ({
  result,
  onRefresh,
  comparisonId,
  isPublic = false,
  publishReasons,
  publishClassification,
  allowMobileHandoff = false,
  handoffWeights,
  children,
}: ComparisonHeaderProps) => {
  const { t, lang } = useI18n();
  const container = useRef<HTMLDivElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const shareSlug = result.slug || fallbackSlug(result.entities.a.name, result.entities.b.name);

  useGSAP(
    () =>
      runGsapMotion(() => {
        // Keep text readable immediately while adding physical GSAP weight to accent & badges.
        gsap.from(".ch-top-item, .ch-card", {
          y: 6,
          duration: 0.24,
          stagger: 0.03,
          ease: EASE.out,
          clearProps: "transform",
        });
        gsap.from(".ch-mark", {
          scale: 0.72,
          rotate: -6,
          duration: 0.42,
          stagger: 0.08,
          ease: EASE.pop,
          clearProps: "transform",
        });
        gsap.from(".ch-vs", {
          scale: 0.8,
          duration: DURATION.short,
          ease: EASE.pop,
          clearProps: "transform",
        });
        animateAccentReveal(".ch-verdict-line", 0.08);
      }),
    { scope: container, dependencies: [result.slug] },
  );

  return (
    <div ref={container} className="relative break-inside-avoid">
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:mb-10 sm:flex-row sm:flex-wrap sm:items-center sm:pb-6">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <span className="ch-top-item flex items-center gap-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            {result.provenance === "illustrative" ? t("res.illustrative") : formatUpdatedAt(result.updatedAt, lang, t)}
          </span>
          <span className="ch-top-item text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
            {t(result.provenance === "illustrative" ? "res.refSourcesCount" : "res.sourcesCount", { count: result.sources.length })}
          </span>
          {result.taxonomy && (
            <span className="ch-top-item inline-flex items-center gap-1.5 rounded-sm border border-orange-500/20 bg-orange-500/10 px-2.5 py-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-orange-300">
              <ShieldCheck className="h-3 w-3" />
              {result.taxonomy.label}
            </span>
          )}
          {(result.taxonomy?.comparisonMode === "scope" || result.taxonomy?.category === "website") && (
            <span
              title={t("res.scopeModeHint")}
              className="ch-top-item inline-flex items-center gap-1.5 rounded-sm border border-cyan-400/20 bg-cyan-400/10 px-2.5 py-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-cyan-200"
            >
              {t("res.scopeMode")}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 sm:gap-3 print-hidden">
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            aria-label={t("res.exportAria")}
            className="ch-top-item scroll-mt-36 flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-4 text-[10px] font-bold uppercase tracking-wider text-white/70 transition-colors hover:border-orange-300/20 hover:text-orange-300"
            title={t("res.exportTitle")}
          >
            <Download className="h-3 w-3" />
            <span className="hidden sm:inline">{t("res.export")}</span>
          </button>
          {allowMobileHandoff && comparisonId && (
            <button
              type="button"
              onClick={() => setHandoffOpen(true)}
              aria-label={t("handoff.button")}
              title={t("handoff.button")}
              className="ch-top-item flex min-h-11 items-center gap-2 rounded-xl border border-orange-300/20 bg-orange-500/[0.08] px-3.5 text-[10px] font-bold uppercase tracking-wider text-orange-200 transition-colors hover:border-orange-300/40 hover:bg-orange-500/15"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{t("handoff.buttonShort")}</span>
            </button>
          )}
          <div className="ch-top-item">
            <ShareButton
              entityA={result.entities.a.name}
              entityB={result.entities.b.name}
              slug={shareSlug}
              comparisonId={comparisonId}
              isPublic={isPublic}
              eligibilityReasons={publishReasons}
              eligibilityClassification={publishClassification}
              result={result}
              className="min-h-11 rounded-xl border border-white/10 bg-white/[0.035] text-white/70 hover:border-orange-300/20 hover:bg-white/[0.06]"
            />
          </div>
          <ParticleButton
            tone="ember"
            onClick={onRefresh}
            aria-label={t("res.refreshAria")}
            className="ch-top-item min-h-11 rounded-xl border border-white/10 bg-white/[0.035] px-4 text-[10px] font-bold uppercase tracking-wider text-white/75 hover:border-orange-300/35 hover:bg-orange-500/[0.08] hover:text-orange-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t("res.refresh")}</span>
          </ParticleButton>
        </div>
      </div>

      <div className="mb-7 overflow-hidden py-2 perspective-1000 sm:mb-10 sm:py-4">
        <h2 className="flex flex-wrap items-center gap-x-3 gap-y-2 font-serif text-[clamp(2.15rem,10vw,5rem)] leading-[1.04] tracking-[-0.04em] text-[#fffaf1] sm:leading-[0.95] sm:tracking-[-0.045em] sm:gap-x-5">
          <span className="ch-entity-a inline-flex min-w-0 items-center gap-2.5 sm:gap-4">
            <EntityMark
              name={result.entities.a.name}
              other={result.entities.b.name}
              className="ch-mark h-9 w-9 rounded-xl border border-orange-300/25 shadow-[0_10px_30px_-10px_rgba(245,158,11,0.45)] transition-transform duration-300 hover:scale-105 hover:-rotate-2 sm:h-12 sm:w-12 md:h-14 md:w-14"
            />
            <SplitTextChars text={result.entities.a.name} className="break-words" />
          </span>
          <span className="ch-vs inline-block font-serif text-2xl font-light italic text-orange-300/45 sm:text-4xl">
            vs
          </span>
          <span className="ch-entity-b inline-flex min-w-0 items-center gap-2.5 sm:gap-4">
            <EntityMark
              name={result.entities.b.name}
              other={result.entities.a.name}
              className="ch-mark h-9 w-9 rounded-xl border border-cyan-300/25 shadow-[0_10px_30px_-10px_rgba(6,182,212,0.45)] transition-transform duration-300 hover:scale-105 hover:rotate-2 sm:h-12 sm:w-12 md:h-14 md:w-14"
            />
            <SplitTextChars text={result.entities.b.name} className="break-words" />
          </span>
        </h2>
      </div>

      <div className="relative mb-10 overflow-hidden rounded-2xl border border-orange-300/15 bg-[radial-gradient(circle_at_10%_0%,rgba(250,204,21,.12),transparent_42%),rgba(255,255,255,.025)] p-5 break-inside-avoid sm:mb-14 sm:p-7">
        <div className="ch-verdict-line absolute bottom-0 left-0 top-0 w-1 bg-gradient-to-b from-orange-400 via-amber-500 to-fuchsia-500" />
        
        <div className="ch-verdict-content">
          <p className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-orange-300">
            <span className="h-px w-6 bg-orange-400/50"></span>
            {t("res.execVerdict")}
          </p>
          <p className="max-w-4xl font-serif text-lg leading-7 text-[#fffaf1]/85 sm:text-xl sm:leading-8 md:text-2xl">
            {result.verdict.summary}
          </p>
        </div>
      </div>

      {children && <div className="mb-8 sm:mb-10">{children}</div>}

      {result.taxonomy?.disclaimer && (
        <div className="mb-8 flex gap-3 rounded-xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-100/80 sm:mb-10">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <p>{result.taxonomy.disclaimer}</p>
        </div>
      )}

      <ComparisonEntityCards result={result} className="mb-8 sm:mb-10" />

      <OrizonteTrackerCta result={result} />

      {exportOpen && (
        <React.Suspense fallback={null}>
          <ExportModal
            isOpen={exportOpen}
            onClose={() => setExportOpen(false)}
            result={result}
          />
        </React.Suspense>
      )}

      {allowMobileHandoff && comparisonId && (
        <MobileHandoffModal
          open={handoffOpen}
          onClose={() => setHandoffOpen(false)}
          target="comparison"
          comparisonId={comparisonId}
          slug={result.slug}
          query={result.query}
          weights={handoffWeights}
          title={`${result.entities.a.name} vs ${result.entities.b.name}`}
        />
      )}
    </div>
  );
};
