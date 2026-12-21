import React, { useCallback, useRef, useState, useEffect } from "react";
import { KeyboardSpacer } from "@/components/KeyboardSpacer";

import { AlertCircle, CheckCircle2, Zap, GitCompareArrows, MessageSquare, RefreshCw, Download, ExternalLink, Globe } from "@/components/icons";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { brand } from "@/config/brand";
import { ManageCancelControl, NoRefundPolicyBanner } from "@/components/billing/BillingPolicyDisclosure";
import { buildSnapSolveBillingUrl } from "@/lib/snapsolve-plans";
import { toast } from "sonner";
import LiquidGauge from "@/components/kokonutui/liquid-gauge";
import { useT, type MessageKey } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";

type UsageStatus = {
  plan: string;
  limits: {
    comparisonsPerDay: number;
    followUpsPerDay: number;
    refreshesPerDay: number;
    exportsPerDay: number;
    watchlistsPerDay?: number;
    chatsPerDay?: number;
    contextImportsPerDay?: number;
    webSearchesPerDay?: number;
  };
  usage: Record<string, { used: number; limit: number; remaining: number }>;
  monthly?: Partial<Record<"comparison" | "webSearch", { used: number; limit: number; remaining: number }>>;
  billingConfigured: boolean;
  subscription?: {
    source: string;
    status: string;
    billingProvider: "dodo" | "snapsolve" | "none";
    entitlement: {
      allowed: boolean;
      feature: string;
      plan: string | null;
      reason: string | null;
      source: string | null;
      workspaceId: string | null;
    } | null;
    snapsolveWorkspace: {
      id: string;
      name: string;
      slug: string | null;
      plan: string | null;
    } | null;
  };
  message: string;
};

const SNAP_SOLVE_PLAN_NAMES: Record<string, string> = {
  free: "Flow",
  pro: "Pulse",
  team: "Core",
  business: "Orbit",
  flow: "Flow",
  pulse: "Pulse",
  core: "Core",
  orbit: "Orbit",
};

const getPlanInclusions = (plan?: string): MessageKey[] => {
  const p = (plan ?? "free").toLowerCase();
  switch (p) {
    case "pulse":
    case "pro":
      return [
        "billing.inclusions.pulse.comparisons",
        "billing.inclusions.pulse.followUps",
        "billing.inclusions.pulse.refreshes",
        "billing.inclusions.pulse.exports",
        "billing.inclusions.pulse.webSearches",
        "billing.inclusions.priorityQueue",
      ];
    case "core":
    case "team":
      return [
        "billing.inclusions.core.comparisons",
        "billing.inclusions.core.followUps",
        "billing.inclusions.core.refreshes",
        "billing.inclusions.core.exports",
        "billing.inclusions.core.webSearches",
        "billing.inclusions.priorityQueue",
      ];
    case "orbit":
    case "business":
      return [
        "billing.inclusions.orbit.comparisons",
        "billing.inclusions.orbit.followUps",
        "billing.inclusions.orbit.refreshes",
        "billing.inclusions.orbit.exports",
        "billing.inclusions.orbit.webSearches",
        "billing.inclusions.priorityQueue",
      ];
    default:
      return [
        "billing.inclusions.flow.comparisons",
        "billing.inclusions.flow.followUps",
        "billing.inclusions.flow.refreshes",
        "billing.inclusions.flow.exports",
        "billing.inclusions.flow.webSearches",
        "billing.inclusions.flow.citations",
        "billing.inclusions.flow.shareLinks",
      ];
  }
};

const BillingPage = () => {
  const t = useT();
  const containerRef = useRef<HTMLDivElement>(null);
  const [usage, setUsage] = useState<UsageStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);

  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tl = gsap.timeline({ defaults: { clearProps: "transform" } });
    tl.from(".bill-header", { y: -14, duration: 0.5, ease: "power3.out" })
      .from(".bill-card", { y: 14, stagger: 0.08, duration: 0.5, ease: "power3.out" }, "-=0.35")
      .from(".bill-sidebar", { x: 14, duration: 0.5, ease: "power3.out" }, "-=0.35");
  }, { scope: containerRef });

  const loadUsage = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await apiFetch(buildApiUrl("/api/usage"));
      if (!res.ok) throw new Error(t("billing.error.loadUsage"));
      const data = (await res.json()) as UsageStatus;
      setUsage(data);
    } catch (e) {
      setError(e instanceof Error ? localizeServerMessage(t, e.message) : t("billing.error.failedUsage"));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  const usageItems = [
    { key: "comparison", label: t("billing.usage.comparisons"), icon: GitCompareArrows, color: "text-orange-400" },
    { key: "followUp", label: t("billing.usage.followUps"), icon: MessageSquare, color: "text-blue-400" },
    { key: "refresh", label: t("billing.usage.refreshes"), icon: RefreshCw, color: "text-purple-400" },
    { key: "export", label: t("billing.usage.exports"), icon: Download, color: "text-emerald-400" },
    { key: "webSearch", label: t("billing.usage.webSearches"), icon: Globe, color: "text-sky-400" },
  ];

  const monthlyItems = [
    { key: "comparison" as const, label: t("billing.monthly.comparisons"), icon: GitCompareArrows, color: "text-orange-400" },
    { key: "webSearch" as const, label: t("billing.monthly.webSearches"), icon: Globe, color: "text-sky-400" },
  ];

  const manageSubscription = async () => {
    try {
      setPortalLoading(true);
      const response = await apiFetch(buildApiUrl("/api/billing/portal"), {
        method: "POST",
      });
      if (!response.ok) {
        const errorData = (await response.json()) as { error?: string };
        throw new Error(errorData.error ? localizeServerMessage(t, errorData.error) : t("billing.portal.unableToOpen"));
      }
      const data = (await response.json()) as { url?: string | null };
      if (!data.url) {
        throw new Error(t("billing.portal.noUrl"));
      }
      window.location.href = data.url;
    } catch (e) {
      toast.error(t("billing.portal.loadFailed"), {
        description: e instanceof Error ? localizeServerMessage(t, e.message) : t("billing.portal.envCheck"),
      });
    } finally {
      setPortalLoading(false);
    }
  };

  const currentPlanName = t("billing.plan.title", {
    plan: SNAP_SOLVE_PLAN_NAMES[usage?.plan ?? "free"] ?? "Flow",
  });
  const isSnapSolveManaged =
    usage?.subscription?.billingProvider === "snapsolve" ||
    usage?.subscription?.source.startsWith("snapsolve_");
  const isSnapSolveSourced = usage?.subscription?.source.startsWith("snapsolve_");

  return (
    <div ref={containerRef} className="space-y-8 max-w-6xl pb-[calc(2rem+env(safe-area-inset-bottom,0px))] overflow-x-clip">
      <div className="bill-header">
        <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">
          {t("billing.header.eyebrow")}
        </p>
        <h1 className="mt-3 font-serif text-4xl text-[#fdfbf7] tracking-tight">
          {t("billing.header.title")}
        </h1>
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-[#fdfbf7]/60">
          {t("billing.header.subtitle")}
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-8">
          {/* Current Plan */}
          <div className="bill-card rounded-sm border border-[#2a2a2a] bg-[#111] p-8 md:p-10">
            <div className="flex items-center gap-3 mb-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-emerald-500/10 border border-emerald-500/20">
                <Zap className="h-5 w-5 text-emerald-400" />
              </div>
              <div>
                <h2 className="font-serif text-2xl text-[#fdfbf7]">{currentPlanName}</h2>
                <p className="text-xs text-[#fdfbf7]/50">
                  {usage?.plan && usage.plan !== "free"
                    ? t("billing.plan.activeEntitlement")
                    : t("billing.plan.freeTier")}
                </p>
              </div>
            </div>

            {isLoading ? (
              <div className="space-y-4 animate-pulse">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-16 bg-[#1a1a1a] rounded-sm" />
                ))}
              </div>
            ) : error ? (
              <div role="alert" className="rounded-sm border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-200/90">
                <p className="font-semibold">{t("billing.error.unavailableTitle")}</p>
                <p className="mt-1 text-amber-200/70">
                  {t("billing.error.unavailableBody")}
                </p>
                <button
                  type="button"
                  onClick={() => void loadUsage()}
                  className="mt-3 inline-flex min-h-11 items-center rounded-sm border border-amber-400/30 px-4 text-[10px] font-bold uppercase tracking-widest text-amber-200 transition-colors hover:bg-amber-400/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  {t("billing.error.retry")}
                </button>
              </div>
            ) : usage ? (
              <div className="space-y-4">
                {(() => {
                  const cmp = usage.usage.comparison;
                  const cmpLimit = cmp?.limit ?? usage.limits?.comparisonsPerDay;
                  if (!cmp || typeof cmpLimit !== "number" || !Number.isFinite(cmpLimit) || cmpLimit <= 0) return null;
                  return (
                    <div className="flex justify-center pb-2">
                      <LiquidGauge
                        readOnly
                        value={Math.min(100, (cmp.used / cmpLimit) * 100)}
                        label={t("bill.gaugeLabel")}
                        total={cmpLimit}
                        unit={t("bill.gaugeUnit")}
                        warnAt={90}
                        wholeUnits
                      />
                    </div>
                  );
                })()}
                {usageItems.map((item) => {
                  const data = usage.usage[item.key];
                  if (!data) return null;

                  const fallbackLimits: Record<string, number | undefined> = {
                    comparison: usage.limits?.comparisonsPerDay,
                    followUp: usage.limits?.followUpsPerDay,
                    refresh: usage.limits?.refreshesPerDay,
                    export: usage.limits?.exportsPerDay,
                    watchlists: usage.limits?.watchlistsPerDay,
                    webSearch: usage.limits?.webSearchesPerDay,
                  };
                  const resolvedLimit = data.limit ?? fallbackLimits[item.key];
                  const numericLimit =
                    typeof resolvedLimit === "number" && Number.isFinite(resolvedLimit) && resolvedLimit > 0
                      ? resolvedLimit
                      : null;
                  const limitVal =
                    numericLimit !== null
                      ? numericLimit
                      : typeof resolvedLimit === "number" && Number.isFinite(resolvedLimit)
                        ? resolvedLimit
                        : "—";
                  const pct = numericLimit ? Math.min(100, (data.used / numericLimit) * 100) : 0;
                  const isAtLimit = data.remaining === 0;
                  const isNearLimit = !isAtLimit && numericLimit !== null && pct >= 80;

                  return (
                    <div key={item.key} className="rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] p-4">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <item.icon className={`h-4 w-4 ${item.color}`} />
                          <span className="text-sm text-[#fdfbf7]">{item.label}</span>
                        </div>
                        <span className={`text-xs font-bold uppercase tracking-widest ${isAtLimit ? "text-red-400" : isNearLimit ? "text-amber-400" : "text-[#fdfbf7]/50"}`}>
                          {data.used} / {limitVal}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#222] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${isAtLimit ? "bg-red-500" : isNearLimit ? "bg-amber-500" : "bg-emerald-500"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      {isAtLimit && (
                        <p className="mt-2 text-[10px] text-red-400 uppercase tracking-widest font-bold">
                          {t("billing.limit.dailyReached")}
                        </p>
                      )}
                    </div>
                  );
                })}

                {usage.monthly && Object.keys(usage.monthly).length > 0 && (
                  <div className="pt-2 space-y-4">
                    {monthlyItems.map((item) => {
                      const data = usage.monthly?.[item.key];
                      if (!data || typeof data.limit !== "number" || !Number.isFinite(data.limit)) return null;

                      const pct = data.limit > 0 ? Math.min(100, (data.used / data.limit) * 100) : 0;
                      const isAtLimit = data.remaining === 0;
                      const isNearLimit = !isAtLimit && pct >= 80;

                      return (
                        <div key={`monthly-${item.key}`} className="rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] p-4">
                          <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center gap-2">
                              <item.icon className={`h-4 w-4 ${item.color}`} />
                              <span className="text-sm text-[#fdfbf7]">{item.label}</span>
                              <span className="rounded-sm border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-[#fdfbf7]/50">
                                {t("billing.monthly.badge")}
                              </span>
                            </div>
                            <span
                              className={`text-xs font-bold uppercase tracking-widest ${isAtLimit ? "text-red-400" : isNearLimit ? "text-amber-400" : "text-[#fdfbf7]/50"}`}
                            >
                              {data.used} / {data.limit}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#222] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${isAtLimit ? "bg-red-500" : isNearLimit ? "bg-amber-500" : "bg-emerald-500"}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          {isAtLimit && (
                            <p className="mt-2 text-[10px] text-red-400 uppercase tracking-widest font-bold">
                              {t("billing.limit.monthlyReached")}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="mt-4 text-xs text-[#fdfbf7]/50 leading-relaxed">
                  {t("billing.usage.sharedNote")}
                </p>
              </div>
            ) : null}
          </div>
        </div>

        <div className="bill-sidebar lg:col-span-4 space-y-6 sticky top-24">
          {/* Plan Settings Card */}
          <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-8">
            <div className="flex items-center gap-3 mb-6">
              <AlertCircle className="h-5 w-5 text-[#fdfbf7]/70" />
              <h3 className="font-serif text-xl text-[#fdfbf7]">
                {usage?.plan && usage.plan !== "free" ? t("billing.sidebar.managePlan") : t("billing.sidebar.availablePlans")}
              </h3>
            </div>
            
            {usage?.plan && usage.plan !== "free" ? (
              <div className="space-y-4">
                <p className="text-sm text-[#fdfbf7]/60 leading-relaxed">
                  {t("billing.sidebar.manageDesc")}
                </p>
                {usage.subscription && (
                  <div className="rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] p-3 text-xs text-[#fdfbf7]/50">
                    <p className="font-bold uppercase tracking-widest text-[#fdfbf7]/70">
                      {isSnapSolveSourced ? t("billing.source.snapsolve") : t("billing.source.local")}
                    </p>
                    <p className="mt-1">
                      {t("billing.source.label", { source: usage.subscription.source.replace(/_/g, " ") })}
                    </p>
                    {usage.subscription.snapsolveWorkspace && (
                      <p className="mt-1">
                        {t("billing.source.workspace", { name: usage.subscription.snapsolveWorkspace.name })}
                      </p>
                    )}
                  </div>
                )}
                {isSnapSolveManaged ? (
                  <a
                    href={buildSnapSolveBillingUrl(undefined, { workspaceId: usage?.subscription?.snapsolveWorkspace?.id ?? null })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full flex min-h-11 items-center justify-center gap-2 rounded-sm bg-orange-700 px-4 py-3 text-[10px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-orange-600"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {t("billing.sidebar.manageInSnapSolve")}
                  </a>
                ) : (
                  <button
                    onClick={manageSubscription}
                    disabled={portalLoading}
                    className="w-full flex min-h-11 items-center justify-center gap-2 rounded-sm bg-orange-700 px-4 py-3 text-[10px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-orange-600 disabled:opacity-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {portalLoading ? t("billing.sidebar.opening") : t("billing.sidebar.customerPortal")}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-[#fdfbf7]/60 leading-relaxed">
                  {t("billing.sidebar.freeDesc")}
                </p>
                <a
                  href={buildSnapSolveBillingUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center justify-center gap-2 rounded-sm bg-[#fdfbf7] px-4 py-3 text-[10px] font-bold uppercase tracking-widest text-[#0a0a0a] transition-colors hover:bg-[#e0e0e0]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {t("billing.sidebar.openPlans")}
                </a>
              </div>
            )}
          </div>

          <NoRefundPolicyBanner compact />
          <ManageCancelControl
            compact
            workspaceId={usage?.subscription?.snapsolveWorkspace?.id ?? null}
          />

          {/* Plan Inclusion List */}
          <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-8">
            <h3 className="mb-6 font-serif text-xl text-[#fdfbf7]">
              {usage?.plan && usage.plan !== "free" ? t("billing.inclusions.paidTitle") : t("billing.inclusions.freeTitle")}
            </h3>
            <ul className="space-y-4">
              {getPlanInclusions(usage?.plan).map((featureKey) => (
                <li key={featureKey} className="flex items-start gap-3 text-sm text-[#fdfbf7]/70">
                  <CheckCircle2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${usage?.plan && usage.plan !== "free" ? "text-orange-500" : "text-emerald-500"}`}
                  />
                  <span>{t(featureKey)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="mt-12 pt-6 border-t border-[#1f1f1f] text-center text-xs text-[#fdfbf7]/60">
        <a href={brand.companyUrl} target="_blank" rel="noopener noreferrer" className="hover:text-orange-400 transition-colors">
          {t("billing.footer.madeBy")}
        </a>
      </div>
  <KeyboardSpacer />
    </div>
  );
};

export default BillingPage;
