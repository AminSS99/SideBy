import React, { useMemo } from 'react';
import { Trophy } from "@/components/icons";
import { FactCard } from './FactCard';
import type { Category, Entity, ComparisonFact } from './types';
import { useT } from "@/i18n";


interface CategorySectionProps {
  category: Category;
  entities: { a: Entity; b: Entity };
  index: number;
}

export const CategorySection = ({ category, entities, index }: CategorySectionProps) => {
  const t = useT();
  const { factsA, factsB } = useMemo(() => {
    const a: ComparisonFact[] = [];
    const b: ComparisonFact[] = [];
    if (category?.facts) {
      for (let i = 0; i < category.facts.length; i++) {
        const f = category.facts[i];
        if (f.entity === 'a') a.push(f);
        else if (f.entity === 'b') b.push(f);
      }
    }
    return { factsA: a, factsB: b };
  }, [category?.facts]);

  if (!category) return null;

  const winnerEntity = category.winner === 'a' ? entities.a 
                     : category.winner === 'b' ? entities.b 
                     : null;

  return (
    <div id={`category-${index}`} className="rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] p-8 sm:p-10 relative overflow-hidden break-inside-avoid scroll-mt-28">
      {/* Subtle background number watermark */}
      <div className="absolute -right-8 -top-12 z-0 font-serif text-[200px] font-black italic leading-none text-[#ffffff03] select-none pointer-events-none">
        {index + 1}
      </div>

      <div className="relative z-10 mb-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6 border-b border-[#2a2a2a] pb-8">
        <h3 className="cat-header-item font-serif text-3xl text-[#fdfbf7] flex items-center gap-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-sm bg-[#1a1a1a] border border-[#333] text-sm font-bold text-[#fdfbf7]/60 font-sans">
            0{index + 1}
          </span>
          {category.name}
        </h3>
        
        {category.winner !== 'tie' && winnerEntity && (
          <div className="cat-header-item flex items-center gap-2 rounded-sm border border-orange-500/30 bg-[#1a110a] px-5 py-2 text-sm font-bold uppercase tracking-widest text-orange-500">
            <Trophy className="h-4 w-4" />
            {t("res.cat.winner", { name: winnerEntity.name })}
          </div>
        )}
        
        {category.winner === 'tie' && (
          <div className="cat-header-item flex items-center gap-2 rounded-sm border border-[#444] bg-[#1a1a1a] px-5 py-2 text-sm font-bold uppercase tracking-widest text-[#fdfbf7]/60">
            {t("res.cat.tie")}
          </div>
        )}
      </div>

      {category.verdict && (
        <div className="cat-takeaway mb-10 rounded-sm bg-[#111] p-6 border-l-2 border-orange-500 relative z-10">
          <span className="text-[10px] font-bold uppercase tracking-widest text-orange-500 block mb-3">{t("res.cat.takeaway")}</span>
          <p className="text-lg text-[#fdfbf7]/90 italic font-serif leading-relaxed">"{category.verdict}"</p>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2 relative z-10">
        {(["a", "b"] as const).map((key) => {
          const entity = entities[key];
          const entityFacts = key === 'a' ? factsA : factsB;

          if (entityFacts.length === 0) return null;

          return (
            <div key={key} className="space-y-6">
              {entityFacts.map((fact, i) => (
                <FactCard key={`${entity.name}-${fact.label}-${i}`} fact={fact} entity={entity} index={i} />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default CategorySection;
