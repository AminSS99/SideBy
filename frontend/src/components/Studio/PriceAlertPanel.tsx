import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Bell, Pause, Play, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";
import { extractPricing, formatMoney, type InsightResult, type PricePoint } from "@/lib/insights";
import { useResearchPreferences } from "@/hooks/useStudio";
import { apiJson, studioKeys, type PriceAlert } from "@/lib/studioApi";
import { BasisBadge, EmptyNote, StudioPanel, ghostButton, inputClass, primaryButton } from "./primitives";

type HistoryPoint = { at: string; version: number | null; a: PricePoint | null; b: PricePoint | null };

/**
 * Price alerts watch the *cited* entry price. They re-check whenever research
 * is refreshed (and on the daily cron) — SideBy never scrapes or invents a
 * price to fire an alert.
 */
export function PriceAlertPanel({ comparisonId, result }: { comparisonId: string; result: InsightResult }) {
  const { t, locale } = useI18n();
  const pricing = useMemo(() => extractPricing(result), [result]);
  const names = { a: result.entities.a.name, b: result.entities.b.name };
  const autoCheck = useResearchPreferences().preferences.autoCheckPriceAlerts;
  const queryClient = useQueryClient();
  const [entity, setEntity] = useState<"a" | "b">(pricing.byEntity.a.entry ? "a" : "b");
  const [condition, setCondition] = useState<PriceAlert["condition"]>("below");
  const entry = pricing.byEntity[entity].entry;
  const [target, setTarget] = useState("");
  const alertsKey = studioKeys.alerts(comparisonId);
  const alerts = useQuery({
    queryKey: alertsKey,
    staleTime: 30_000,
    queryFn: ({ signal }) => apiJson<{ alerts: PriceAlert[] }>(`/api/price-alerts?comparisonId=${comparisonId}`, { signal }).then((data) => data.alerts),
  });
  const history = useQuery({
    queryKey: studioKeys.priceHistory(comparisonId),
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => apiJson<{ points: HistoryPoint[] }>(`/api/comparisons/${comparisonId}/price-history`, { signal }).then((data) => data.points),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: alertsKey });
  const onError = (error: unknown) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error"));

  // Re-evaluate this comparison's alerts once per page view (cheap: no AI, no fetch of the web).
  const evaluated = useRef(false);
  useEffect(() => {
    if (!autoCheck || evaluated.current || !alerts.data?.some((alert) => alert.status === "active")) return;
    evaluated.current = true;
    apiJson<{ checked: number; triggered: number }>(`/api/price-alerts/evaluate?comparisonId=${comparisonId}`, { method: "POST" })
      .then((outcome) => {
        if (outcome.triggered > 0) {
          toast.message(t("st.alert.triggered", { count: outcome.triggered }));
          refresh();
          void queryClient.invalidateQueries({ queryKey: studioKeys.notifications });
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alerts.data, autoCheck, comparisonId]);

  const create = useMutation({
    mutationFn: () =>
      apiJson("/api/price-alerts", {
        method: "POST",
        body: {
          comparisonId,
          entity,
          condition,
          targetAmount: condition === "any_change" ? null : Number(target),
          currency: condition === "any_change" ? null : entry?.currency ?? null,
        },
      }),
    onSuccess: () => {
      toast.success(t("st.alert.created"));
      setTarget("");
      refresh();
    },
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "active" | "paused" }) => apiJson(`/api/price-alerts/${id}`, { method: "PATCH", body: { status } }),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiJson(`/api/price-alerts/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
    onError,
  });

  const chartData = useMemo(
    () =>
      (history.data ?? []).map((point) => ({
        label: point.version === null ? t("st.alert.now") : `v${point.version}`,
        a: point.a?.amount ?? null,
        b: point.b?.amount ?? null,
      })),
    [history.data, t],
  );
  const chartCurrency = history.data?.find((point) => point.a || point.b);
  const sameCurrency = (history.data ?? []).every((point) => {
    const currencies = [point.a?.currency, point.b?.currency].filter(Boolean);
    return new Set(currencies).size <= 1;
  });
  const hasHistory = chartData.filter((point) => point.a !== null || point.b !== null).length >= 2 && sameCurrency;
  const anyPrice = Boolean(pricing.byEntity.a.entry || pricing.byEntity.b.entry);
  const targetValid = condition === "any_change" || (Number(target) > 0 && Boolean(entry));
  const conditionLabel = { below: t("st.alert.below"), above: t("st.alert.above"), any_change: t("st.alert.anyChange") };
  const statusLabel = { active: t("st.alert.status.active"), triggered: t("st.alert.status.triggered"), paused: t("st.alert.status.paused") };

  return (
    <StudioPanel kicker={t("st.alert.kicker")} title={t("st.alert.title")} description={t("st.alert.description")} icon={Bell}>
      {!anyPrice ? (
        <EmptyNote>{t("st.alert.noPrice")}</EmptyNote>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-white/60">
              {t("st.alert.option")}
              <select value={entity} onChange={(event) => setEntity(event.target.value as "a" | "b")} className={cn(inputClass, "mt-1")}>
                {(["a", "b"] as const).map((key) => (
                  <option key={key} value={key}>
                    {names[key]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[11px] text-white/60">
              {t("st.alert.when")}
              <select value={condition} onChange={(event) => setCondition(event.target.value as PriceAlert["condition"])} className={cn(inputClass, "mt-1")}>
                {(["below", "above", "any_change"] as const).map((value) => (
                  <option key={value} value={value}>
                    {conditionLabel[value]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="flex flex-wrap items-center gap-2 text-[11px] text-white/55">
            {entry ? (
              <>
                {t("st.alert.current", { price: formatMoney(entry.amount, entry.currency, locale) })}
                <BasisBadge basis="verified" />
              </>
            ) : (
              <>
                {t("st.alert.noEntityPrice", { name: names[entity] })}
                <BasisBadge basis="unavailable" />
              </>
            )}
          </p>
          {condition !== "any_change" && (
            <label className="block text-[11px] text-white/60">
              {t("st.alert.target", { currency: entry?.currency ?? "—" })}
              <input type="number" inputMode="decimal" min={0} value={target} disabled={!entry} onChange={(event) => setTarget(event.target.value)} className={cn(inputClass, "mt-1")} />
            </label>
          )}
          <button type="button" className={cn(primaryButton, "w-full")} disabled={!targetValid || create.isPending} onClick={() => create.mutate()}>
            <Bell className="h-3.5 w-3.5" />
            {t("st.alert.create")}
          </button>
        </div>
      )}

      {(alerts.data ?? []).length > 0 && (
        <ul className="mt-4 space-y-2">
          {(alerts.data ?? []).map((alert) => (
            <li key={alert.id} className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white/85">
                  {alert.entityName} · {conditionLabel[alert.condition]}
                  {alert.targetAmount !== null && alert.currency ? ` ${formatMoney(alert.targetAmount, alert.currency, locale)}` : ""}
                </p>
                <p className="text-[10px] text-white/60">
                  <span className={alert.status === "triggered" ? "font-semibold text-yellow-300" : undefined}>{statusLabel[alert.status]}</span>
                  {alert.lastSeenAmount !== null && alert.lastSeenCurrency ? ` · ${t("st.alert.lastSeen", { price: formatMoney(alert.lastSeenAmount, alert.lastSeenCurrency, locale) })}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/60 hover:bg-white/[0.06] hover:text-white"
                aria-label={alert.status === "paused" ? t("st.alert.resume") : t("st.alert.pause")}
                onClick={() => update.mutate({ id: alert.id, status: alert.status === "paused" ? "active" : "paused" })}
              >
                {alert.status === "paused" ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
              <button
                type="button"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/60 hover:bg-red-500/10 hover:text-red-300"
                aria-label={t("st.alert.delete")}
                onClick={() => remove.mutate(alert.id)}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {hasHistory && chartCurrency && (
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold text-white/80">{t("st.alert.history")}</h3>
          <div className="h-44 w-full" role="img" aria-label={t("st.alert.history")}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 6, right: 8, bottom: 0, left: -12 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10 }} axisLine={false} tickLine={false} width={52} />
                <Tooltip
                  contentStyle={{ background: "#0d0b0a", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, fontSize: 11 }}
                  formatter={(value: number, key: string) => [formatMoney(value, (chartCurrency.a ?? chartCurrency.b)!.currency, locale), key === "a" ? names.a : names.b]}
                />
                <Line type="monotone" dataKey="a" stroke="#facc15" strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive />
                <Line type="monotone" dataKey="b" stroke="#a8a29e" strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[10px] text-white/60">{t("st.alert.historyNote")}</p>
        </div>
      )}
    </StudioPanel>
  );
}
