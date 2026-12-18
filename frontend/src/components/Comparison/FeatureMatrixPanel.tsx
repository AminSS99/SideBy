import React, { useRef, useMemo, useState } from 'react';
import { Table2, Trophy, Search } from "@/components/icons";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import type { ComparisonData } from './types';
import { panelClass } from './constants';
import { cn } from '@/lib/utils';
import { getCategoryEvidenceStatus, isMissingEvidenceStatement } from '@/lib/evidenceUtils';
import { ScoreDetailDrawer } from "./ScoreDetailDrawer";
import type { ComparisonFact } from './types';
import { useT } from '@/i18n';

gsap.registerPlugin(ScrollTrigger);

type ProcessedCategory = {
  category: string;
  winner: "a" | "b" | "tie" | null;
  isSufficient: boolean;
  allRows: Array<{
    label: string;
    searchString: string;
    factA: ComparisonFact | undefined;
    factB: ComparisonFact | undefined;
  }>;
};

const processedCategoriesCache = new WeakMap<ComparisonData["categories"], ProcessedCategory[]>();

const getProcessedCategories = (categories: ComparisonData["categories"]): ProcessedCategory[] => {
  if (processedCategoriesCache.has(categories)) {
    return processedCategoriesCache.get(categories)!;
  }

  const processed = categories.map(cat => {
    const factsA = new Map<string, ComparisonFact>();
    const factsB = new Map<string, ComparisonFact>();
    const labels: string[] = [];
    const catNameLower = cat.name.toLowerCase();
    const evidenceStatus = getCategoryEvidenceStatus(cat.facts);

    cat.facts.forEach(f => {
      if (isMissingEvidenceStatement(f.value)) return;
      if (f.entity === 'a' && !factsA.has(f.label)) {
        if (!factsB.has(f.label)) {
          labels.push(f.label);
        }
        factsA.set(f.label, f);
      }
      if (f.entity === 'b' && !factsB.has(f.label)) {
        if (!factsA.has(f.label)) {
          labels.push(f.label);
        }
        factsB.set(f.label, f);
      }
    });

    const allRows = labels.map(label => {
      const lowerLabel = label.toLowerCase();
      return {
        label,
        searchString: `${catNameLower} ${lowerLabel}`,
        factA: factsA.get(label),
        factB: factsB.get(label),
      };
    });

    return {
      category: cat.name,
      winner: evidenceStatus.isSufficient ? cat.winner : "tie",
      isSufficient: evidenceStatus.isSufficient,
      allRows,
    };
  });

  processedCategoriesCache.set(categories, processed);
  return processed;
};

export const FeatureMatrixPanel = ({ result }: { result: ComparisonData }) => {
  const t = useT();
  const containerRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const processedCategories = getProcessedCategories(result.categories);

  const matrixData = useMemo(() => {
    const term = filter.trim().toLowerCase();

    if (!term) {
      return processedCategories.map(cat => ({
        category: cat.category,
        winner: cat.winner,
        isSufficient: cat.isSufficient,
        rows: cat.allRows,
      })).filter(cat => cat.rows.length > 0);
    }

    return processedCategories.reduce((acc, cat) => {
      const rows = [];
      for (const row of cat.allRows) {
        if (row.searchString.includes(term)) {
          rows.push(row);
        }
      }

      if (rows.length > 0) {
        acc.push({
          category: cat.category,
          winner: cat.winner,
          isSufficient: cat.isSufficient,
          rows
        });
      }

      return acc;
    }, [] as Array<{ category: string; winner: "a" | "b" | "tie" | null; isSufficient: boolean; rows: Array<{ label: string; factA: ComparisonFact | undefined; factB: ComparisonFact | undefined }> }>);
  }, [processedCategories, filter]);

  useGSAP(() => {
    if (!containerRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    
    gsap.from(".matrix-row", {
      scrollTrigger: {
        trigger: containerRef.current,
        start: "top 85%",
      },
      opacity: 0,
      y: 10,
      stagger: 0.05,
      duration: 0.5,
      ease: "power2.out",
      clearProps: "transform,opacity",
    });
  }, { scope: containerRef });

  if (!result.categories || result.categories.length === 0) return null;

  return (
    <div id="feature-matrix" ref={containerRef} className={cn(panelClass, "overflow-hidden mb-10 scroll-mt-28")}>
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] bg-white/[0.025] p-5 md:flex-row md:items-center md:p-7">
        <div className="flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-orange-300/15 bg-orange-400/[0.07] text-orange-300">
            <Table2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-serif text-2xl tracking-tight text-[#fffaf1]">{t("res.toc.matrix")}</h3>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 mt-1">{t("dm.feature.subtitle")}</p>
          </div>
        </div>
        
        <div className="relative w-full md:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#fdfbf7]/60" />
          <input
            type="text"
            aria-label={t("dm.feature.filterAria")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("dm.feature.filterPlaceholder")}
            className="h-11 w-full rounded-xl border border-white/10 bg-black/30 pl-9 pr-3 text-xs text-[#fdfbf7] outline-none transition-colors placeholder:text-white/60 focus:border-orange-400/40"
          />
        </div>
      </div>
      
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto relative">
        <div className="min-w-[640px]">
          {/* Sticky Header */}
          <div className="grid grid-cols-[minmax(140px,0.75fr)_minmax(0,1fr)_minmax(0,1fr)] bg-[#0c0b0a] border-b border-[#2a2a2a] sticky top-0 z-30">
            <div className="p-5 font-bold uppercase tracking-widest text-[10px] text-[#fdfbf7]/60 self-end bg-[#0c0b0a] border-r border-[#2a2a2a]">
              {t("dm.feature.criteria")}
            </div>
            <div className="min-w-0 p-5 border-l border-[#2a2a2a] bg-[#111]/50 backdrop-blur-md">
              <span className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/75">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: result.entities.a.hex }} aria-hidden="true" />
                {t("dm.feature.entityA")}
              </span>
              <span className="font-serif text-xl text-[#fdfbf7] break-words">{result.entities.a.name}</span>
            </div>
            <div className="min-w-0 p-5 border-l border-[#2a2a2a] bg-[#111]/50 backdrop-blur-md">
              <span className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/75">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: result.entities.b.hex }} aria-hidden="true" />
                {t("dm.feature.entityB")}
              </span>
              <span className="font-serif text-xl text-[#fdfbf7] break-words">{result.entities.b.name}</span>
            </div>
          </div>

          {/* Matrix Body */}
          {matrixData.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#fdfbf7]/60 font-serif italic">
              {t("dm.feature.noMatch", { filter })}
            </div>
          ) : (
            matrixData.map((cat) => (
              <React.Fragment key={cat.category}>
                <div className="bg-[#1a1a1a] border-b border-[#2a2a2a] p-4 pl-6 flex items-center justify-between sticky top-[97px] z-20 shadow-sm">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/80 sticky left-6 z-30">{cat.category}</span>
                  {!cat.isSufficient ? (
                    <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-amber-300 border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 rounded-sm">
                      {t("exp.x.evidence.insufficient")}
                    </span>
                  ) : cat.winner !== 'tie' ? (
                    <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-orange-400 border border-orange-500/20 bg-orange-500/10 px-2.5 py-1 rounded-sm">
                      <Trophy className="h-3 w-3" />
                      {t("res.cat.winner", { name: cat.winner === 'a' ? result.entities.a.name : result.entities.b.name })}
                    </span>
                  ) : null}
                </div>
                
                {cat.rows.map((row) => {
                  const isAWinner = cat.winner === 'a';
                  const isBWinner = cat.winner === 'b';

                  return (
                    <div
                      key={`${cat.category}-${row.label}`}
                      onClick={() => {
                        setSelectedCategory(cat.category);
                        setIsDrawerOpen(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedCategory(cat.category);
                          setIsDrawerOpen(true);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      className="matrix-row grid grid-cols-[minmax(140px,0.75fr)_minmax(0,1fr)_minmax(0,1fr)] border-b border-[#2a2a2a] hover:bg-[#151515] transition-colors group relative cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-orange-500"
                    >
                      <div className="min-w-0 break-words p-5 text-sm text-[#fdfbf7]/90 font-medium bg-[#0c0b0a] group-hover:bg-[#151515] border-r border-[#2a2a2a] transition-colors">
                        {row.label}
                      </div>
                      <div className={cn(
                        "min-w-0 break-words p-5 border-l border-[#2a2a2a] text-sm text-[#fdfbf7]/65 group-hover:text-[#fdfbf7]/90 transition-colors leading-relaxed relative",
                        isAWinner && "bg-white/[0.02]"
                      )}>
                        {row.factA?.value || <span className="text-[#fdfbf7]/60 italic">{t("dm.feature.notSpecified")}</span>}
                      </div>
                      <div className={cn(
                        "min-w-0 break-words p-5 border-l border-[#2a2a2a] text-sm text-[#fdfbf7]/65 group-hover:text-[#fdfbf7]/90 transition-colors leading-relaxed relative",
                        isBWinner && "bg-white/[0.02]"
                      )}>
                        {row.factB?.value || <span className="text-[#fdfbf7]/60 italic">{t("dm.feature.notSpecified")}</span>}
                      </div>
                    </div>
                  );
                })}
              </React.Fragment>
            ))
          )}
        </div>
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden">
        {matrixData.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#fdfbf7]/60 font-serif italic">
            {t("dm.feature.noMatch", { filter })}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.07]">
            {matrixData.map((cat) => (
              <section key={cat.category} className="p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/80">{cat.category}</span>
                  {!cat.isSufficient ? (
                    <span className="flex items-center gap-1 rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-amber-300">
                      {t("exp.x.evidence.insufficient")}
                    </span>
                  ) : cat.winner !== 'tie' ? (
                    <span className="flex items-center gap-1 rounded-full border border-orange-500/20 bg-orange-500/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-orange-300">
                      <Trophy className="h-2.5 w-2.5" />
                      {cat.winner === 'a' ? result.entities.a.name : result.entities.b.name}
                    </span>
                  ) : null}
                </div>
                <div className="space-y-3">
                  {cat.rows.map((row) => (
                    <div
                      key={`${cat.category}-${row.label}`}
                      onClick={() => {
                        setSelectedCategory(cat.category);
                        setIsDrawerOpen(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedCategory(cat.category);
                          setIsDrawerOpen(true);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      className="matrix-row cursor-pointer rounded-xl border border-white/[0.08] bg-black/20 p-4 transition-colors hover:border-orange-500/25 hover:bg-orange-500/[0.035] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-orange-500"
                    >
                      <p className="text-xs font-bold text-[#fdfbf7]/70 mb-2">{row.label}</p>
                      <div className="grid gap-2.5">
                        <div className="rounded-lg border border-white/[0.06] bg-white/[0.025] p-3">
                          <p className="mb-1 text-[9px] font-bold uppercase tracking-widest" style={{ color: result.entities.a.hex }}>{result.entities.a.name}</p>
                          <p className="text-xs leading-5 text-[#fdfbf7]/65">{row.factA?.value || <span className="text-[#fdfbf7]/60 italic">{t("dm.feature.notSpecified")}</span>}</p>
                        </div>
                        <div className="rounded-lg border border-white/[0.06] bg-white/[0.025] p-3">
                          <p className="mb-1 text-[9px] font-bold uppercase tracking-widest" style={{ color: result.entities.b.hex }}>{result.entities.b.name}</p>
                          <p className="text-xs leading-5 text-[#fdfbf7]/65">{row.factB?.value || <span className="text-[#fdfbf7]/60 italic">{t("dm.feature.notSpecified")}</span>}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <ScoreDetailDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        dimensionSubject={selectedCategory}
        result={result}
      />
    </div>
  );
};
