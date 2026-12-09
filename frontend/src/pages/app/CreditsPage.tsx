import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CreditCard, Gauge as GaugeIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useI18n, type MessageKey } from "@/i18n";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { usePageTitle } from "@/hooks/usePageTitle";
import { COMPARISON_CATEGORIES } from "@/lib/comparisonTaxonomy";
import { apiJson, studioKeys, type AiLedger } from "@/lib/studioApi";
import { StudioPageHeader } from "@/components/Studio/PageHeader";
import { AnimatedBar, EmptyNote, StudioPanel, ghostButton, studioPanel } from "@/components/Studio/primitives";

const RANGES = [7, 30, 90] as const;
const LEGACY_CATEGORIES = new Set(["consumer_electronics", "automotive", "places"]);

/**
 * AI spend ledger: where research cost went (per day, per category, heaviest
 * runs). Reads the cost telemetry the pipeline already records — plan limits
 * and checkout stay on the Billing page / SnapSolve.
 */
export default function CreditsPage() {
  const { t, locale } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  usePageTitle(t("st.ledger.pageTitle"));
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const ledger = useQuery({
    queryKey: studioKeys.ledger(days),
    queryFn: ({ signal }) => apiJson<AiLedger>(`/api/ai-ledger?days=${days}`, { signal }),
  });
  const money = (value: number) => new Intl.NumberFormat(locale, { style: "currency", currency: "USD", minimumFractionDigits: value < 1 ? 3 : 2, maximumFractionDigits: value < 1 ? 3 : 2 }).format(value);
  const compact = (value: number) => new Intl.NumberFormat(locale, { notation: "compact" }).format(value);
  const data = ledger.data;
  const maxCategory = Math.max(0.000001, ...(data?.categories ?? []).map((row) => row.cost));
  const categoryLabel = (key: string) => {
    if (key in COMPARISON_CATEGORIES) return t(`validation.category.${key}` as MessageKey);
    if (LEGACY_CATEGORIES.has(key)) return t(`st.cat.${key}` as MessageKey);
    return key.replace(/_/g, " ");
  };

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      return runGsapMotion(() => {
        gsap.from(".ledger-header", { y: -12, duration: DURATION.short, ease: EASE.out, clearProps: "transform" });
      });
    },
    { scope: rootRef },
  );

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || !data) return;
      return runGsapMotion(() => {
        const stats = gsap.utils.toArray<HTMLElement>(".ledger-stat", root);
        if (stats.length) {
          gsap.from(stats, { y: 12, duration: DURATION.medium, stagger: 0.05, ease: EASE.settle, clearProps: "transform" });
        }
      });
    },
    { scope: rootRef, dependencies: [data] },
  );

  return (
    <div ref={rootRef} className="space-y-6">
      <div className="ledger-header">
        <StudioPageHeader
          kicker={t("st.nav.credits")}
          title={t("st.ledger.pageTitle")}
          subtitle={t("st.ledger.pageSubtitle")}
          actions={
            <Link to="/app/billing" className={ghostButton}>
              <CreditCard className="h-4 w-4" />
              {t("st.ledger.plan")}
            </Link>
          }
        />
      </div>
      <div role="radiogroup" aria-label={t("st.ledger.range")} className="inline-flex rounded-xl border border-white/10 bg-white/[0.03] p-1">
        {RANGES.map((range) => (
          <button
            key={range}
            type="button"
            role="radio"
            aria-checked={days === range}
            onClick={() => setDays(range)}
            className={cn("min-h-9 rounded-lg px-3 text-xs font-semibold", days === range ? "bg-yellow-300 text-black" : "text-white/60 hover:text-white")}
          >
            {t("st.ledger.days", { count: range })}
          </button>
        ))}
      </div>

      {ledger.isLoading ? (
        <div className="h-72 animate-pulse rounded-2xl bg-white/[0.04]" />
      ) : ledger.isError || !data ? (
        <EmptyNote>{t("st.loadError")}</EmptyNote>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={t("st.ledger.totalCost")} value={money(data.totals.cost)} />
            <Stat label={t("st.ledger.comparisons")} value={String(data.totals.comparisons)} />
            <Stat label={t("st.ledger.average")} value={money(data.totals.averageCost)} />
            <Stat label={t("st.ledger.tokens")} value={compact(data.totals.tokensIn + data.totals.tokensOut)} sub={t("st.ledger.searches", { count: data.totals.searches })} />
          </div>
          {data.totals.reused > 0 && <p className="text-[11px] text-emerald-300/80">{t("st.ledger.reused", { count: data.totals.reused })}</p>}

          <StudioPanel title={t("st.ledger.daily")} icon={GaugeIcon}>
            <div className="h-56 w-full" role="img" aria-label={t("st.ledger.dailyAria", { total: money(data.totals.cost) })}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.daily} margin={{ top: 4, right: 4, bottom: 0, left: -8 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="day" tickFormatter={(day: string) => day.slice(5)} tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={16} />
                  <YAxis tickFormatter={(value: number) => `$${value.toFixed(2)}`} tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10 }} axisLine={false} tickLine={false} width={52} />
                  <Tooltip
                    cursor={{ fill: "rgba(250,204,21,0.06)" }}
                    contentStyle={{ background: "#0d0b0a", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, fontSize: 11 }}
                    formatter={(value: number) => [money(value), t("st.ledger.cost")]}
                  />
                  <Bar dataKey="cost" fill="#facc15" radius={[4, 4, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </StudioPanel>

          <div className="grid gap-6 lg:grid-cols-2">
            <StudioPanel title={t("st.ledger.byCategory")}>
              {data.categories.length === 0 ? (
                <EmptyNote>{t("st.ledger.none")}</EmptyNote>
              ) : (
                <ul className="space-y-3">
                  {data.categories.map((row, index) => (
                    <li key={row.category}>
                      <div className="flex justify-between gap-2 text-xs">
                        <span className="truncate text-white/80">{categoryLabel(row.category)}</span>
                        <span className="shrink-0 tabular-nums text-white/70">
                          {money(row.cost)} · {row.comparisons}
                        </span>
                      </div>
                      <AnimatedBar value={row.cost} max={maxCategory} delay={index * 0.05} />
                    </li>
                  ))}
                </ul>
              )}
            </StudioPanel>
            <StudioPanel title={t("st.ledger.top")}>
              {data.top.length === 0 ? (
                <EmptyNote>{t("st.ledger.none")}</EmptyNote>
              ) : (
                <ul className="divide-y divide-white/[0.06]">
                  {data.top.map((row) => (
                    <li key={row.id}>
                      <Link to={`/app/comparisons/${row.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-xs hover:text-yellow-200">
                        <span className="min-w-0 truncate text-white/80">{row.query}</span>
                        <span className="shrink-0 tabular-nums text-white">{money(row.cost)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </StudioPanel>
          </div>
          <p className="text-[11px] leading-5 text-white/60">{t("st.ledger.note")}</p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className={cn(studioPanel, "ledger-stat p-4")}>
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">{label}</p>
      <p className="mt-1 font-serif text-2xl tabular-nums text-[#fffaf1] sm:text-3xl">{value}</p>
      {sub && <p className="text-[10px] text-white/60">{sub}</p>}
    </div>
  );
}
