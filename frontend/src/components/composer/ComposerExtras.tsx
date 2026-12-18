/** The optional parts of the comparison composer. */
import { useState } from "react";
import { Check } from "@/components/icons";
import { useI18n, type MessageKey } from "@/i18n";
import { foldName } from "@/lib/entities/catalog";
import { RESEARCH_DEPTH, type ResearchDepth } from "@/lib/research";
import { cn } from "@/lib/utils";
import { EntityMark } from "./EntityMark";

export interface PreviousComparison {
  id: string;
  entityA: string | null;
  entityB: string | null;
  status: "running" | "completed" | "failed";
  updatedAt: string;
}

export const pairKey = (a: string, b: string) => [foldName(a), foldName(b)].sort().join("|");

/** The newest earlier comparison of the same two options, in either order. */
export function findPrevious(items: PreviousComparison[], a: string, b: string): PreviousComparison | null {
  if (!a.trim() || !b.trim()) return null;
  const key = pairKey(a, b);
  return items.find((item) => item.status !== "failed" && item.entityA && item.entityB && pairKey(item.entityA, item.entityB) === key) ?? null;
}

export function recentPairs(items: PreviousComparison[], limit = 4): Array<[string, string]> {
  const seen = new Set<string>();
  const pairs: Array<[string, string]> = [];
  for (const item of items) {
    if (!item.entityA || !item.entityB) continue;
    const key = pairKey(item.entityA, item.entityB);
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push([item.entityA, item.entityB]);
    if (pairs.length === limit) break;
  }
  return pairs;
}

const chip = "min-h-10 shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-[color,background-color,border-color,transform] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400";
const chipIdle = "border-white/[0.08] bg-black/30 text-white/75 hover:border-orange-500/30 hover:text-orange-300";
const chipRow = "-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar sm:flex-wrap";

const PRIORITIES: Record<string, string[]> = {
  software: ["price", "ease", "performance", "ecosystem", "support", "privacy"],
  developer_tool: ["price", "performance", "scaling", "ease", "ecosystem", "reliability"],
  ai_tool: ["quality", "price", "performance", "privacy", "ease"],
  product: ["price", "quality", "battery", "camera", "portability", "performance"],
  place: ["cost", "jobs", "safety", "transport", "quality"],
  education: ["admission", "cost", "teaching", "career"],
  default: ["price", "quality", "ease", "reliability", "support"],
};

/** English values travel to the research engine; only labels are translated. */
const VALUES: Record<string, string> = {
  price: "price", quality: "quality", performance: "performance", ease: "ease of use", support: "support",
  privacy: "privacy", ecosystem: "ecosystem", battery: "battery life", camera: "camera", portability: "portability",
  cost: "cost of living", jobs: "job opportunities", safety: "safety", transport: "public transport",
  teaching: "teaching quality", admission: "admission requirements", career: "career outcomes",
  scaling: "scaling", reliability: "reliability",
};

const parts = (value: string) => value.split(",").map((part) => part.trim()).filter(Boolean);

export function PriorityChips({ category, value, onChange }: { category?: string | null; value: string; onChange: (value: string) => void }) {
  const { t } = useI18n();
  const selected = parts(value);
  const toggle = (entry: string) =>
    onChange((selected.includes(entry) ? selected.filter((part) => part !== entry) : [...selected, entry]).join(", "));

  return (
    <fieldset>
      <legend className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-white/60">{t("exp.priority.title")}</legend>
      <div className={chipRow}>
        {(PRIORITIES[category ?? ""] ?? PRIORITIES.default).map((key) => {
          const on = selected.includes(VALUES[key]);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(VALUES[key])}
              className={cn(chip, "inline-flex items-center gap-1", on ? "border-orange-400/60 bg-orange-400/15 text-orange-200" : chipIdle)}
            >
              {on && <Check className="h-3 w-3 animate-in zoom-in-50 duration-200" />}
              {t(`exp.priority.${key}` as MessageKey)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function DepthSelector({ value, onChange }: { value: ResearchDepth; onChange: (depth: ResearchDepth) => void }) {
  const { t } = useI18n();
  const describe = (depth: ResearchDepth) => {
    const profile = RESEARCH_DEPTH[depth];
    return t(depth === "deep" ? "exp.depth.deepNote" : "exp.depth.standardNote", {
      angles: profile.queriesPerEntity, pages: profile.pagesRead, credits: profile.credits,
    });
  };

  return (
    <fieldset>
      <legend className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-white/60">{t("exp.depth")}</legend>
      <div className="relative grid grid-cols-2 rounded-xl border border-white/[0.09] bg-black/40 p-1">
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg border border-orange-400/30 bg-orange-400/10 transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none",
            value === "deep" && "translate-x-full",
          )}
        />
        {(["standard", "deep"] as const).map((depth) => (
          <label key={depth} className="relative flex min-h-11 cursor-pointer items-center justify-center rounded-lg text-xs font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-orange-400">
            <input type="radio" name="research-depth" value={depth} checked={value === depth} onChange={() => onChange(depth)} className="sr-only" />
            <span className={value === depth ? "text-orange-200" : "text-white/60"}>
              {t(depth === "deep" ? "exp.depth.deep" : "exp.depth.standard")}
            </span>
          </label>
        ))}
      </div>
      <p className="mt-1.5 px-1 text-[11px] leading-4 text-white/60">{describe(value)}</p>
    </fieldset>
  );
}

type IdeaGroup = "tech" | "devices" | "places" | "study" | "life";

/** Queries stay in English so they parse the same way for everyone; names are proper nouns. */
const IDEAS: Record<IdeaGroup, string[]> = {
  tech: ["Neon vs Supabase for a side project", "React vs Vue for SaaS products", "Gemini vs DeepSeek for coding", "notion.so vs coda.io"],
  devices: ["iPhone 16 vs Google Pixel 9 for photography", "MacBook Air vs MacBook Pro for students", "PlayStation 5 vs Nintendo Switch 2"],
  places: ["Berlin vs Munich for a student", "Portugal vs Spain for remote work", "Vienna vs Zurich for living"],
  study: ["TU Berlin vs Saarland University for computer science", "ETH Zurich vs EPFL for a master's degree"],
  life: ["Real Madrid vs FC Barcelona", "Oatmeal vs eggs for breakfast", "Golden Retriever vs Labrador for families", "Dune vs Foundation"],
};

/**
 * Starting points under the composer. Recent pairs share this block, so history
 * arriving after the first paint swaps the chips without moving the page.
 */
export function ExampleIdeas({
  recent,
  onPick,
  onPickPair,
}: {
  recent: PreviousComparison[];
  onPick: (query: string) => void;
  onPickPair: (a: string, b: string) => void;
}) {
  const { t } = useI18n();
  const [chosen, setChosen] = useState<IdeaGroup | "recent" | null>(null);
  const pairs = recentPairs(recent);
  const groups: Array<IdeaGroup | "recent"> = [...(pairs.length ? ["recent" as const] : []), ...(Object.keys(IDEAS) as IdeaGroup[])];
  const group = chosen && groups.includes(chosen) ? chosen : groups[0];
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-white/60">{t("exp.ideas")}</p>
        <div className="flex max-w-full gap-1 overflow-x-auto no-scrollbar">
          {groups.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={group === key}
              onClick={() => setChosen(key)}
              className={cn(
                "min-h-9 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400",
                group === key ? "bg-white/[0.09] text-white" : "text-white/60 hover:text-white/80",
              )}
            >
              {t(key === "recent" ? "exp.recent" : (`exp.ideas.${key}` as MessageKey))}
            </button>
          ))}
        </div>
      </div>
      <div key={group} className={cn(chipRow, "animate-in fade-in slide-in-from-bottom-1 duration-300")}>
        {group === "recent"
          ? pairs.map(([a, b]) => (
              <button key={`${a}|${b}`} type="button" onClick={() => onPickPair(a, b)} className={cn(chip, chipIdle, "inline-flex items-center gap-1.5 pl-1.5")}>
                <span className="flex -space-x-1.5">
                  <EntityMark name={a} other={b} className="h-6 w-6 rounded-full" />
                  <EntityMark name={b} other={a} className="h-6 w-6 rounded-full" />
                </span>
                <span className="max-w-[12rem] truncate">{a} · {b}</span>
              </button>
            ))
          : IDEAS[group].map((query) => (
              <button key={query} type="button" onClick={() => onPick(query)} className={cn(chip, chipIdle)}>
                {query}
              </button>
            ))}
      </div>
    </div>
  );
}
