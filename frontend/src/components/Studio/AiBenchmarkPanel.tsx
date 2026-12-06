import { useId, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ChartNoAxesCombined, ExternalLink, Loader2 } from "@/components/icons";
import { useAuth } from "@/contexts/AuthContext";
import { formatUtcDate, useI18n, type MessageKey, type TFunction } from "@/i18n";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { apiJson } from "@/lib/studioApi";
import {
  getComparisonBenchmarks,
  readComparisonBenchmarkSnapshot,
  type BenchmarkComparisonInput,
  type BenchmarkObservation,
  type BenchmarkProviderId,
  type ComparableBenchmarkMetric,
  type ComparisonBenchmarks,
} from "@/lib/ai-benchmarks";
import { ghostButton, inputClass, StudioPanel } from "./primitives";

const PROVIDER_NAMES: Record<BenchmarkProviderId, string> = {
  "artificial-analysis": "Artificial Analysis", "design-arena": "Design Arena", vals: "Vals AI",
};

type BenchmarkResult = BenchmarkComparisonInput & { taxonomy?: { category?: string }; query?: string };

function isAiBenchmarkComparison(result: BenchmarkResult): boolean {
  if (result.taxonomy?.category === "ai_tool" || result.benchmarks) return true;
  return [result.entities?.a?.name, result.entities?.b?.name].some(name => name && /^(?:(?:openai|anthropic|google|meta)\s+)?(?:gpt[ -]?\d|chatgpt\b|claude(?:$|\s+(?:sonnet|opus|haiku|pro|\d))|gemini\s+\d|deepseek\b|llama[ -]?\d|grok[ -]?\d)/i.test(name));
}

const KNOWN_METRIC_KEYS = new Set<string>([
  "artificial_analysis_intelligence_index",
  "artificial_analysis_finance_and_accounting_index",
  "artificial_analysis_strategy_and_ops_index",
  "artificial_analysis_legal_index",
  "artificial_analysis_healthcare_and_medical_index",
  "artificial_analysis_engineering_index",
  "artificial_analysis_economics_index",
  "human-intelligence-index:score",
  "website:elo",
]);

const KNOWN_UNIT_KEYS = new Set<string>(["score", "Elo", "seconds", "ms"]);

function localizeMetricLabel(t: TFunction, metric: { key: string; label: string }): string {
  return KNOWN_METRIC_KEYS.has(metric.key) ? t(`bm.metric.${metric.key}` as MessageKey) : metric.label;
}

function localizeUnit(t: TFunction, unit: string): string {
  return KNOWN_UNIT_KEYS.has(unit) ? t(`bm.unit.${unit}` as MessageKey) : unit;
}

function localizeProviderReason(t: TFunction, reason: string | null): string | null {
  if (!reason) return null;
  if (reason.startsWith("Artificial Analysis credentials are not configured")) return t("bm.reason.aaKeyMissing");
  if (reason === "The official source contains no usable numeric observations.") return t("bm.reason.noObservations");
  if (reason === "The official source could not be retrieved or its structured data did not match the verified schema.") return t("bm.reason.retrievalError");
  const httpMatch = reason.match(/^The official source returned HTTP (\d+)\./);
  if (httpMatch) return t("bm.reason.httpError", { status: httpMatch[1] });
  return reason;
}

const metricId = (metric: ComparableBenchmarkMetric) => JSON.stringify([metric.provider, metric.metric.key, metric.unit, metric.a.version, metric.a.cohort, metric.a.observedAt]);

/** One shared metric at a time; its units and scope never become an invented aggregate. */
export function BenchmarkMetricChart({ metric }: { metric: ComparableBenchmarkMetric }) {
  const { t, locale } = useI18n();
  const rootRef = useRef<HTMLElement>(null);
  const format = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value);
  const values = [metric.a.value, metric.b.value];
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const pad = (max - min || 1) * 0.08;
  const domainMin = min < 0 ? min - pad : 0;
  const domainMax = max > 0 ? max + pad : min < 0 ? 0 : 1;
  const position = (value: number) => ((value - domainMin) / (domainMax - domainMin)) * 1000;
  const zero = position(0);
  const direction = t(metric.direction === "higher" ? "bm.higher" : "bm.lower");
  const winner = metric.a.value === metric.b.value ? null : ((metric.a.value > metric.b.value) === (metric.direction === "higher") ? metric.a : metric.b);
  const metricLabel = localizeMetricLabel(t, metric.metric);
  const unitLabel = localizeUnit(t, metric.unit);
  const key = metricId(metric);

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      return runGsapMotion(() => {
        const bars = gsap.utils.toArray<SVGRectElement>(".bm-bar-fill", root);
        const tl = gsap.timeline();
        bars.forEach((bar, index) => {
          const targetX = Number(bar.dataset.x ?? zero);
          const targetW = Number(bar.dataset.width ?? 0);
          tl.fromTo(
            bar,
            { attr: { x: zero, width: 0 } },
            { attr: { x: targetX, width: targetW }, duration: DURATION.medium, ease: EASE.settle },
            index * 0.08,
          );
        });
        const badge = root.querySelector(".bm-winner");
        if (badge) {
          tl.from(badge, { y: 6, duration: DURATION.short, ease: EASE.pop, clearProps: "transform" }, "-=0.25");
        }
      });
    },
    { scope: rootRef, dependencies: [key] },
  );

  return (
    <figure ref={rootRef} className="min-w-0 rounded-xl border border-white/10 bg-black/20 p-4 sm:p-5" aria-label={t("bm.chartLabel", { metric: metricLabel, a: metric.a.modelName, av: `${format(metric.a.value)} ${unitLabel}`, b: metric.b.modelName, bv: `${format(metric.b.value)} ${unitLabel}`, direction })}>
      <figcaption className="mb-6 flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-sm font-semibold text-white">{metricLabel}</p><p className="mt-1 text-xs text-white/65">{PROVIDER_NAMES[metric.provider]} · {unitLabel}</p></div>
        <span className="rounded-full bg-white/[0.06] px-2.5 py-1 text-xs text-white/75">{direction}</span>
      </figcaption>
      <div className="space-y-5">
        {([metric.a, metric.b] as const).map((row, index) => {
          const end = position(row.value);
          const barX = Math.min(zero, end);
          const barWidth = Math.abs(end - zero);
          return (
            <div key={index}>
              <div className="mb-2 flex min-w-0 items-baseline justify-between gap-3">
                <span className="min-w-0 break-words text-sm text-white/85">{row.modelName}</span>
                <span className="shrink-0 text-lg font-semibold tabular-nums text-white">{format(row.value)}</span>
              </div>
              <svg viewBox="0 0 1000 28" preserveAspectRatio="none" className="h-7 w-full overflow-visible" aria-hidden="true">
                <rect x="0" width="1000" height="28" rx="6" fill="rgba(255,255,255,.045)" />
                <rect
                  className="bm-bar-fill"
                  data-x={barX}
                  data-width={barWidth}
                  x={barX}
                  width={barWidth}
                  y="2"
                  height="24"
                  rx="5"
                  fill={index === 0 ? "#fde047" : "#7dd3fc"}
                />
                <line x1={zero} x2={zero} y1="-2" y2="30" stroke="rgba(255,255,255,.45)" />
              </svg>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[11px] tabular-nums text-white/65" aria-hidden="true"><span>{format(domainMin)}</span><span>{format(domainMax)} {unitLabel}</span></div>
      <p className="bm-winner mt-5 border-t border-white/10 pt-3 text-xs text-yellow-200">{winner ? t("bm.leads", { model: winner.modelName }) : t("bm.tie")}</p>
    </figure>
  );
}

function ObservationSource({ row }: { row: BenchmarkObservation }) {
  const { t, lang } = useI18n();
  return <div className="space-y-1 text-[11px] leading-5 text-white/65">
    <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-1 text-yellow-200 underline-offset-4 hover:underline">{PROVIDER_NAMES[row.provider]}<ExternalLink className="h-3 w-3" /></a>
    <p>{row.observedAt ? t("bm.evaluated", { date: formatUtcDate(row.observedAt, lang) }) : t("bm.dateUnknown")}</p>
    <p>{t("bm.fetched", { date: formatUtcDate(row.fetchedAt, lang) })}</p>
    {row.version && <p className="break-words">{t("bm.version", { version: row.version })}</p>}
  </div>;
}

export function AiBenchmarkPanel({ comparisonId, result, historical = false }: { comparisonId?: string; result: BenchmarkResult; historical?: boolean }) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const selectId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<"chart" | "table">("chart");
  const relevant = isAiBenchmarkComparison(result);
  const snapshot = useMemo(() => readComparisonBenchmarkSnapshot(result), [result]);
  const fallback = useMemo(() => getComparisonBenchmarks(result), [result]);
  const query = useQuery({
    queryKey: ["studio", "benchmarks", comparisonId, result.entities?.a?.name, result.entities?.b?.name, result.benchmarks],
    enabled: relevant && Boolean(user && comparisonId) && !snapshot && !historical,
    staleTime: 60 * 60_000,
    retry: 1,
    queryFn: ({ signal }) => apiJson<ComparisonBenchmarks>(`/api/comparisons/${encodeURIComponent(comparisonId!)}/benchmarks`, { signal }),
  });

  const data = snapshot ?? query.data ?? fallback;
  const pairs = data.comparableMetrics;
  const metric = pairs.find(pair => metricId(pair) === selected) ?? pairs[0];
  const rows = [...data.entities.a.observations, ...data.entities.b.observations];
  const number = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value);
  const showChart = view === "chart" && Boolean(metric);

  useGSAP(
    () => {
      const container = bodyRef.current;
      if (!container || !relevant) return;
      return runGsapMotion(() => {
        const providerCards = gsap.utils.toArray<HTMLElement>(".bm-provider-card", container);
        if (providerCards.length) {
          gsap.from(providerCards, {
            y: 10,
            duration: DURATION.short,
            stagger: 0.05,
            ease: EASE.out,
            clearProps: "transform",
          });
        }
        if (!showChart) {
          const tableRows = gsap.utils.toArray<HTMLElement>(".bm-table-row", container);
          if (tableRows.length) {
            gsap.from(tableRows, {
              y: 8,
              duration: DURATION.short,
              stagger: 0.03,
              ease: EASE.out,
              clearProps: "transform",
            });
          }
        }
      });
    },
    { scope: bodyRef, dependencies: [relevant, showChart, rows.length] },
  );

  if (!relevant) return null;

  return (
    <StudioPanel id="ai-benchmarks" title={t("bm.title")} description={t("bm.description")} icon={ChartNoAxesCombined}>
      <div ref={bodyRef}>
        <p className="mb-4 text-xs text-white/65">{snapshot || historical ? t("bm.snapshot") : t("bm.live")}</p>
        {query.isFetching && !query.data && <p role="status" className="mb-4 flex items-center gap-2 text-sm text-white/75"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />{t("bm.loading")}</p>}
        {query.isError && <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300/25 p-3 text-xs text-amber-100"><span>{t("bm.error")}</span><button className={ghostButton} type="button" onClick={() => void query.refetch()}>{t("bm.retry")}</button></div>}
        {rows.length > 0 ? <>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            {pairs.length > 0 && <div className="w-full min-w-0 sm:w-auto sm:flex-1 sm:max-w-md"><label htmlFor={selectId} className="mb-2 block text-xs text-white/75">{t("bm.measurement")}</label><select id={selectId} value={metric ? metricId(metric) : ""} onChange={event => { setSelected(event.target.value); setView("chart"); }} className={`${inputClass} truncate`}>
              {pairs.map(pair => <option key={metricId(pair)} value={metricId(pair)}>{PROVIDER_NAMES[pair.provider]}: {localizeMetricLabel(t, pair.metric)} ({localizeUnit(t, pair.unit)})</option>)}
            </select></div>}
            <div className="flex gap-2" role="group" aria-label={t("bm.title")}>
              {pairs.length > 0 && <button type="button" className={ghostButton} aria-pressed={view === "chart"} onClick={() => setView("chart")}>{t("bm.chart")}</button>}
              <button type="button" className={ghostButton} aria-pressed={view === "table" || !metric} onClick={() => setView("table")}>{t("bm.table")} ({rows.length})</button>
            </div>
          </div>
          {showChart && metric ? <>
            <BenchmarkMetricChart metric={metric} />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">{[metric.a, metric.b].map((row, index) => <div key={index} className="min-w-0 rounded-xl border border-white/10 px-3 py-2"><p className="text-xs font-semibold text-white/85">{row.modelName}</p><ObservationSource row={row} /></div>)}</div>
          </> : <>
            {!pairs.length && <p className="mb-4 text-xs leading-5 text-white/70">{t("bm.noPair")}</p>}
            <div role="region" aria-label={t("bm.table")} tabIndex={0} className="overflow-x-auto rounded-xl border border-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300">
              <table className="w-full min-w-[620px] text-left text-xs"><caption className="sr-only">{t("bm.table")}</caption><thead className="bg-white/[0.04] text-white/70"><tr>{["bm.model", "bm.metric", "bm.value", "bm.source"].map(key => <th scope="col" key={key} className="px-4 py-3 font-medium">{t(key as "bm.model")}</th>)}</tr></thead><tbody>
                {rows.map((row, index) => <tr key={index} className="bm-table-row border-t border-white/10 align-top"><th scope="row" className="max-w-44 break-words px-4 py-4 font-medium text-white">{row.modelName}</th><td className="max-w-52 px-4 py-4 text-white/75">{localizeMetricLabel(t, row.metric)}<p className="mt-1 text-[11px] text-white/60">{t(row.direction === "higher" ? "bm.higher" : "bm.lower")}</p></td><td className="whitespace-nowrap px-4 py-4 font-semibold tabular-nums text-white">{number(row.value)} <span className="font-normal text-white/65">{localizeUnit(t, row.unit)}</span></td><td className="max-w-64 px-4 py-3"><ObservationSource row={row} /></td></tr>)}
              </tbody></table>
            </div>
          </>}
        </> : !query.isFetching && <p className="rounded-xl border border-dashed border-white/15 p-5 text-sm leading-6 text-white/75">{t("bm.empty")}</p>}
        <div className="mt-5 grid gap-2 sm:grid-cols-3">
          {data.providers.map(provider => {
            const localizedReason = localizeProviderReason(t, provider.reason);
            return <div key={provider.provider} className="bm-provider-card min-w-0 rounded-xl border border-white/10 bg-white/[0.02] p-3">
              <a href={provider.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-2 text-xs font-semibold text-yellow-200 hover:underline">{PROVIDER_NAMES[provider.provider]}<ExternalLink className="h-3 w-3" /></a>
              <p className="text-[11px] text-white/70">{t(provider.status === "available" ? "bm.available" : provider.status === "error" ? "bm.providerError" : "bm.unavailable")}</p>
              {localizedReason && <p className="mt-1 break-words text-[11px] leading-5 text-white/60">{localizedReason}</p>}
            </div>;
          })}
        </div>
        <p className="mt-4 max-w-3xl text-[11px] leading-5 text-white/65">{t("bm.note")}</p>
      </div>
    </StudioPanel>
  );
}
