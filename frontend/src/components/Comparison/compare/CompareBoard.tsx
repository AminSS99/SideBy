/** Head-to-head view of a finished comparison: who leads, where, and on what evidence. */
import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { useGSAP } from "@gsap/react";
import { toast } from "sonner";
import { AlertTriangle, ChevronDown, Copy, Download, ExternalLink, Star } from "@/components/icons";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { EntityMark } from "@/components/composer/EntityMark";
import { useI18n } from "@/i18n";
import {
  arrangeRows, BOOSTED_WEIGHT, buildRows, NORMAL_WEIGHT, overallLeader, rowLeader, strengths, tippingPoints,
  toCsv, weightedTotals, type BoardFact, type BoardRow, type Side, type SortMode, type Weights,
} from "@/lib/compare/score";
import { copyText } from "@/lib/clipboard";
import { DURATION, EASE, ensureScrollTrigger, runGsapMotion } from "@/lib/motion";
import { safeHref } from "@/lib/safe-url";
import { cn } from "@/lib/utils";
import { panelClass } from "../constants";
import type { ComparisonData } from "../types";

const SIDE = {
  a: { text: "text-orange-300", bar: "bg-gradient-to-l from-orange-400 to-amber-600", soft: "border-orange-400/25 bg-orange-400/[0.07]" },
  b: { text: "text-sky-300", bar: "bg-gradient-to-r from-sky-400 to-sky-700", soft: "border-sky-400/25 bg-sky-400/[0.07]" },
} as const;

const toolButton =
  "inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/10 px-3.5 text-xs font-semibold text-white/70 transition-colors hover:border-orange-300/40 hover:text-orange-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400";

export function CompareBoard({ result, comparisonId, weights = {}, onWeightsChange }: {
  result: ComparisonData;
  comparisonId: string;
  weights?: Weights;
  onWeightsChange?: (weights: Weights) => void;
}) {
  const { t } = useI18n();
  const names = { a: result.entities.a.name, b: result.entities.b.name };
  const rows = useMemo(() => buildRows(result), [result]);
  const [sort, setSort] = useState<SortMode>("research");
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  // On phones the cited facts of one option at a time are easier to read.
  const [focus, setFocus] = useState<Side>("a");

  const totals = weightedTotals(rows, weights);
  const leader = totals ? overallLeader(totals) : null;
  const visible = arrangeRows(rows, { sort, onlyDifferences, weights });
  const flips = tippingPoints(rows, weights).slice(0, 2);
  const wins = (side: Side) => rows.filter((row) => rowLeader(row) === side).length;
  const evens = rows.filter((row) => rowLeader(row) === "even").length;
  const scored = wins("a") + wins("b") + evens;

  // Priorities are remembered for this comparison on this device.
  const storageKey = `sideby.priorities.${comparisonId}`;
  useEffect(() => {
    if (!onWeightsChange || Object.keys(weights).length > 0) return;
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? "null") as Weights | null;
      if (saved && typeof saved === "object") onWeightsChange(saved);
    } catch {
      // Unreadable storage: start from equal weights.
    }
    // Runs once per comparison; later edits are saved by `toggleBoost`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const listRef = useRef<HTMLUListElement>(null);
  const boardRef = useRef<HTMLElement>(null);
  const flipState = useRef<ReturnType<typeof Flip.getState> | null>(null);

  /** Capture positions so rows glide to their new order. */
  const rearrange = (change: () => void) => {
    if (listRef.current && window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches) {
      gsap.registerPlugin(Flip);
      flipState.current = Flip.getState(listRef.current.querySelectorAll("[data-flip-id]"));
    }
    change();
  };

  useGSAP(() => {
    if (!flipState.current) return;
    Flip.from(flipState.current, {
      duration: DURATION.medium,
      ease: EASE.settle,
      onEnter: (elements) => gsap.fromTo(elements, { opacity: 0 }, { opacity: 1, duration: DURATION.short }),
    });
    flipState.current = null;
  }, { scope: boardRef, dependencies: [sort, onlyDifferences, weights] });

  // Bars grow from the centre the first time each row scrolls into view.
  useGSAP(
    () =>
      runGsapMotion(() => {
        if (!ensureScrollTrigger()) return;
        gsap.utils.toArray<HTMLElement>(".cb-row").forEach((row) => {
          gsap.from(row.querySelectorAll(".cb-bar"), {
            scaleX: 0,
            duration: DURATION.long,
            ease: EASE.settle,
            scrollTrigger: { trigger: row, start: "top 92%", once: true },
          });
        });
      }),
    // Keyed on the row names so a re-render never restarts a half-drawn bar.
    { scope: boardRef, dependencies: [rows.map((row) => row.name).join("|")], revertOnUpdate: true },
  );

  const toggleBoost = (name: string) => {
    if (!onWeightsChange) return;
    const next = { ...weights, [name]: (weights[name] ?? NORMAL_WEIGHT) >= BOOSTED_WEIGHT ? NORMAL_WEIGHT : BOOSTED_WEIGHT };
    rearrange(() => onWeightsChange(next));
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The choice lasts for this visit only.
    }
  };

  const share = async () => {
    const lines = [
      totals ? `${names.a} ${Math.round(totals.a)} : ${Math.round(totals.b)} ${names.b}` : `${names.a} / ${names.b}`,
      ...rows.filter((row) => row.scores).map((row) => `• ${row.name}: ${Math.round(row.scores!.a)} : ${Math.round(row.scores!.b)}`),
    ];
    const data = { title: `${names.a} / ${names.b}`, text: lines.join("\n"), url: window.location.href };
    if (typeof navigator.share === "function") {
      // Rejects when the person closes the sheet; that is not an error.
      await navigator.share(data).catch(() => undefined);
    } else if (await copyText(`${data.text}\n${data.url}`)) {
      toast.success(t("exp.board.copied"));
    } else {
      toast.error(t("exp.board.copyFail"));
    }
  };

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob(["\ufeff", toCsv(rows, names)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${result.slug || "comparison"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (rows.length === 0) return null;

  return (
    <section ref={boardRef} aria-labelledby="compare-board-title" className={cn(panelClass, "rounded-[24px] p-4 sm:p-6")}>
      <h2 id="compare-board-title" className="text-[10px] font-bold uppercase tracking-[0.2em] text-orange-300">
        {t("exp.board.title")}
      </h2>

      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
        {(["a", "b"] as const).map((side) => (
          <div key={side} className={cn("flex min-w-0 flex-col gap-2", side === "b" && "order-3 items-end text-right")}>
            <div className={cn("flex min-w-0 max-w-full items-center gap-2", side === "b" && "flex-row-reverse")}>
              <EntityMark name={names[side]} other={names[side === "a" ? "b" : "a"]} className="h-9 w-9 text-sm" />
              <p className="min-w-0 break-words font-serif text-lg leading-tight text-white sm:text-2xl">{names[side]}</p>
            </div>
            {totals && (
              <p className={cn("font-serif text-5xl leading-none tabular-nums sm:text-6xl", SIDE[side].text, leader !== "even" && leader !== side && "opacity-55")}>
                <AnimatedNumber value={totals[side]} />
              </p>
            )}
          </div>
        ))}
        <span aria-hidden="true" className="order-2 text-xs font-bold uppercase tracking-widest text-white/60">vs</span>
      </div>

      <p className="mt-3 text-center text-sm text-white/75" aria-live="polite">
        {!totals
          ? t("exp.board.unscored")
          : leader === "even"
            ? t("exp.board.even", { count: totals.counted })
            : t("exp.board.leads", { name: names[leader!], points: Math.round(Math.abs(totals.a - totals.b)), count: totals.counted })}
      </p>

      {scored > 0 && (
        <div className="mt-4">
          <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-white/[0.05]" aria-hidden="true">
            {[["a", wins("a"), "bg-orange-400"], ["even", evens, "bg-white/25"], ["b", wins("b"), "bg-sky-400"]].map(([key, count, tone]) => (
              <span key={key as string} className={cn("h-full transition-[flex-grow] duration-700 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none", tone as string)} style={{ flexGrow: count as number, flexBasis: 0 }} />
            ))}
          </div>
          <p className="mt-1.5 flex justify-between text-[11px] text-white/55">
            <span>{t("exp.board.wins", { count: wins("a") })}</span>
            <span>{t("exp.board.evens", { count: evens })}</span>
            <span>{t("exp.board.wins", { count: wins("b") })}</span>
          </p>
        </div>
      )}

      {(wins("a") > 0 || wins("b") > 0) && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {(["a", "b"] as const).map((side) => {
            const best = strengths(rows, side);
            return best.length === 0 ? null : (
              <div key={side} className={cn("rounded-2xl border p-3", SIDE[side].soft)}>
                <p className={cn("text-[10px] font-bold uppercase tracking-[0.16em]", SIDE[side].text)}>{t("exp.board.strongest", { name: names[side] })}</p>
                <ul className="mt-1.5 space-y-1">
                  {best.map((item) => (
                    <li key={item.name} className="flex items-baseline justify-between gap-3 text-xs text-white/80">
                      <span className="min-w-0 truncate">{item.name}</span>
                      <span className="shrink-0 tabular-nums text-white/60">+{item.lead}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {flips.length > 0 && (
        <ul className="mt-3 space-y-1">
          {flips.map((flip) => (
            <li key={flip.name} className="text-xs leading-5 text-amber-100/70">
              {t("exp.board.tipping", { dimension: flip.name, name: names[flip.leader] })}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-4">
        <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-white/10 px-3.5 text-xs font-semibold text-white/70 has-[:checked]:border-orange-400/50 has-[:checked]:text-orange-200">
          <input type="checkbox" checked={onlyDifferences} onChange={(event) => rearrange(() => setOnlyDifferences(event.target.checked))} className="h-3.5 w-3.5 accent-orange-400" />
          {t("exp.board.onlyDifferences")}
        </label>
        <label className="flex min-h-10 items-center gap-2 text-xs text-white/55">
          {t("exp.board.sort")}
          <select value={sort} onChange={(event) => rearrange(() => setSort(event.target.value as SortMode))} className="min-h-10 rounded-full border border-white/10 bg-[#141210] px-3 text-xs font-semibold text-white">
            <option value="research">{t("exp.board.sortResearch")}</option>
            <option value="gap">{t("exp.board.sortGap")}</option>
            <option value="priority">{t("exp.board.sortPriority")}</option>
          </select>
        </label>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={() => void share()} className={toolButton}><Copy className="h-3.5 w-3.5" />{t("exp.board.share")}</button>
          <button type="button" onClick={exportCsv} className={toolButton}><Download className="h-3.5 w-3.5" />CSV</button>
        </div>
      </div>

      {/* Stays visible while scrolling the rows, so the columns keep their names. */}
      <div className="sticky top-[calc(128px+env(safe-area-inset-top,0px))] z-10 -mx-1 mt-3 grid grid-cols-2 gap-4 rounded-xl bg-[#12100e]/95 px-3 py-2 text-xs font-semibold backdrop-blur lg:top-[72px]">
        <span className={cn("truncate text-right", SIDE.a.text)}>{names.a}</span>
        <span className={cn("truncate", SIDE.b.text)}>{names.b}</span>
      </div>

      {visible.length === 0 && <p className="px-2 py-6 text-center text-sm text-white/55">{t("exp.board.noDifferences")}</p>}

      <ul ref={listRef} className="mt-1 divide-y divide-white/[0.06]">
        {visible.map((row) => (
          <Row
            key={row.name}
            row={row}
            names={names}
            expanded={open === row.name}
            boosted={(weights[row.name] ?? NORMAL_WEIGHT) >= BOOSTED_WEIGHT}
            onToggle={() => setOpen(open === row.name ? null : row.name)}
            onBoost={onWeightsChange ? () => toggleBoost(row.name) : undefined}
            focus={focus}
            onFocus={setFocus}
          />
        ))}
      </ul>
    </section>
  );
}

function Row({ row, names, expanded, boosted, onToggle, onBoost, focus, onFocus }: {
  row: BoardRow;
  names: Record<Side, string>;
  expanded: boolean;
  boosted: boolean;
  onToggle: () => void;
  onBoost?: () => void;
  focus: Side;
  onFocus: (side: Side) => void;
}) {
  const { t } = useI18n();
  const leader = rowLeader(row);
  const panelId = `cb-${row.name.replace(/\W+/g, "-")}`;

  return (
    <li data-flip-id={row.name} className="cb-row py-1">
      <div className="flex items-start gap-1">
        <button type="button" onClick={onToggle} aria-expanded={expanded} aria-controls={panelId} className="min-h-14 min-w-0 flex-1 rounded-xl px-2 py-2 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400">
          <span className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-white/85">
              <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-white/60 transition-transform duration-300", expanded && "rotate-180")} />
              <span className="truncate">{row.name}</span>
              {row.changed && <span className="shrink-0 rounded-full bg-fuchsia-400/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-fuchsia-200">{t("exp.board.changed")}</span>}
            </span>
            <span className="shrink-0 text-[10px] tabular-nums text-white/60">
              {t("exp.board.factCount", { a: row.facts.a.length, b: row.facts.b.length })}
            </span>
          </span>

          {row.scores ? (
            <span className="mt-2 grid grid-cols-[2rem_1fr_1fr_2rem] items-center gap-1.5">
              <span className={cn("text-right text-xs font-semibold tabular-nums", leader === "a" ? SIDE.a.text : "text-white/60")}>{Math.round(row.scores.a)}</span>
              {(["a", "b"] as const).map((side) => (
                <span key={side} className={cn("flex h-2 overflow-hidden bg-white/[0.05]", side === "a" ? "justify-end rounded-l-full" : "rounded-r-full")}>
                  <span
                    className={cn("cb-bar h-full transition-[width,opacity] duration-500", SIDE[side].bar, side === "a" ? "origin-right rounded-l-full" : "origin-left rounded-r-full", leader !== side && leader !== "even" && "opacity-35")}
                    style={{ width: `${Math.max(0, Math.min(100, row.scores![side]))}%` }}
                  />
                </span>
              ))}
              <span className={cn("text-xs font-semibold tabular-nums", leader === "b" ? SIDE.b.text : "text-white/60")}>{Math.round(row.scores.b)}</span>
            </span>
          ) : (
            <span className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-200/70">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              {row.missing.length === 2
                ? t("exp.board.noEvidence")
                : row.missing.length === 1
                  ? t("exp.board.noEvidenceFor", { name: names[row.missing[0]] })
                  : t("exp.board.notScored")}
            </span>
          )}
        </button>
        {onBoost && row.scores && (
          <button type="button" onClick={onBoost} aria-pressed={boosted} aria-label={t("exp.board.matters", { dimension: row.name })} title={t("exp.board.matters", { dimension: row.name })} className={cn("mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl transition-[color,transform] active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400", boosted ? "text-amber-300" : "text-white/45 hover:text-white/60")}>
            <Star weight={boosted ? "fill" : "regular"} className={cn("h-4 w-4 transition-transform duration-300", boosted && "scale-125")} />
          </button>
        )}
      </div>

      <div id={panelId} className={cn("grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none", expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          {expanded && (
            <div className="px-2 pb-3 pt-1">
              <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-white/[0.04] p-1 sm:hidden" role="group" aria-label={t("exp.board.showFactsFor")}>
                {(["a", "b"] as const).map((side) => (
                  <button key={side} type="button" aria-pressed={focus === side} onClick={() => onFocus(side)} className={cn("min-h-10 truncate rounded-md px-2 text-xs font-semibold", focus === side ? cn("bg-white/10", SIDE[side].text) : "text-white/60")}>
                    {names[side]}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["a", "b"] as const).map((side) => (
                  <div key={side} className={cn("min-w-0 space-y-2", focus !== side && "hidden sm:block")}>
                    {row.facts[side].length === 0 ? (
                      <p className="rounded-xl border border-dashed border-white/10 p-3 text-xs text-white/60">{t("exp.board.noFact", { name: names[side] })}</p>
                    ) : (
                      row.facts[side].map((fact, index) => <FactLine key={`${fact.label}-${index}`} fact={fact} side={side} />)
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function FactLine({ fact, side }: { fact: BoardFact; side: Side }) {
  const { t } = useI18n();
  const href = fact.sourceUrl && fact.sourceUrl !== "#" ? safeHref(fact.sourceUrl) : undefined;

  const copy = async () => {
    const ok = await copyText(`${fact.label}: ${fact.value}${href ? `\n${fact.sourceTitle}: ${href}` : ""}`);
    if (ok) toast.success(t("exp.board.copied"));
    else toast.error(t("exp.board.copyFail"));
  };

  return (
    <article className={cn("rounded-xl border p-3 animate-in fade-in slide-in-from-bottom-1 duration-300 motion-reduce:animate-none", SIDE[side].soft)}>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[10px] font-bold uppercase tracking-[0.14em] text-white/60">{fact.label}</p>
        <button type="button" onClick={() => void copy()} aria-label={t("exp.board.copyFact")} className="-mr-1.5 -mt-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400">
          <Copy className="h-3 w-3" />
        </button>
      </div>
      <p className="break-words text-sm leading-5 text-white/90">{fact.value}</p>
      {fact.changed && fact.previousValue && <p className="mt-1 text-xs text-white/60 line-through">{fact.previousValue}</p>}
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/60">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 max-w-full items-center gap-1 underline decoration-white/20 underline-offset-2 hover:text-white">
            <span className="truncate">{fact.sourceTitle}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        ) : (
          <span>{t("exp.board.noLink")}</span>
        )}
        <span>{t("exp.board.confidence", { percent: Math.round(fact.confidence * 100) })}</span>
      </p>
    </article>
  );
}
