/* eslint-disable react-refresh/only-export-components */
import React, { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import {
  fromDbPlan,
  getPlanEntitlements,
  isPaidPlan,
  type CanonicalPlan,
  type PaidCanonicalPlan,
  type PlanFeatureGate,
} from "@/lib/snapsolve-plans";
import { claimPlanCelebration } from "@/components/snapfamily/plan-celebration";
import type { SnapFamilyPlan } from "@/components/snapfamily/snapfamily-copy";
import { useI18n } from "@/i18n";

const UpgradeDrawer = lazy(() =>
  import("@/components/billing/UpgradeDrawer").then((m) => ({ default: m.UpgradeDrawer })),
);
const PlanChooserModal = lazy(() =>
  import("@/components/billing/PlanChooserModal").then((m) => ({ default: m.PlanChooserModal })),
);
const SnapFamilyWelcome = lazy(() => import("@/components/snapfamily/SnapFamilyWelcome"));

function LazyBillingOverlays({
  drawerState,
  onDrawerOpenChange,
  canonicalPlan,
  chooserOpen,
  dismissPlanChooser,
}: {
  drawerState: { open: boolean; feature: PlanFeatureGate; recommendedPlan: PaidCanonicalPlan };
  onDrawerOpenChange: (open: boolean) => void;
  canonicalPlan: CanonicalPlan;
  chooserOpen: boolean;
  dismissPlanChooser: () => void;
}) {
  const [drawerMounted, setDrawerMounted] = useState(drawerState.open);
  const [chooserMounted, setChooserMounted] = useState(chooserOpen);

  useEffect(() => {
    if (drawerState.open && !drawerMounted) setDrawerMounted(true);
  }, [drawerState.open, drawerMounted]);

  useEffect(() => {
    if (chooserOpen && !chooserMounted) setChooserMounted(true);
  }, [chooserOpen, chooserMounted]);

  return (
    <>
      {drawerMounted && (
        <Suspense fallback={null}>
          <UpgradeDrawer
            open={drawerState.open}
            onOpenChange={onDrawerOpenChange}
            feature={drawerState.feature}
            recommendedPlan={drawerState.recommendedPlan}
            currentPlan={canonicalPlan}
          />
        </Suspense>
      )}
      {chooserMounted && (
        <Suspense fallback={null}>
          <PlanChooserModal open={chooserOpen} onDismiss={dismissPlanChooser} />
        </Suspense>
      )}
    </>
  );
}

export type QuotaSnapshot = {
  used: number;
  limit: number;
  remaining: number;
  window: "monthly" | "daily";
};

export type BillingFeatures = {
  maxVisibleCitations: number | null;
  weightedSliders: boolean;
  exportsEnabled: boolean;
  priorityPipeline: boolean;
  teamFeatures: boolean;
  apiAccess: boolean;
  followUpPreviewTurns: number | null;
};

interface BillingContextValue {
  canonicalPlan: CanonicalPlan;
  isPaid: boolean;
  hasLoaded: boolean;
  usageLoaded: boolean;
  features: BillingFeatures;
  comparisonQuota: QuotaSnapshot;
  followUpQuota: QuotaSnapshot;
  openUpgradeDrawer: (opts?: { feature?: PlanFeatureGate; recommendedPlan?: PaidCanonicalPlan }) => void;
  closeUpgradeDrawer: () => void;
  openPlanChooser: () => void;
  dismissPlanChooser: () => void;
  refreshUsage: () => Promise<void>;
}

const BillingContext = createContext<BillingContextValue | undefined>(undefined);

export const PLAN_LIMIT_EVENT = "sideby:plan-limit-reached";

type UsageResponse = {
  plan?: string;
  canonicalPlan?: string;
  features?: Partial<BillingFeatures>;
  usage?: {
    comparison?: { used: number; limit: number; remaining: number };
    followUp?: { used: number; limit: number; remaining: number };
  };
  monthly?: {
    comparison?: { used: number; limit: number; remaining: number };
    followUp?: { used: number; limit: number; remaining: number };
  };
};

const chooserStorageKey = (userId: string) => `sideby.plan-chooser.seen:${userId}`;

export function BillingProvider({ children }: { children: React.ReactNode }) {
  const { user, session } = useAuth();
  const location = useLocation();
  const { lang } = useI18n();
  const [hasLoaded, setHasLoaded] = useState(false);
  const [usageLoaded, setUsageLoaded] = useState(false);
  const [canonicalPlan, setCanonicalPlan] = useState<CanonicalPlan>("flow");
  const [comparisonQuota, setComparisonQuota] = useState<QuotaSnapshot>({
    used: 0,
    limit: 1,
    remaining: 1,
    window: "monthly",
  });
  const [followUpQuota, setFollowUpQuota] = useState<QuotaSnapshot>({
    used: 0,
    limit: 1,
    remaining: 1,
    window: "monthly",
  });
  const [featureOverride, setFeatureOverride] = useState<Partial<BillingFeatures> | null>(null);

  const [drawerState, setDrawerState] = useState<{
    open: boolean;
    feature: PlanFeatureGate;
    recommendedPlan: PaidCanonicalPlan;
  }>({
    open: false,
    feature: "comparison",
    recommendedPlan: "pulse",
  });

  const [chooserOpen, setChooserOpen] = useState(false);
  const [celebratedPlan, setCelebratedPlan] = useState<SnapFamilyPlan | null>(null);

  const refreshUsage = useCallback(async () => {
    if (!session?.userId) {
      setCanonicalPlan("flow");
      setFeatureOverride(null);
      setComparisonQuota({ used: 0, limit: 1, remaining: 1, window: "monthly" });
      setFollowUpQuota({ used: 0, limit: 1, remaining: 1, window: "monthly" });
      setHasLoaded(false);
      setUsageLoaded(false);
      setCelebratedPlan(null);
      return;
    }

    try {
      const res = await apiFetch(buildApiUrl("/api/usage"), undefined, { retries: 0 });
      if (!res.ok) return;
      const data = (await res.json()) as UsageResponse;
      const nextPlan = fromDbPlan(data.canonicalPlan ?? data.plan);
      const ent = getPlanEntitlements(nextPlan);
      setCanonicalPlan(nextPlan);
      setFeatureOverride(data.features ?? null);
      // Only a plan the server just reported counts, so a failed request never gets here.
      if (claimPlanCelebration(session.userId, nextPlan)) {
        setChooserOpen(false);
        setDrawerState((prev) => ({ ...prev, open: false }));
        setCelebratedPlan(nextPlan);
      }

      const cmpMonthly = data.monthly?.comparison;
      const cmpDaily = data.usage?.comparison;
      if (nextPlan === "flow" && cmpMonthly) {
        setComparisonQuota({
          used: cmpMonthly.used,
          limit: cmpMonthly.limit,
          remaining: cmpMonthly.remaining,
          window: "monthly",
        });
      } else if (cmpDaily) {
        setComparisonQuota({
          used: cmpDaily.used,
          limit: cmpDaily.limit,
          remaining: cmpDaily.remaining,
          window: "daily",
        });
      } else {
        setComparisonQuota({
          used: 0,
          limit: ent.comparisonsPerMonth ?? ent.comparisonsPerDay,
          remaining: ent.comparisonsPerMonth ?? ent.comparisonsPerDay,
          window: nextPlan === "flow" ? "monthly" : "daily",
        });
      }

      const fuMonthly = data.monthly?.followUp;
      const fuDaily = data.usage?.followUp;
      if (nextPlan === "flow" && fuMonthly) {
        setFollowUpQuota({
          used: fuMonthly.used,
          limit: fuMonthly.limit,
          remaining: fuMonthly.remaining,
          window: "monthly",
        });
      } else if (fuDaily) {
        setFollowUpQuota({
          used: fuDaily.used,
          limit: fuDaily.limit,
          remaining: fuDaily.remaining,
          window: "daily",
        });
      } else {
        setFollowUpQuota({
          used: 0,
          limit: ent.followUpsPerMonth ?? ent.followUpsPerDay,
          remaining: ent.followUpsPerMonth ?? ent.followUpsPerDay,
          window: nextPlan === "flow" ? "monthly" : "daily",
        });
      }

      setHasLoaded(true);
      setUsageLoaded(true);
    } catch {
      // Keep safe Flow defaults when offline or unconfigured, but do not mark
      // server usage as loaded so quota displays stay honest (null/unknown).
      setHasLoaded(Boolean(session?.userId));
    }
  }, [session?.userId]);

  useEffect(() => {
    void refreshUsage();
  }, [refreshUsage]);

  // Show the post-login Plan Chooser once per account inside /app (never on public SEO routes).
  useEffect(() => {
    if (!hasLoaded || !user?.id || isPaidPlan(canonicalPlan)) return;
    if (!location.pathname.startsWith("/app")) return;
    try {
      if (localStorage.getItem(chooserStorageKey(user.id)) === "1") return;
      setChooserOpen(true);
    } catch {
      // Storage unavailable
    }
  }, [canonicalPlan, hasLoaded, location.pathname, user?.id]);

  // Listen for server-side 402 PLAN_LIMIT_REACHED events from apiFetch.
  useEffect(() => {
    const onPlanLimit = (event: Event) => {
      const detail = (event as CustomEvent<{ feature?: PlanFeatureGate; requiredPlan?: PaidCanonicalPlan }>).detail;
      setDrawerState({
        open: true,
        feature: detail?.feature ?? "comparison",
        recommendedPlan: detail?.requiredPlan ?? "pulse",
      });
    };
    window.addEventListener(PLAN_LIMIT_EVENT, onPlanLimit);
    return () => window.removeEventListener(PLAN_LIMIT_EVENT, onPlanLimit);
  }, []);

  const openUpgradeDrawer = useCallback(
    (opts?: { feature?: PlanFeatureGate; recommendedPlan?: PaidCanonicalPlan }) => {
      setDrawerState({
        open: true,
        feature: opts?.feature ?? "comparison",
        recommendedPlan: opts?.recommendedPlan ?? "pulse",
      });
    },
    [],
  );

  const closeUpgradeDrawer = useCallback(() => {
    setDrawerState((prev) => ({ ...prev, open: false }));
  }, []);

  const openPlanChooser = useCallback(() => setChooserOpen(true), []);

  const dismissPlanChooser = useCallback(() => {
    setChooserOpen(false);
    if (user?.id) {
      try {
        localStorage.setItem(chooserStorageKey(user.id), "1");
      } catch {
        // Ignore storage errors
      }
    }
  }, [user?.id]);

  const ent = getPlanEntitlements(canonicalPlan);
  const features = useMemo<BillingFeatures>(
    () => ({
      maxVisibleCitations: featureOverride?.maxVisibleCitations !== undefined
        ? featureOverride.maxVisibleCitations
        : ent.maxVisibleCitations,
      weightedSliders: featureOverride?.weightedSliders ?? ent.weightedSliders,
      exportsEnabled: featureOverride?.exportsEnabled ?? ent.exportsEnabled,
      priorityPipeline: featureOverride?.priorityPipeline ?? ent.priorityPipeline,
      teamFeatures: featureOverride?.teamFeatures ?? ent.teamFeatures,
      apiAccess: featureOverride?.apiAccess ?? ent.apiAccess,
      followUpPreviewTurns: featureOverride?.followUpPreviewTurns !== undefined
        ? featureOverride.followUpPreviewTurns
        : ent.id === "flow"
          ? (ent.followUpsPerMonth ?? 1)
          : null,
    }),
    [ent, featureOverride],
  );

  const value = useMemo<BillingContextValue>(
    () => ({
      canonicalPlan,
      isPaid: isPaidPlan(canonicalPlan),
      hasLoaded,
      usageLoaded,
      features,
      comparisonQuota,
      followUpQuota,
      openUpgradeDrawer,
      closeUpgradeDrawer,
      openPlanChooser,
      dismissPlanChooser,
      refreshUsage,
    }),
    [
      canonicalPlan,
      comparisonQuota,
      dismissPlanChooser,
      features,
      followUpQuota,
      hasLoaded,
      usageLoaded,
      openPlanChooser,
      openUpgradeDrawer,
      closeUpgradeDrawer,
      refreshUsage,
    ],
  );

  return (
    <BillingContext.Provider value={value}>
      {children}
      <LazyBillingOverlays
        drawerState={drawerState}
        onDrawerOpenChange={(open) => setDrawerState((prev) => ({ ...prev, open }))}
        canonicalPlan={canonicalPlan}
        chooserOpen={chooserOpen}
        dismissPlanChooser={dismissPlanChooser}
      />
      {celebratedPlan && (
        <Suspense fallback={null}>
          <SnapFamilyWelcome
            app="sideby"
            lang={lang}
            planId={celebratedPlan}
            onClose={() => setCelebratedPlan(null)}
          />
        </Suspense>
      )}
    </BillingContext.Provider>
  );
}

export function useOptionalBilling() {
  return useContext(BillingContext);
}

export function useBilling() {
  const ctx = useContext(BillingContext);
  if (!ctx) throw new Error("useBilling must be used within BillingProvider");
  return ctx;
}
