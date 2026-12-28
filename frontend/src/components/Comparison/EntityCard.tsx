import React, { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { colors } from "@/config/brand";
import { EntityMark } from "@/components/composer/EntityMark";
import { panelClass } from "./constants";
import { EntityGallery } from "./EntityGallery";
import type { ComparisonData, Entity } from "./types";
import { useT } from "@/i18n";

interface EntityCardProps {
  entity: Entity;
  side: "a" | "b";
  otherName?: string;
  /** Real, per-entity figures derived from the result (never decorative). */
  stats: { facts: number; confidence: number | null; wins: number };
}

export const EntityCard = ({ entity, side, otherName, stats }: EntityCardProps) => {
  const t = useT();
  const cardRef = useRef<HTMLDivElement>(null);
  const accentColor = side === "a" ? colors.entityA : colors.entityB;

  // 3D Tilt Effect on Mouse Move (fine pointers only, respecting reduced motion)
  useGSAP(() => {
    if (!cardRef.current) return;
    if (!window.matchMedia("(pointer: fine)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    
    const card = cardRef.current;
    const xTo = gsap.quickTo(card, "rotationY", { ease: "power3", duration: 0.5 });
    const yTo = gsap.quickTo(card, "rotationX", { ease: "power3", duration: 0.5 });
    const bgTo = gsap.quickTo(card, "background", { ease: "power3", duration: 0.5 }) as unknown as (val: string) => void;

    let cachedRect: DOMRect | null = null;
    const invalidateRect = () => {
      cachedRect = null;
    };
    const handleMouseEnter = () => {
      cachedRect = card.getBoundingClientRect();
      window.addEventListener("scroll", invalidateRect, { passive: true });
      window.addEventListener("resize", invalidateRect, { passive: true });
    };
    const handleMouseMove = (e: MouseEvent) => {
      const rect = cachedRect ?? (cachedRect = card.getBoundingClientRect());
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      
      const xPct = x / rect.width - 0.5;
      const yPct = y / rect.height - 0.5;

      xTo(xPct * 10); // Tilt multiplier
      yTo(-yPct * 10);
      
      // Dynamic gradient that follows mouse
      bgTo(`radial-gradient(circle at ${x}px ${y}px, ${accentColor}15 0%, #0c0b0a 60%)`);
    };

    const handleMouseLeave = () => {
      cachedRect = null;
      window.removeEventListener("scroll", invalidateRect);
      window.removeEventListener("resize", invalidateRect);
      xTo(0);
      yTo(0);
      bgTo("#0c0b0a");
      gsap.to(card, { rotationY: 0, rotationX: 0, duration: 0.8, ease: "elastic.out(1, 0.3)" });
    };

    card.addEventListener("mouseenter", handleMouseEnter);
    card.addEventListener("mousemove", handleMouseMove);
    card.addEventListener("mouseleave", handleMouseLeave);

    return () => {
      window.removeEventListener("scroll", invalidateRect);
      window.removeEventListener("resize", invalidateRect);
      card.removeEventListener("mouseenter", handleMouseEnter);
      card.removeEventListener("mousemove", handleMouseMove);
      card.removeEventListener("mouseleave", handleMouseLeave);
    };
  }, { scope: cardRef });

  return (
    <div
      ref={cardRef}
      className={`${panelClass} overflow-hidden border-t-2 p-6 sm:p-8 transition-shadow hover:shadow-[0_20px_40px_rgba(0,0,0,0.5)]`}
      style={{ borderTopColor: accentColor }}
    >
      <EntityGallery entity={entity} accentColor={accentColor} className="mb-5" />
      <div className="mb-6 flex items-center gap-4 sm:gap-5 transform-translate-z-20">
        <EntityMark name={entity.name} other={otherName} className="h-12 w-12 rounded-sm font-serif text-xl shadow-lg sm:h-14 sm:w-14 sm:text-2xl" />
        <div className="min-w-0">
          <p className="font-serif text-xl sm:text-2xl text-[#fdfbf7] truncate">{entity.name}</p>
          <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 mt-1 truncate">
            {entity.subtitle}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-px overflow-hidden border border-[#2a2a2a] bg-[#2a2a2a] transform-translate-z-10">
        {([
          [t("res.entity.facts"), String(stats.facts)],
          [t("res.entity.confidence"), stats.confidence === null ? "—" : `${stats.confidence}%`],
          [t("res.entity.wins"), String(stats.wins)],
        ] as const).map(([label, value]) => (
          <div key={label} className="bg-[#0c0b0a] p-3 sm:p-4 text-center transition-colors hover:bg-[#111]">
            <p className="mb-1 text-[8px] sm:text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
              {label}
            </p>
            <p className="text-sm sm:text-base font-semibold tabular-nums text-[#fdfbf7]">
              {value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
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

/** Classic and adaptive results share the same verified images and logo fallback. */
export function ComparisonEntityCards({ result, className = "" }: { result: ComparisonData; className?: string }) {
  return (
    <div className={`grid grid-cols-1 gap-3 break-inside-avoid sm:gap-5 md:grid-cols-2 ${className}`}>
      {(["a", "b"] as const).map((side) => (
        <div key={side} className="ch-card perspective-1000">
          <EntityCard entity={result.entities[side]} side={side} otherName={result.entities[side === "a" ? "b" : "a"].name} stats={entityStats(result, side)} />
        </div>
      ))}
    </div>
  );
}
