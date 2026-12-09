import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Plus, Save, X, XCircle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";
import { resolveWeights, type ComparisonInsights, type Recommendation } from "@/lib/insights";
import { COMMON_CURRENCIES } from "@/lib/researchPreferences";
import { apiJson, studioKeys, type PriorityProfile } from "@/lib/studioApi";
import { AnimatedBar, BasisBadge, EmptyNote, ghostButton, inputClass, primaryButton } from "./primitives";

export type FitDraft = Pick<PriorityProfile, "weights" | "mustHaves" | "budget">;

type Props = {
  insights: ComparisonInsights;
  recommendation: Recommendation;
  names: { a: string; b: string };
  draft: FitDraft;
  onDraftChange: (draft: FitDraft) => void;
  profiles: PriorityProfile[];
  selectedProfileId: string | null;
  onSelectProfile: (id: string | null) => void;
  signedIn: boolean;
  defaultCurrency: string;
};

export function PersonalFit({ insights, recommendation, names, draft, onDraftChange, profiles, selectedProfileId, onSelectProfile, signedIn, defaultCurrency }: Props) {
  const t = useT();
  const queryClient = useQueryClient();
  const [mustHaveInput, setMustHaveInput] = useState("");
  const [profileName, setProfileName] = useState("");
  const resolved = resolveWeights(insights.criteria, draft.weights, 1);
  const selected = profiles.find((profile) => profile.id === selectedProfileId) ?? null;

  const save = useMutation({
    mutationFn: (mode: "create" | "update") =>
      mode === "update" && selected
        ? apiJson<{ profile: PriorityProfile }>(`/api/priority-profiles/${selected.id}`, { method: "PATCH", body: { weights: draft.weights, mustHaves: draft.mustHaves, budget: draft.budget } })
        : apiJson<{ profile: PriorityProfile }>("/api/priority-profiles", {
            method: "POST",
            body: { name: profileName.trim(), weights: draft.weights, mustHaves: draft.mustHaves, budget: draft.budget, isDefault: profiles.length === 0 },
          }),
    onSuccess: (data) => {
      toast.success(t("st.fit.saved"));
      setProfileName("");
      void queryClient.invalidateQueries({ queryKey: studioKeys.profiles });
      onSelectProfile(data.profile.id);
    },
    onError: (error) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error")),
  });

  if (insights.criteria.length === 0) return <EmptyNote>{t("st.fit.noCriteria")}</EmptyNote>;

  const setWeight = (name: string, weight: number) => onDraftChange({ ...draft, weights: { ...draft.weights, [name]: weight } });
  const addMustHave = () => {
    const value = mustHaveInput.trim().slice(0, 60);
    if (!value || draft.mustHaves.length >= 12 || draft.mustHaves.some((item) => item.toLowerCase() === value.toLowerCase())) return;
    onDraftChange({ ...draft, mustHaves: [...draft.mustHaves, value] });
    setMustHaveInput("");
  };
  const reasonText = (item: Recommendation["reasons"][number]) => t(`st.fit.reason.${item.code}` as Parameters<typeof t>[0], item.vars);
  const leader = recommendation.recommended;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex-1 text-[11px] text-white/60">
          {t("st.fit.profile")}
          <select
            value={selectedProfileId ?? ""}
            onChange={(event) => onSelectProfile(event.target.value || null)}
            className={cn(inputClass, "mt-1")}
          >
            <option value="">{t("st.fit.balanced")}</option>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
                {profile.isDefault ? ` · ${t("st.fit.default")}` : ""}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={ghostButton} onClick={() => onDraftChange({ weights: {}, mustHaves: [], budget: null })}>
          {t("st.fit.reset")}
        </button>
      </div>

      <div
        className={cn(
          "relative overflow-hidden rounded-2xl border p-4 sm:p-5",
          leader ? "border-yellow-300/30 bg-gradient-to-br from-yellow-300/[0.10] to-transparent" : "border-white/10 bg-white/[0.02]",
        )}
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-yellow-300/80">{t("st.fit.forYou")}</p>
          <BasisBadge basis="computed" />
        </div>
        <p className="mt-1 font-serif text-2xl text-[#fffaf1] sm:text-3xl">{leader ? names[leader] : t("st.fit.noClear")}</p>
        {recommendation.reasons.length > 0 && (
          <ul className="mt-2 space-y-1">
            {recommendation.reasons.map((reason, index) => (
              <li key={index} className="flex gap-2 text-xs leading-5 text-white/75">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                {reasonText(reason)}
              </li>
            ))}
          </ul>
        )}
        {recommendation.caveats.length > 0 && (
          <ul className="mt-2 space-y-1">
            {recommendation.caveats.slice(0, 6).map((caveat, index) => (
              <li key={index} className="flex gap-2 text-xs leading-5 text-white/60">
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/60" />
                {reasonText(caveat)}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 space-y-2.5">
          {(["a", "b"] as const).map((key, index) => {
            const row = insights.ranking.ranked.find((item) => item.key === key);
            return (
              <div key={key}>
                <div className="flex justify-between gap-2 text-xs">
                  <span className="truncate text-white/80">{names[key]}</span>
                  <span className="tabular-nums text-white">
                    {row ? Math.round(row.score) : "—"}
                    {row && row.coverage < 1 && <span className="ml-1 text-[10px] text-white/60">({t("st.fit.coverage", { pct: Math.round(row.coverage * 100) })})</span>}
                  </span>
                </div>
                <AnimatedBar value={row?.score ?? 0} tone={leader === key ? "yellow" : "stone"} delay={index * 0.08} />
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] leading-5 text-white/60">{t("st.fit.disclaimer")}</p>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-white/90">{t("st.fit.weights")}</h3>
        <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {insights.criteria.map((criterion) => {
            const weight = resolved[criterion.name] ?? 1;
            return (
              <li key={criterion.name}>
                <label className="block text-[11px] text-white/65">
                  <span className="flex justify-between gap-2">
                    <span className="truncate">{criterion.name}</span>
                    <span className="tabular-nums text-yellow-200">{weight}</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={1}
                    value={weight}
                    onChange={(event) => setWeight(criterion.name, Number(event.target.value))}
                    className="mt-1 h-6 w-full accent-yellow-300"
                    aria-valuetext={t("st.fit.weightValue", { weight })}
                  />
                </label>
              </li>
            );
          })}
        </ul>
        {insights.ranking.flipCriterion && (
          <p className="mt-2 text-[11px] leading-5 text-white/60">
            {t("st.fit.sensitivity", { criterion: insights.ranking.flipCriterion.name, weight: insights.ranking.flipCriterion.weight })}
          </p>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold text-white/90">{t("st.fit.mustHaves")}</h3>
          <div className="flex gap-2">
            <label className="flex-1">
              <span className="sr-only">{t("st.fit.mustHavePlaceholder")}</span>
              <input
                value={mustHaveInput}
                maxLength={60}
                onChange={(event) => setMustHaveInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addMustHave();
                  }
                }}
                placeholder={t("st.fit.mustHavePlaceholder")}
                className={inputClass}
              />
            </label>
            <button type="button" className={ghostButton} onClick={addMustHave} aria-label={t("st.fit.addMustHave")}>
              <Plus className="h-4 w-4" />
            </button>
          </div>
          {draft.mustHaves.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {draft.mustHaves.map((item) => (
                <li key={item} className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] py-0.5 pl-2.5 pr-1 text-[11px] text-white/80">
                  {item}
                  <button
                    type="button"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10"
                    onClick={() => onDraftChange({ ...draft, mustHaves: draft.mustHaves.filter((value) => value !== item) })}
                    aria-label={t("st.remove", { name: item })}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {recommendation.fits.some((fit) => fit.mustHaves.length > 0) && (
            <div className="mt-3 space-y-2">
              {recommendation.fits.map((fit) => (
                <div key={fit.key} className="text-[11px]">
                  <p className="font-semibold text-white/70">{names[fit.key]}</p>
                  <ul className="mt-1 space-y-0.5">
                    {fit.mustHaves.map((item) => (
                      <li key={item.keyword} className={item.met ? "text-emerald-300" : "text-white/60"}>
                        {item.met ? "✓" : "–"} {item.keyword}
                        {item.evidenceLabel && <span className="text-white/60"> · {item.evidenceLabel}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold text-white/90">{t("st.fit.budget")}</h3>
          <div className="grid grid-cols-[1fr_auto_auto] gap-2">
            <label>
              <span className="sr-only">{t("st.fit.budgetAmount")}</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                placeholder={t("st.fit.budgetAmount")}
                value={draft.budget?.amount ?? ""}
                onChange={(event) => {
                  const amount = event.target.value === "" ? null : Math.max(0, Number(event.target.value));
                  onDraftChange({
                    ...draft,
                    budget: amount === null || !Number.isFinite(amount) ? null : { amount, currency: draft.budget?.currency ?? defaultCurrency, period: draft.budget?.period ?? "one_time" },
                  });
                }}
                className={inputClass}
              />
            </label>
            <label>
              <span className="sr-only">{t("st.fit.currency")}</span>
              <select
                value={draft.budget?.currency ?? defaultCurrency}
                disabled={!draft.budget}
                onChange={(event) => draft.budget && onDraftChange({ ...draft, budget: { ...draft.budget, currency: event.target.value } })}
                className={cn(inputClass, "w-auto")}
              >
                {COMMON_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">{t("st.fit.period")}</span>
              <select
                value={draft.budget?.period ?? "one_time"}
                disabled={!draft.budget}
                onChange={(event) => draft.budget && onDraftChange({ ...draft, budget: { ...draft.budget, period: event.target.value as "one_time" | "month" | "year" } })}
                className={cn(inputClass, "w-auto")}
              >
                <option value="one_time">{t("st.value.period.oneTime")}</option>
                <option value="month">{t("st.value.period.month")}</option>
                <option value="year">{t("st.value.period.year")}</option>
              </select>
            </label>
          </div>
          {draft.budget && (
            <ul className="mt-2 space-y-0.5 text-[11px]">
              {recommendation.fits.map((fit) => (
                <li key={fit.key} className="text-white/60">
                  <span className="text-white/80">{names[fit.key]}:</span> {t(`st.fit.budget.${fit.budget}` as Parameters<typeof t>[0])}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[10px] leading-4 text-white/60">{t("st.fit.budgetNote")}</p>
        </div>
      </div>

      {signedIn ? (
        <div className="flex flex-col gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 sm:flex-row sm:items-center">
          <label className="flex-1">
            <span className="sr-only">{t("st.fit.profileName")}</span>
            <input value={profileName} maxLength={60} onChange={(event) => setProfileName(event.target.value)} placeholder={t("st.fit.profileName")} className={inputClass} />
          </label>
          <div className="flex gap-2">
            <button type="button" className={primaryButton} disabled={!profileName.trim() || save.isPending} onClick={() => save.mutate("create")}>
              <Save className="h-3.5 w-3.5" />
              {t("st.fit.saveNew")}
            </button>
            {selected && (
              <button type="button" className={ghostButton} disabled={save.isPending} onClick={() => save.mutate("update")}>
                {t("st.fit.update", { name: selected.name })}
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-white/60">{t("st.fit.signIn")}</p>
      )}
    </div>
  );
}
