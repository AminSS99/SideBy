import { isValidHttpUrl, NO_CITATION_LABEL } from "@/lib/evidenceUtils";
import React, { useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { Copy, Check } from "@/components/icons";
import type { ComparisonFact, Entity } from "./types";
import { copyText } from "@/lib/clipboard";
import { safeHref } from "@/lib/safe-url";
import { useT } from "@/i18n";

gsap.registerPlugin(ScrollTrigger);

interface FactCardProps {
  fact: ComparisonFact;
  entity: Entity;
  index: number;
  className?: string;
}

export const FactCard = ({ fact, entity, index, className = "" }: FactCardProps) => {
  const t = useT();
  const cardRef = useRef<HTMLDivElement>(null);
  const gaugeRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const hasValidCitation = isValidHttpUrl(fact.sourceUrl);
  const sourceDisplayLabel = hasValidCitation
    ? fact.source && fact.source !== "#"
      ? fact.source
      : fact.sourceTitle || fact.sourceUrl
    : NO_CITATION_LABEL;

  useGSAP(() => {
    if (!cardRef.current) return;
    const card = cardRef.current;
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      // Alternate slide direction based on entity side (a comes from left, b from right)
      const xOffset = fact.entity === "a" ? -30 : 30;

      gsap.from(card, {
        scrollTrigger: {
          trigger: card,
          start: "top 90%",
          once: true,
        },
        x: xOffset,
        y: 20,
        opacity: 0,
        duration: 0.7,
        ease: "power3.out",
        delay: Math.min(index * 0.08, 0.32),
        clearProps: "transform,opacity",
      });

      // Animate confidence gauge with GPU-composited scaleX instead of layout width
      if (gaugeRef.current) {
        gsap.from(gaugeRef.current, {
          scrollTrigger: {
            trigger: card,
            start: "top 85%",
            once: true,
          },
          scaleX: 0,
          transformOrigin: "left center",
          duration: 1.1,
          ease: "power3.out",
          delay: Math.min(index * 0.08, 0.32) + 0.2,
          clearProps: "transform",
        });
      }
    });

    return () => mm.revert();
  }, { scope: cardRef });

  const handleCopy = async () => {
    const ok = await copyText(`${fact.label} for ${entity.name}: ${fact.value}`);
    setCopied(ok);
    if (ok) setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      ref={cardRef}
      className={`group relative overflow-hidden rounded-sm border-t-2 p-6 transition-colors hover:bg-[#151515] bg-[#111] ${
        fact.changed
          ? "bg-[#1a1510] border-orange-500 shadow-[0_0_20px_rgba(202,138,4,0.05)]"
          : "border-[#2a2a2a]"
      } ${className}`}
      style={{ borderTopColor: fact.changed ? "#ca8a04" : entity.hex }}
    >
      {/* Sweeping Glassmorphic Shine Effect */}
      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.04] to-transparent -translate-x-[100%] group-hover:translate-x-[100%] transition-transform [transition-duration:1500ms] ease-out z-0 pointer-events-none" />

      {/* Copy Button */}
      <button
        type="button"
        onClick={handleCopy}
        title={t("res.fact.copy")}
        aria-label={t("res.fact.copyAria", { label: fact.label, entity: entity.name })}
        className="absolute top-4 right-4 p-1.5 rounded-sm bg-[#1a1a1a] border border-[#333] text-[#fdfbf7]/65 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 transition-opacity hover:text-[#fdfbf7] z-20"
      >
        {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
      </button>

      <div className="relative z-10 mb-5 flex items-start justify-between gap-3 border-b border-[#2a2a2a] pb-4 pr-8">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: entity.hex }}>
            {entity.name}
          </p>
          <p className="text-base font-serif text-[#fdfbf7] mt-1 break-words">{fact.label}</p>
        </div>
        
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <span className="text-[10px] font-bold tabular-nums text-[#fdfbf7]/60 uppercase tracking-widest">
            {t("res.fact.conf", { percent: Math.round(fact.confidence * 100) })}
          </span>
          <div className="h-0.5 w-16 bg-[#2a2a2a] relative overflow-hidden">
            <div
              ref={gaugeRef}
              className="absolute left-0 top-0 h-full"
              style={{ width: `${Math.round(fact.confidence * 100)}%`, backgroundColor: entity.hex }}
            />
          </div>

          {/* Copy Button */}
          <button
            type="button"
            onClick={() => void handleCopy()}
            title={t("exp.x.copyFact")}
            aria-label={t("exp.x.copyFactFor", { label: fact.label, name: entity.name })}
            className="p-1.5 rounded-sm bg-[#1a1a1a] border border-[#333] text-[#fdfbf7]/50 opacity-70 group-hover:opacity-100 transition-opacity hover:text-[#fdfbf7] shrink-0"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
          </button>
        </div>
      </div>

      <p className="relative z-10 mb-6 text-sm leading-relaxed text-[#fdfbf7]/80">{fact.value}</p>

      {fact.changed && fact.previousValue && (
        <div className="relative z-10 mb-6 border-l-2 border-[#444] pl-4 py-1">
          <p className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 mb-1.5">{t("res.fact.previously")}</p>
          <p className="text-xs text-[#fdfbf7]/60 line-through">{fact.previousValue}</p>
        </div>
      )}

      <div className="relative z-10 flex flex-wrap gap-2 pt-2">
        {safeHref(fact.sourceUrl) ? (
          <a
            href={safeHref(fact.sourceUrl)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 border border-[#333] bg-[#0c0b0a] px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 hover:text-orange-400 hover:border-orange-500/30 transition-colors"
            title={fact.sourceTitle || fact.source}
          >
            <SourcePin className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate max-w-[220px]">{sourceDisplayLabel}</span>
          </a>
        ) : (
          <span className="inline-flex items-center gap-1.5 border border-[#333] bg-[#0c0b0a] px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
            <SourcePin className="h-2.5 w-2.5" />
            {fact.source}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 border border-[#333] bg-[#0c0b0a] px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
          <FreshnessDot freshness={fact.freshness} />
          {fact.freshness === "Fresh" ? t("di.sources.mode.recent") : fact.freshness}
        </span>
        {fact.changed && (
          <span className="inline-flex items-center gap-1.5 border border-orange-500/30 bg-orange-500/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest text-orange-400">
            {t("res.fact.updated")}
          </span>
        )}
      </div>
    </div>
  );
};

const FreshnessDot = ({ freshness }: { freshness: string }) => {
  const color =
    freshness === "Fresh"
      ? "bg-emerald-500"
      : freshness === "Monitor"
        ? "bg-amber-500"
        : "bg-[#555]";
  return <span className={`h-1.5 w-1.5 rounded-full ${color}`} />;
};

const SourcePin = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);
