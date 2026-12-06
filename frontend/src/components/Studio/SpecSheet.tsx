import { useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ArrowDown, ArrowUp, Search } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import type { SpecRow, SpecSummary } from "@/lib/insights";
import { AnimatedBar, BasisBadge, EmptyNote, EvidenceLink, inputClass } from "./primitives";

type Sort = "category" | "advantage";

export function SpecSheet({ rows, summary, names }: { rows: SpecRow[]; summary: SpecSummary; names: { a: string; b: string } }) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [measuredOnly, setMeasuredOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("category");

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || rows.length === 0) return;
      return runGsapMotion(() => {
        const tiles = gsap.utils.toArray<HTMLElement>(".spec-stat-tile", root);
        if (tiles.length) {
          gsap.from(tiles, { y: 10, duration: DURATION.short, stagger: 0.05, ease: EASE.out, clearProps: "transform" });
        }
      });
    },
    { scope: rootRef, dependencies: [rows.length] },
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (differencesOnly && !row.differs) return false;
      if (measuredOnly && !row.comparable) return false;
      if (!needle) return true;
      return [row.label, row.category, row.cells.a?.display, row.cells.b?.display].some((value) => value?.toLowerCase().includes(needle));
    });
    if (sort === "advantage") return [...filtered].sort((x, y) => (y.deltaPct ?? -1) - (x.deltaPct ?? -1));
    return filtered;
  }, [rows, query, differencesOnly, measuredOnly, sort]);

  if (rows.length === 0) return <EmptyNote>{t("st.specs.empty")}</EmptyNote>;

  return (
    <div ref={rootRef} className="space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        {(["a", "b"] as const).map((key) => (
          <div key={key} className="spec-stat-tile rounded-xl border border-white/[0.07] bg-white/[0.025] px-2 py-3">
            <p className="truncate text-[10px] font-bold uppercase tracking-wider text-white/60">{names[key]}</p>
            <p className="font-serif text-2xl tabular-nums text-[#fffaf1]">{summary.wins[key]}</p>
            <p className="text-[10px] text-white/60">{t("st.specs.measuredWins")}</p>
          </div>
        ))}
        <div className="spec-stat-tile rounded-xl border border-white/[0.07] bg-white/[0.025] px-2 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">{t("st.specs.comparable")}</p>
          <p className="font-serif text-2xl tabular-nums text-[#fffaf1]">
            {summary.comparable}
            <span className="text-sm text-white/60">/{summary.total}</span>
          </p>
          <p className="text-[10px] text-white/60">{t("st.specs.rows")}</p>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">{t("st.specs.filter")}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/60" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("st.specs.filter")} className={cn(inputClass, "pl-9")} />
        </label>
        <div className="flex flex-wrap gap-2">
          <Toggle pressed={differencesOnly} onChange={setDifferencesOnly}>{t("st.specs.differences")}</Toggle>
          <Toggle pressed={measuredOnly} onChange={setMeasuredOnly}>{t("st.specs.measured")}</Toggle>
          <Toggle pressed={sort === "advantage"} onChange={(on) => setSort(on ? "advantage" : "category")}>{t("st.specs.sortAdvantage")}</Toggle>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyNote>{t("st.specs.noMatch")}</EmptyNote>
      ) : (
        <div className="overflow-hidden rounded-xl border border-white/[0.07]">
          <table className="w-full table-fixed text-left text-xs">
            <caption className="sr-only">{t("st.specs.caption")}</caption>
            <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-white/60">
              <tr>
                <th scope="col" className="w-[34%] px-3 py-2.5 font-semibold">{t("st.specs.spec")}</th>
                <th scope="col" className="px-3 py-2.5 font-semibold"><span className="block truncate">{names.a}</span></th>
                <th scope="col" className="px-3 py-2.5 font-semibold"><span className="block truncate">{names.b}</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <SpecTableRow key={row.key} row={row} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] leading-5 text-white/60">{t("st.specs.footnote")}</p>
    </div>
  );
}

function SpecTableRow({ row }: { row: SpecRow }) {
  const t = useT();
  const max = Math.max(row.cells.a?.measure?.normalized ?? 0, row.cells.b?.measure?.normalized ?? 0);
  return (
    <tr className="border-t border-white/[0.06] align-top">
      <th scope="row" className="px-3 py-3 font-normal">
        <p className="break-words text-[13px] font-semibold text-white/90">{row.label}</p>
        <p className="mt-0.5 truncate text-[10px] text-white/60">{row.category}</p>
        {row.comparable && row.direction !== "neutral" && (
          <p className="mt-1 inline-flex items-center gap-1 text-[10px] text-white/60">
            {row.direction === "higher" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
            {row.direction === "higher" ? t("st.specs.higherBetter") : t("st.specs.lowerBetter")}
          </p>
        )}
      </th>
      {(["a", "b"] as const).map((key) => {
        const cell = row.cells[key];
        const wins = row.winner === key;
        return (
          <td key={key} className={cn("px-3 py-3", wins && "bg-yellow-300/[0.05]")}>
            {cell ? (
              <div className="space-y-1.5">
                <p className={cn("break-words text-[13px] tabular-nums", wins ? "font-semibold text-yellow-200" : "text-white/80")}>
                  {cell.display}
                  {cell.measure?.approximate && <span className="ml-1 text-[10px] text-white/60">≈</span>}
                </p>
                {row.comparable && cell.measure && max > 0 && <AnimatedBar value={cell.measure.normalized} max={max} tone={wins ? "yellow" : "stone"} />}
                {wins && row.deltaPct !== null && row.deltaPct > 0 && (
                  <p className="text-[10px] font-semibold text-yellow-300">+{row.deltaPct}%</p>
                )}
                <EvidenceLink evidence={cell.evidence} />
              </div>
            ) : (
              <BasisBadge basis="unavailable" />
            )}
          </td>
        );
      })}
    </tr>
  );
}

function Toggle({ pressed, onChange, children }: { pressed: boolean; onChange: (value: boolean) => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onChange(!pressed)}
      className={cn(
        "inline-flex min-h-10 items-center rounded-xl border px-3 text-[11px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400",
        pressed ? "border-yellow-300/50 bg-yellow-300/15 text-yellow-200" : "border-white/10 bg-white/[0.03] text-white/60 hover:text-white",
      )}
    >
      {children}
    </button>
  );
}
