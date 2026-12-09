import React, { useCallback, useState, useEffect } from "react";
import { Eye, EyeOff, Calendar, AlertTriangle, Play, Pause, Trash2, Sparkles, Lock } from "@/components/icons";
import { cn } from "@/lib/utils";
import { FuseButton } from "@/components/reactbits/fuse-button";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import type { ComparisonData } from "./types";
import { panelClass } from "./constants";
import { formatDateTime, statusLabel, useI18n, type MessageKey } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";

const AGENT_SIGNALS: readonly { icon: typeof Sparkles; titleKey: MessageKey; textKey: MessageKey }[] = [
  {
    icon: Sparkles,
    titleKey: "dw.watch.signal.recrawlTitle",
    textKey: "dw.watch.signal.recrawlText",
  },
  {
    icon: AlertTriangle,
    titleKey: "dw.watch.signal.driftTitle",
    textKey: "dw.watch.signal.driftText",
  },
  {
    icon: Calendar,
    titleKey: "dw.watch.signal.historyTitle",
    textKey: "dw.watch.signal.historyText",
  },
];

const CADENCE_KEYS: Record<"daily" | "weekly" | "monthly", MessageKey> = {
  daily: "dw.watch.cadence.daily",
  weekly: "dw.watch.cadence.weekly",
  monthly: "dw.watch.cadence.monthly",
};

type WatchlistRecord = {
  id: string;
  name: string;
  query: string;
  comparisonId: string;
  cadence: "daily" | "weekly" | "monthly";
  alertThreshold: string;
  status: "active" | "paused";
  nextRunAt: string | null;
  lastRunAt: string | null;
};

export const WatchlistPanel = ({
  result,
  comparisonId
}: {
  result: ComparisonData;
  comparisonId: string;
}) => {
  const { session } = useAuth();
  const { t, lang } = useI18n();
  const [activeWatchlist, setActiveWatchlist] = useState<WatchlistRecord | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Form options
  const [cadence, setCadence] = useState<"daily" | "weekly" | "monthly">("weekly");
  const [alertThreshold, setAlertThreshold] = useState<number>(0.1); // default 10%
  const monitorName = `${result.entities.a.name} vs ${result.entities.b.name}`;

  const fetchWatchlist = useCallback(async () => {
    if (!session) return;
    try {
      setIsLoading(true);
      const res = await apiFetch(buildApiUrl("/api/watchlists"));
      if (!res.ok) throw new Error(t("dw.watch.err.load"));
      const data = (await res.json()) as { watchlists: WatchlistRecord[] };
      
      // Find if any watchlist is watching the current comparisonId
      const found = data.watchlists.find((w) => w.comparisonId === comparisonId);
      if (found) {
        setActiveWatchlist(found);
        setCadence(found.cadence);
        setAlertThreshold(Number(found.alertThreshold) || 0.1);
      } else {
        setActiveWatchlist(null);
      }
    } catch (err) {
      console.error("Error loading watchlist state:", err);
    } finally {
      setIsLoading(false);
    }
  }, [comparisonId, session, t]);

  useEffect(() => {
    if (session) {
      void fetchWatchlist();
    }
  }, [fetchWatchlist, session]);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) {
      toast.error(t("dw.watch.toast.signIn"));
      return;
    }
    try {
      setIsSubmitting(true);
      const res = await apiFetch(buildApiUrl("/api/watchlists"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          comparisonId,
          query: result.query,
          name: `AI Monitor: ${monitorName}`,
          cadence,
          alertThreshold,
        }),
      });

      if (!res.ok) throw new Error(t("dw.watch.err.create"));
      toast.success(t("dw.watch.toast.created"));
      void fetchWatchlist();
    } catch (err) {
      toast.error(err instanceof Error ? localizeServerMessage(t, err.message) : t("dw.watch.err.subscribe"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePauseToggle = async () => {
    if (!activeWatchlist) return;
    const nextStatus = activeWatchlist.status === "active" ? "paused" : "active";
    try {
      setIsSubmitting(true);
      const res = await apiFetch(buildApiUrl(`/api/watchlists?id=${activeWatchlist.id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error(t("dw.watch.err.updateStatus"));
      toast.success(nextStatus === "active" ? t("dw.watch.toast.resumed") : t("dw.watch.toast.paused"));
      void fetchWatchlist();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("dw.watch.err.update"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnsubscribe = async () => {
    if (!activeWatchlist) return;
    try {
      setIsSubmitting(true);
      const res = await apiFetch(buildApiUrl(`/api/watchlists?id=${activeWatchlist.id}`), {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(t("dw.watch.err.delete"));
      toast.success(t("dw.watch.toast.removed"));
      setActiveWatchlist(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("dw.watch.err.remove"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div id="watchlist-monitor" className={cn(panelClass, "overflow-hidden mb-10 scroll-mt-28")}>
      {/* Header */}
      <div className="p-6 md:p-8 border-b border-[#2a2a2a] flex items-center justify-between gap-4 bg-[#111]">
        <div className="flex items-center gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-[#1a1a1a] border border-[#333] text-[#fdfbf7]/60">
            {activeWatchlist ? (
              <Eye className="h-5 w-5 text-cyan-400" />
            ) : (
              <EyeOff className="h-5 w-5 text-[#fdfbf7]/60" />
            )}
          </div>
          <div>
            <h3 className="font-serif text-2xl text-[#fdfbf7] tracking-tight">{t("dw.watch.title")}</h3>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 mt-1">{t("dw.watch.subtitle")}</p>
          </div>
        </div>
        <span className="hidden sm:inline-flex h-7 items-center rounded-sm border border-cyan-500/20 bg-cyan-500/10 px-3 text-[9px] font-bold uppercase tracking-widest text-cyan-300">
          {t("dw.watch.agentMode")}
        </span>
      </div>

      <div className="p-6 md:p-8 space-y-6">
        {isLoading ? (
          <div className="text-sm text-[#fdfbf7]/60 py-4 italic">{t("dw.watch.loading")}</div>
        ) : activeWatchlist ? (
          // Active Watchlist Details
          <div className="space-y-6">
            <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-5 space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <span className="text-[9px] font-bold uppercase tracking-widest text-cyan-400">{t("dw.watch.monitorLabel")}</span>
                  <h4 className="mt-1 font-serif text-lg text-[#fdfbf7]">{activeWatchlist.name}</h4>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={cn(
                      "h-2 w-2 rounded-full",
                      activeWatchlist.status === "active" ? "bg-emerald-500 animate-pulse" : "bg-yellow-500"
                    )} />
                    <span className="text-sm font-semibold text-[#fdfbf7] capitalize">
                      {activeWatchlist.status === "active" ? statusLabel(t, "active") : t("dw.watch.status.paused")}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handlePauseToggle}
                    disabled={isSubmitting}
                    className={cn(
                      "flex h-8 items-center gap-1.5 rounded-sm border px-3 text-[9px] font-bold uppercase tracking-widest transition-colors disabled:opacity-50",
                      activeWatchlist.status === "active"
                        ? "border-yellow-500/20 bg-yellow-500/5 text-yellow-400 hover:bg-yellow-500/10"
                        : "border-emerald-500/20 bg-emerald-500/5 text-emerald-400 hover:bg-emerald-500/10",
                    )}
                  >
                    {activeWatchlist.status === "active" ? (
                      <>
                        <Pause className="h-3 w-3" /> {t("dw.watch.pause")}
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3" /> {t("dw.watch.resume")}
                      </>
                    )}
                  </button>
                  {/* Removal waits for the fuse: Undo (or Escape) keeps the monitor. */}
                  <FuseButton
                    size="sm"
                    radius={2}
                    fuse="bottom"
                    commitOn="fuseEnd"
                    undoWindow={4000}
                    label={t("dw.watch.remove")}
                    undoLabel={t("dw.watch.undo")}
                    doneLabel={t("dw.watch.removing")}
                    icon={<Trash2 className="h-3 w-3" />}
                    color="#f87171"
                    background="rgba(239, 68, 68, 0.06)"
                    fuseColor="#f87171"
                    disabled={isSubmitting}
                    className="fuse-button--caps border border-red-500/20"
                    onCommit={() => void handleUnsubscribe()}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 border-t border-[#1f1f1f] pt-4">
                <div>
                  <span className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 block">{t("dw.watch.cadence")}</span>
                  <span className="text-xs font-semibold text-[#fdfbf7] mt-1 block capitalize">{t(CADENCE_KEYS[activeWatchlist.cadence])}</span>
                </div>
                <div>
                  <span className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 block">{t("dw.watch.threshold")}</span>
                  <span className="text-xs font-semibold text-[#fdfbf7] mt-1 block">
                    {t("dw.watch.scoreChange", { percent: (Number(activeWatchlist.alertThreshold) * 100).toFixed(0) })}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 border-t border-[#1f1f1f] pt-4 text-[10px] text-[#fdfbf7]/60">
                <div>
                  <span>{t("dw.watch.lastEvaluated")} </span>
                  <span className="font-semibold text-[#fdfbf7]/60 block mt-0.5">
                    {activeWatchlist.lastRunAt ? formatDateTime(activeWatchlist.lastRunAt, lang) : t("dw.watch.never")}
                  </span>
                </div>
                <div>
                  <span>{t("dw.watch.nextEvaluation")} </span>
                  <span className="font-semibold text-[#fdfbf7]/60 block mt-0.5">
                    {activeWatchlist.nextRunAt ? formatDateTime(activeWatchlist.nextRunAt, lang) : t("dw.watch.pending")}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] p-4 text-[10px] text-[#fdfbf7]/60 flex items-start gap-2.5">
              <Calendar className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[#fdfbf7]/60 uppercase tracking-widest block mb-0.5">{t("dw.watch.autoAgent")}</span>
                {t("dw.watch.autoAgentDesc", { percent: (Number(activeWatchlist.alertThreshold) * 100).toFixed(0) })}
              </div>
            </div>
          </div>
        ) : !session ? (
          <div className="space-y-6">
            <p className="text-xs text-[#fdfbf7]/60 leading-relaxed">
              {t("dw.watch.guestIntro")}
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {AGENT_SIGNALS.map((signal) => (
                <div key={signal.titleKey} className="rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] p-4">
                  <signal.icon className="mb-3 h-4 w-4 text-cyan-400" />
                  <div className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/70">{t(signal.titleKey)}</div>
                  <p className="mt-2 text-[10px] leading-relaxed text-[#fdfbf7]/60">{t(signal.textKey)}</p>
                </div>
              ))}
            </div>
            <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-6 text-center space-y-4">
              <Lock className="h-8 w-8 text-cyan-400 mx-auto" />
              <div>
                <h5 className="font-serif text-base text-[#fdfbf7]">{t("dw.watch.guestCtaTitle")}</h5>
                <p className="text-[10px] text-[#fdfbf7]/60 mt-1 max-w-xs mx-auto">
                  {t("dw.watch.guestCtaDesc")}
                </p>
              </div>
              <a
                href="/auth/sign-up"
                className="inline-flex h-10 items-center justify-center w-full rounded-sm bg-cyan-700 text-[10px] font-bold uppercase tracking-widest text-white hover:bg-cyan-800 transition-colors"
              >
                {t("dw.watch.signUpFree")}
              </a>
            </div>
          </div>
        ) : (
          // Watchlist Subscribing Form
          <form onSubmit={handleSubscribe} className="space-y-6">
            <p className="text-xs text-[#fdfbf7]/60 leading-relaxed">
              {t("dw.watch.formIntro", { name: monitorName })}
            </p>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {AGENT_SIGNALS.map((signal) => (
                <div key={signal.titleKey} className="rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] p-4">
                  <signal.icon className="mb-3 h-4 w-4 text-cyan-400" />
                  <div className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/70">{t(signal.titleKey)}</div>
                  <p className="mt-2 text-[10px] leading-relaxed text-[#fdfbf7]/60">{t(signal.textKey)}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Cadence Selection */}
              <div className="space-y-2">
                <label className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 block">{t("dw.watch.trackingCadence")}</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["daily", "weekly", "monthly"] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCadence(opt)}
                      className={cn(
                        "h-10 text-[10px] font-bold uppercase tracking-widest rounded-sm border transition-all capitalize",
                        cadence === opt 
                          ? "border-cyan-500 bg-cyan-500/10 text-cyan-400" 
                          : "border-[#333] bg-black text-[#fdfbf7]/60 hover:text-[#fdfbf7]"
                      )}
                    >
                      {t(CADENCE_KEYS[opt])}
                    </button>
                  ))}
                </div>
              </div>

              {/* Alert Threshold Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 block">{t("dw.watch.threshold")}</label>
                  <span className="text-xs font-mono font-bold text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
                    {t("dw.watch.percentChange", { percent: (alertThreshold * 100).toFixed(0) })}
                  </span>
                </div>
                <div className="flex items-center gap-4 pt-2">
                  <span className="text-[9px] font-bold text-[#fdfbf7]/60 uppercase tracking-widest shrink-0">1%</span>
                  <input
                    type="range"
                    aria-label={t("dw.watch.threshold")}
                    min="0.01"
                    max="0.5"
                    step="0.01"
                    value={alertThreshold}
                    onChange={(e) => setAlertThreshold(parseFloat(e.target.value))}
                    className="w-full h-1 bg-[#1f1f1f] rounded-lg appearance-none cursor-pointer accent-cyan-500"
                  />
                  <span className="text-[9px] font-bold text-[#fdfbf7]/60 uppercase tracking-widest shrink-0">50%</span>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-11 flex items-center justify-center gap-2 rounded-sm bg-cyan-700 text-xs font-bold uppercase tracking-widest text-white hover:bg-cyan-800 transition-colors disabled:opacity-50"
            >
              <Eye className="h-4 w-4" />
              {isSubmitting ? t("dw.watch.starting") : t("dw.watch.start")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
