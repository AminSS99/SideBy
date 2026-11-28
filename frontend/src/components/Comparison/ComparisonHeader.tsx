import React, { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Download, Info, RefreshCw, ShieldCheck } from "@/components/icons";
import { ParticleButton } from "@/components/kokonutui/particle-button";
import { ShareButton } from "@/components/ShareModal";
import { ExportModal } from "./ExportModal";
import { EntityCard } from "./EntityCard";
import type { ComparisonData } from "./types";
import { formatDate, useI18n, type Lang, type TFunction } from "@/i18n";

interface ComparisonHeaderProps {
  result: ComparisonData;
  onRefresh: () => void;
  comparisonId?: string | null;
  isPublic?: boolean;
  publishReasons?: string[];
  publishClassification?: string | null;
}

const SplitTextChars = ({ text, className }: { text: string; className?: string }) => {
  return (
    <span className={className} aria-label={text}>
      {text.split("").map((char, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="char inline-block"
          style={{ whiteSpace: char === " " ? "pre" : "normal" }}
        >
          {char}
        </span>
      ))}
    </span>
  );
};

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

const entityStats = (result: ComparisonData, side: "a" | "b") => {
  let facts = 0;
  let sum = 0;
  let wins = 0;
  for (const category of result.categories) {
    if (category.winner === side) wins++;
    for (const fact of category.facts) {
      if (fact.entity !== side) continue;
      facts++;
      sum += fact.confidence;
    }
  }
  return { facts, confidence: facts > 0 ? Math.round((sum / facts) * 100) : null, wins };
};

export const ComparisonHeader = ({
  result,
  onRefresh,
  comparisonId,
  isPublic = false,
  publishReasons,
  publishClassification,
}: ComparisonHeaderProps) => {
  const { t, lang } = useI18n();
  const container = useRef<HTMLDivElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const shareSlug = result.slug || fallbackSlug(result.entities.a.name, result.entities.b.name);

  useGSAP(() => {
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const tl = gsap.timeline({ defaults: { clearProps: "transform,opacity" } });

      tl.from(".ch-top-item", {
        y: -14,
        opacity: 0,
        stagger: 0.08,
        duration: 0.65,
        ease: "power3.out",
      });

    tl.from(".ch-entity-a .char", {
      y: 100,
      opacity: 0,
      rotationX: -90,
      stagger: 0.02,
      duration: 0.85,
      ease: "power4.out",
    }, "-=0.6");
    
    tl.from(".ch-vs", {
      scale: 0,
      opacity: 0,
      rotation: -20,
      duration: 0.7,
      ease: "elastic.out(1.2, 0.5)",
    }, "-=0.8");

    tl.from(".ch-entity-b .char", {
      y: -100,
      opacity: 0,
      rotationX: 90,
      stagger: 0.02,
      duration: 0.85,
      ease: "power4.out",
    }, "-=0.9");

    tl.from(".ch-verdict-line", {
      scaleY: 0,
      transformOrigin: "top",
      duration: 0.7,
      ease: "expo.inOut",
    }, "-=0.5");

    tl.from(".ch-verdict-content", {
      opacity: 0,
      x: -30,
      duration: 0.7,
      ease: "power3.out",
    }, "-=0.5");

    tl.from(".ch-card", {
      y: 60,
      opacity: 0,
      scale: 0.95,
      stagger: 0.2,
      duration: 0.8,
      ease: "expo.out",
      }, "-=0.8");
    });

    return () => mm.revert();
  }, { scope: container });

  return (
    <div ref={container} className="relative break-inside-avoid">
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:mb-10 sm:flex-row sm:flex-wrap sm:items-center sm:pb-6">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <span className="ch-top-item flex items-center gap-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/50">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            {result.provenance === "illustrative" ? t("res.illustrative") : formatUpdatedAt(result.updatedAt, lang, t)}
          </span>
          <span className="ch-top-item text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/50">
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
            className="ch-top-item flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-4 text-[10px] font-bold uppercase tracking-wider text-white/70 transition-colors hover:border-orange-300/20 hover:text-orange-300"
            title={t("res.exportTitle")}
          >
            <Download className="h-3 w-3" />
            <span className="hidden sm:inline">{t("res.export")}</span>
          </button>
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
        <h2 className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-serif text-[clamp(2.15rem,10vw,5rem)] leading-[1.04] tracking-[-0.04em] text-[#fffaf1] sm:leading-[0.95] sm:tracking-[-0.045em] sm:gap-x-5">
          <SplitTextChars 
            text={result.entities.a.name} 
            className="ch-entity-a break-words"
          />
          <span className="ch-vs inline-block font-serif text-2xl font-light italic text-orange-300/45 sm:text-4xl">
            vs
          </span>
          <SplitTextChars 
            text={result.entities.b.name} 
            className="ch-entity-b break-words"
          />
        </h2>
      </div>

      <div className="relative mb-10 overflow-hidden rounded-2xl border border-orange-300/15 bg-[radial-gradient(circle_at_10%_0%,rgba(249,115,22,.12),transparent_42%),rgba(255,255,255,.025)] p-5 break-inside-avoid sm:mb-14 sm:p-7">
        <div className="ch-verdict-line absolute bottom-0 left-0 top-0 w-1 bg-gradient-to-b from-orange-400 via-rose-500 to-fuchsia-500" />
        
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

      {result.taxonomy?.disclaimer && (
        <div className="mb-8 flex gap-3 rounded-xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-100/80 sm:mb-10">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <p>{result.taxonomy.disclaimer}</p>
        </div>
      )}

      <div className="mb-8 grid grid-cols-1 gap-3 break-inside-avoid sm:mb-10 sm:gap-5 md:grid-cols-2">
        <div className="ch-card perspective-1000"><EntityCard entity={result.entities.a} side="a" stats={entityStats(result, "a")} /></div>
        <div className="ch-card perspective-1000"><EntityCard entity={result.entities.b} side="b" stats={entityStats(result, "b")} /></div>
      </div>

      <ExportModal 
        isOpen={exportOpen} 
        onClose={() => setExportOpen(false)} 
        result={result} 
      />
    </div>
  );
};
