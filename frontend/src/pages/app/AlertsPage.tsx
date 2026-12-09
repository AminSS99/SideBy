import { useRef } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { toast } from "sonner";
import { Bell, Pause, Play, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatDate, useI18n } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { usePageTitle } from "@/hooks/usePageTitle";
import { formatMoney } from "@/lib/insights";
import { apiJson, studioKeys, type PriceAlert } from "@/lib/studioApi";
import { StudioPageHeader } from "@/components/Studio/PageHeader";
import { EmptyNote, studioPanel } from "@/components/Studio/primitives";

/** Every price alert the user has, across comparisons. Alerts are created from a comparison's page. */
export default function AlertsPage() {
  const { t, locale, lang } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  usePageTitle(t("st.alerts.pageTitle"));
  const queryClient = useQueryClient();
  const key = studioKeys.alerts();
  const alerts = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => apiJson<{ alerts: PriceAlert[] }>("/api/price-alerts", { signal }).then((data) => data.alerts),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["studio", "alerts"] });
  const onError = (error: unknown) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error"));
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "active" | "paused" }) => apiJson(`/api/price-alerts/${id}`, { method: "PATCH", body: { status } }),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({ mutationFn: (id: string) => apiJson(`/api/price-alerts/${id}`, { method: "DELETE" }), onSuccess: refresh, onError });
  const conditionLabel = { below: t("st.alert.below"), above: t("st.alert.above"), any_change: t("st.alert.anyChange") };
  const statusLabel = { active: t("st.alert.status.active"), triggered: t("st.alert.status.triggered"), paused: t("st.alert.status.paused") };
  const date = (iso: string | null) => (iso ? formatDate(iso, lang) : "—");

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      return runGsapMotion(() => {
        gsap.from(".alerts-header", { y: -12, duration: DURATION.short, ease: EASE.out, clearProps: "transform" });
      });
    },
    { scope: rootRef },
  );

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || !(alerts.data ?? []).length) return;
      return runGsapMotion(() => {
        const items = gsap.utils.toArray<HTMLElement>(".alert-row", root);
        if (items.length) {
          gsap.from(items, { y: 10, duration: DURATION.short, stagger: 0.04, ease: EASE.out, clearProps: "transform" });
        }
      });
    },
    { scope: rootRef, dependencies: [alerts.data] },
  );

  return (
    <div ref={rootRef} className="space-y-6">
      <div className="alerts-header">
        <StudioPageHeader kicker={t("st.nav.alerts")} title={t("st.alerts.pageTitle")} subtitle={t("st.alerts.pageSubtitle")} />
      </div>
      {alerts.isLoading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-white/[0.04]" />
      ) : alerts.isError ? (
        <EmptyNote>{t("st.loadError")}</EmptyNote>
      ) : (alerts.data ?? []).length === 0 ? (
        <EmptyNote>{t("st.alerts.empty")}</EmptyNote>
      ) : (
        <ul className="space-y-2">
          {(alerts.data ?? []).map((alert) => (
            <li key={alert.id} className={cn(studioPanel, "alert-row flex flex-col gap-3 p-4 sm:flex-row sm:items-center")}>
              <Bell className={cn("hidden h-5 w-5 shrink-0 sm:block", alert.status === "triggered" ? "text-yellow-300" : "text-white/60")} />
              <div className="min-w-0 flex-1">
                <Link to={`/app/comparisons/${alert.comparisonId}`} className="block truncate text-sm font-semibold text-white hover:text-yellow-200">
                  {alert.comparisonTitle ?? alert.entityName}
                </Link>
                <p className="mt-0.5 text-xs text-white/65">
                  {alert.entityName} · {conditionLabel[alert.condition]}
                  {alert.targetAmount !== null && alert.currency ? ` ${formatMoney(alert.targetAmount, alert.currency, locale)}` : ""}
                </p>
                <p className="mt-1 flex flex-wrap gap-x-3 text-[10px] text-white/60">
                  <span className={alert.status === "triggered" ? "font-semibold text-yellow-300" : undefined}>{statusLabel[alert.status]}</span>
                  {alert.baselineAmount !== null && alert.lastSeenCurrency && <span>{t("st.alerts.baseline", { price: formatMoney(alert.baselineAmount, alert.lastSeenCurrency, locale) })}</span>}
                  {alert.lastSeenAmount !== null && alert.lastSeenCurrency && <span>{t("st.alert.lastSeen", { price: formatMoney(alert.lastSeenAmount, alert.lastSeenCurrency, locale) })}</span>}
                  <span>{t("st.alerts.checked", { date: date(alert.lastCheckedAt) })}</span>
                </p>
              </div>
              <div className="flex gap-1 self-end sm:self-auto">
                <button
                  type="button"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white/60 hover:bg-white/[0.06] hover:text-white"
                  aria-label={alert.status === "paused" ? t("st.alert.resume") : t("st.alert.pause")}
                  onClick={() => update.mutate({ id: alert.id, status: alert.status === "paused" ? "active" : "paused" })}
                >
                  {alert.status === "paused" ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white/60 hover:bg-red-500/10 hover:text-red-300"
                  aria-label={t("st.alert.delete")}
                  onClick={() => remove.mutate(alert.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] leading-5 text-white/60">{t("st.alerts.note")}</p>
    </div>
  );
}
