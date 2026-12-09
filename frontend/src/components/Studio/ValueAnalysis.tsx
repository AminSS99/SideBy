import { useState } from "react";
import { CircleDollarSign } from "@/components/icons";
import { useI18n } from "@/i18n";
import { computeTco, formatMoney, type PricePoint, type PriceSummary, type ValueForMoney } from "@/lib/insights";
import type { ResearchPreferences } from "@/lib/researchPreferences";
import { AnimatedBar, BasisBadge, EmptyNote, EvidenceLink, inputClass } from "./primitives";

export function ValueAnalysis({
  pricing,
  value,
  names,
  preferences,
}: {
  pricing: PriceSummary;
  value: ValueForMoney;
  names: { a: string; b: string };
  preferences: ResearchPreferences;
}) {
  const { t, locale } = useI18n();
  const [years, setYears] = useState(preferences.tcoYears);
  const [seats, setSeats] = useState(preferences.seats);
  const hasAnyPrice = pricing.byEntity.a.points.length > 0 || pricing.byEntity.b.points.length > 0;
  const periodLabel = (point: PricePoint) =>
    ({ one_time: t("st.value.period.oneTime"), month: t("st.value.period.month"), year: t("st.value.period.year"), unknown: t("st.value.period.unknown") })[point.period];
  const reasonLabel = pricing.reason
    ? { missing_price: t("st.value.reason.missing"), currency_mismatch: t("st.value.reason.currency"), period_mismatch: t("st.value.reason.period"), unit_mismatch: t("st.value.reason.unit") }[pricing.reason]
    : null;
  const anyPerSeat = pricing.byEntity.a.entry?.perSeat || pricing.byEntity.b.entry?.perSeat;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {(["a", "b"] as const).map((key) => {
          const entity = pricing.byEntity[key];
          const entry = entity.entry;
          return (
            <div key={key} className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="truncate text-xs font-semibold text-white/80">{names[key]}</p>
                {pricing.cheaper === key && <span className="rounded-full bg-yellow-300 px-2 py-0.5 text-[10px] font-bold text-black">{t("st.value.lower")}</span>}
              </div>
              {entry ? (
                <>
                  <p className="mt-2 font-serif text-3xl tabular-nums text-[#fffaf1]">{formatMoney(entry.amount, entry.currency, locale)}</p>
                  <p className="text-[11px] text-white/55">
                    {periodLabel(entry)}
                    {entry.perSeat ? ` · ${t("st.value.perSeat")}` : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <BasisBadge basis="verified" />
                    <EvidenceLink evidence={entry.evidence} />
                  </div>
                </>
              ) : (
                <div className="mt-3 space-y-2">
                  <BasisBadge basis="unavailable" />
                  <p className="text-[11px] leading-5 text-white/60">{t("st.value.noPrice")}</p>
                </div>
              )}
              {entity.hasFreeTier && (
                <p className="mt-2 inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {t("st.value.freeTier")}
                </p>
              )}
              {entity.points.length > 1 && (
                <details className="mt-3 text-[11px] text-white/55">
                  <summary className="cursor-pointer select-none text-white/60 hover:text-white">{t("st.value.allPrices", { count: entity.points.length })}</summary>
                  <ul className="mt-2 space-y-1.5">
                    {entity.points.map((point, index) => (
                      <li key={index} className="flex items-center justify-between gap-2">
                        <span className="truncate">{point.label}</span>
                        <span className="shrink-0 tabular-nums text-white/80">
                          {formatMoney(point.amount, point.currency, locale)} · {periodLabel(point)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })}
      </div>

      {!hasAnyPrice ? (
        <EmptyNote>{t("st.value.emptyAll")}</EmptyNote>
      ) : (
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white/90">{t("st.value.indexTitle")}</h3>
            <BasisBadge basis="computed" />
          </div>
          {value.available && value.index ? (
            <div className="space-y-3">
              {(["a", "b"] as const).map((key, index) => (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate text-white/75">{names[key]}</span>
                    <span className="tabular-nums text-white/90">{value.index![key]}</span>
                  </div>
                  <AnimatedBar value={value.index![key]} tone={value.betterValue === key ? "yellow" : "stone"} delay={index * 0.1} />
                </div>
              ))}
              <p className="text-[11px] leading-5 text-white/60">
                {value.betterValue === "tie"
                  ? t("st.value.tie")
                  : t("st.value.better", { name: names[value.betterValue as "a" | "b"], basis: value.basis === "monthly" ? t("st.value.period.month") : t("st.value.period.oneTime") })}
              </p>
            </div>
          ) : (
            <p className="text-xs leading-5 text-white/55">{reasonLabel ?? t("st.value.reason.scores")}</p>
          )}
        </div>
      )}

      {(pricing.byEntity.a.entry || pricing.byEntity.b.entry) && (
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-white/90">
              <CircleDollarSign className="h-4 w-4 text-yellow-300" />
              {t("st.value.tcoTitle")}
            </h3>
            <BasisBadge basis="computed" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-[11px] text-white/60">
              <span>{t("st.value.years", { count: years })}</span>
              <input type="range" min={1} max={10} value={years} onChange={(event) => setYears(Number(event.target.value))} className="w-full accent-yellow-300" />
            </label>
            <label className="space-y-1 text-[11px] text-white/60">
              <span>{t("st.value.seats")}</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={10000}
                value={seats}
                disabled={!anyPerSeat}
                onChange={(event) => setSeats(Math.max(1, Math.min(10000, Number(event.target.value) || 1)))}
                className={inputClass}
              />
            </label>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(["a", "b"] as const).map((key) => {
              const tco = computeTco(pricing.byEntity[key].entry, { years, seats });
              return (
                <div key={key} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                  <p className="truncate text-[11px] text-white/55">{names[key]}</p>
                  {tco ? (
                    <>
                      <p className="font-serif text-2xl tabular-nums text-[#fffaf1]">{formatMoney(tco.total, tco.currency, locale)}</p>
                      <p className="text-[10px] tabular-nums text-white/60">{tco.breakdown}</p>
                    </>
                  ) : (
                    <p className="mt-1 text-xs text-white/60">{t("st.value.tcoUnavailable")}</p>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] leading-5 text-white/60">{t("st.value.tcoNote")}</p>
        </div>
      )}
    </div>
  );
}
