import { isMissingEvidenceStatement } from "@/lib/evidenceUtils";
import React, { useMemo, useState, useRef, useEffect } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { createScrollProgressRail, EASE, runGsapMotion } from "@/lib/motion";
import { CROSS_DEVICE_SYNC_EVENT, type ClientSyncEvent } from "@/hooks/useCrossDeviceSync";
import {
  ArrowLeft,
  Globe2,
  Loader2,
  LockKeyhole,
  RefreshCw,
  XCircle,
  AlertTriangle,
  Clock,
  GitCompare,
} from "@/components/icons";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { useEntityImageBackfill } from "@/hooks/useEntityImageBackfill";
import { buildApiUrl } from "@/config/env";
import { researchSteps } from "@/lib/comparisonUtils";
import { captureEvent } from "@/lib/posthog";
import { notifyResearchStarted } from "@/lib/background-research";
import { LANGS, useI18n } from "@/i18n";
import { useResultTranslation } from "@/hooks/useResultTranslation";
import HelpfulRating from "@/components/kokonutui/helpful-rating";
import { SmoothTab } from "@/components/kokonutui/smooth-tab";
import { useAuth } from "@/contexts/AuthContext";
import { completeFirstComparison, isFirstComparison as isStoredFirstComparison } from "@/lib/onboardingAttribution";
import {
  type ComparisonActivityStep,
  type ComparisonData,
  CategorySection,
  ComparisonHeader,
  DecisionIntelligencePanel,
  DecisionReceiptPanel,
  EvidenceGapPanel,
  FollowUpPanel,
  ResearchLoader,
  SourcesPanel,
  VerdictPanel,
  EntityFactPanel,
  ConsensusPanel,
  FeatureMatrixPanel,
  TableOfContents,
  RunTelemetryPanel,
  FeedbackPanel,
  DecisionMatrixPanel,
  WatchlistPanel,
  StickyDecisionBar,
  TeamNotesPanel,
} from "@/components/Comparison/ComparisonEngine";
import { VerdictReveal } from "@/components/Comparison/VerdictReveal";
import { SafePanel } from "@/components/SafePanel";
import { isAdaptiveCanvasEnabled, hasAdaptiveCanvasPreviewOptIn } from "@/lib/featureFlags";
import { FileText, Sparkles } from "@/components/icons";
import { TeamDecisionPanel } from "@/components/Studio/TeamDecisionPanel";
import { RelatedComparisonsPanel } from "@/components/Studio/RelatedComparisonsPanel";
import { AddToCollectionButton } from "@/components/Studio/AddToCollectionButton";

const RadarChartPanel = React.lazy(() =>
  import("@/components/Comparison/RadarChartPanel").then((m) => ({ default: m.RadarChartPanel })),
);
const VersionHistoryUI = React.lazy(() =>
  import("@/components/Comparison/VersionHistoryUI").then((m) => ({ default: m.VersionHistoryUI })),
);
const AdaptiveDecisionCanvas = React.lazy(() =>
  import("@/components/AdaptiveCanvas/AdaptiveDecisionCanvas").then((m) => ({ default: m.AdaptiveDecisionCanvas })),
);
const ResearchStudio = React.lazy(() =>
  import("@/components/Studio/ResearchStudio").then((m) => ({ default: m.ResearchStudio })),
);
const AiBenchmarkPanel = React.lazy(() =>
  import("@/components/Studio/AiBenchmarkPanel").then((m) => ({ default: m.AiBenchmarkPanel })),
);
const PriceAlertPanel = React.lazy(() =>
  import("@/components/Studio/PriceAlertPanel").then((m) => ({ default: m.PriceAlertPanel })),
);
import {
  canonicalMapToClassic,
  clampCanonicalWeights,
  classicMapToCanonical,
} from "@/lib/handoff-weights";
import type { ResearchDepth } from "@/lib/research";
import { EDGE_GUARD, ownsHorizontalGesture, swipeStep } from "@/lib/swipe";
import { CompareBoard } from "@/components/Comparison/compare/CompareBoard";
import { ResearchReceipt } from "@/components/Comparison/compare/ResearchReceipt";

type ComparisonJob = {
  id: string;
  status: "running" | "completed" | "failed";
  progress: number;
  activeStep: number;
  query: string;
  result: ComparisonData | null;
  visibility?: "private" | "team" | "public";
  publishEligibility?: { eligible: boolean; classification?: string; reasons: string[] };
  error?: string | null;
  failedStep?: string | null;
  activity?: ComparisonActivityStep[];
  sourcesFound?: number;
  factsExtracted?: number;
  dimensionsScored?: number;
  retryable?: boolean;
  createdAt?: string;
  depth?: ResearchDepth;
  stopped?: boolean;
  canStop?: boolean;
  liveSources?: Array<{ title: string; url: string }>;
};

type VersionChangeSummary = {
  diff?: {
    scores?: unknown[];
    facts?: { added?: unknown[]; removed?: unknown[] };
  };
  alert?: { message?: string } | null;
};

type ComparisonVersion = {
  id: string;
  versionNumber: number;
  changeSummary: VersionChangeSummary;
  createdAt: string;
};

const MOBILE_TABS = ["overview", "intelligence", "metadata"] as const;

const ComparisonDetailPage = () => {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [desktopChatHost, setDesktopChatHost] = useState<HTMLDivElement | null>(null);
  const [isChangingVisibility, setIsChangingVisibility] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isVersionsOpen, setIsVersionsOpen] = useState(false);
  const [viewedHistoricalResult, setViewedHistoricalResult] = useState<ComparisonData | null>(null);
  const [viewedHistoricalVersionNumber, setViewedHistoricalVersionNumber] = useState<number | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<(typeof MOBILE_TABS)[number]>("overview");
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : true,
  );
  const [useAdaptiveCanvas, setUseAdaptiveCanvas] = useState(() => isAdaptiveCanvasEnabled());
  const [canvasWeights, setCanvasWeights] = useState<Record<string, number>>({});
  const [classicWeights, setClassicWeights] = useState<Record<string, number>>({});
  const [isDecisionBarDismissed, setIsDecisionBarDismissed] = useState(false);
  const [syncPulseAt, setSyncPulseAt] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const readingRailRef = useRef<HTMLDivElement>(null);
  const syncPillRef = useRef<HTMLSpanElement>(null);
  const appliedHandoffKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(min-width: 1024px)");
    const onChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    setIsDesktop(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  const activeRecordKey = `${id}:${viewedHistoricalVersionNumber ?? "live"}`;
  const prevActiveRecordKeyRef = useRef(activeRecordKey);

  useEffect(() => {
    if (prevActiveRecordKeyRef.current !== activeRecordKey) {
      prevActiveRecordKeyRef.current = activeRecordKey;
      setCanvasWeights({});
      setClassicWeights({});
    }
  }, [activeRecordKey]);

  useEffect(() => {
    const state = location.state as { handoffWeights?: Record<string, number> } | null;
    if (!id || !state?.handoffWeights || Object.keys(state.handoffWeights).length === 0) return;
    if (appliedHandoffKeyRef.current === `${id}:${JSON.stringify(state.handoffWeights)}`) return;
    appliedHandoffKeyRef.current = `${id}:${JSON.stringify(state.handoffWeights)}`;

    // Canonical handoff wire format uses 0..5 (default 3) matching iOS WeightedScoring and Adaptive Canvas.
    const canonical = clampCanonicalWeights(state.handoffWeights);
    setCanvasWeights(canonical);
    setClassicWeights(canonicalMapToClassic(canonical));
    toast.info(t("handoff.weightsApplied"));
  }, [id, location.state, t]);

  useEffect(() => {
    if (!id || typeof window === "undefined") return;
    let hideTimer: number | undefined;
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<ClientSyncEvent[]>).detail;
      if (!Array.isArray(detail)) return;
      if (detail.some((item) => item.entityId === id)) {
        setSyncPulseAt(Date.now());
        if (hideTimer) window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => setSyncPulseAt(null), 5000);
      }
    };
    window.addEventListener(CROSS_DEVICE_SYNC_EVENT, onSync);
    return () => {
      window.removeEventListener(CROSS_DEVICE_SYNC_EVENT, onSync);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
  }, [id]);

  useGSAP(
    () =>
      runGsapMotion(() => {
        if (!syncPulseAt || !syncPillRef.current) return;
        gsap.fromTo(
          syncPillRef.current,
          { scale: 0.85, opacity: 0 },
          { scale: 1, opacity: 1, duration: 0.4, ease: EASE.pop, clearProps: "transform" },
        );
      }),
    { scope: containerRef, dependencies: [syncPulseAt] },
  );

  const handleCanvasWeightChange = (subject: string, weight: number) => {
    setCanvasWeights((prev) => ({ ...prev, [subject]: weight }));
  };

  const handleCanvasResetWeights = () => {
    const reset: Record<string, number> = {};
    if (result) {
      for (const d of result.dimensions) reset[d.subject] = 3;
    }
    setCanvasWeights(reset);
  };

  useEffect(() => {
    setIsDecisionBarDismissed(false);
  }, [id]);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    ScrollTrigger.refresh();
  }, [activeTab]);

  const comparisonQuery = useQuery({
    queryKey: ["app-comparison", id],
    queryFn: async () => {
      const res = await apiFetch(buildApiUrl(`/api/comparisons/${id}`));
      const contentType = res.headers.get("content-type");
      if (!res.ok || !contentType?.includes("application/json")) {
        throw new Error("Unable to load this comparison.");
      }
      return (await res.json()) as ComparisonJob;
    },
    enabled: Boolean(id),
    refetchInterval: (query) => {
      if (query.state.data?.status !== "running") return false;
      if (typeof document !== "undefined" && document.hidden) return false;
      const updateCount = query.state.dataUpdateCount ?? 0;
      const baseMs = updateCount < 5 ? 2500 : updateCount < 15 ? 4000 : 6000;
      const jitterMs = Math.floor(Math.random() * 600);
      return baseMs + jitterMs;
    },
    refetchOnWindowFocus: true,
    refetchOnReconnect: "always",
    staleTime: 1500,
  });

  const job = comparisonQuery.data;
  const refetchComparison = comparisonQuery.refetch;

  // Reconcile status immediately when returning to foreground from suspension/background
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && job?.status === "running") {
        void refetchComparison();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [job?.status, refetchComparison]);
  useEntityImageBackfill(id, job?.status === "completed" ? job.result : null, viewedHistoricalVersionNumber === undefined, () => void refetchComparison());
  const translation = useResultTranslation(id, job?.status === "completed" && !viewedHistoricalResult ? job.result : null);
  const result = viewedHistoricalResult || (job?.status === "completed" ? translation.displayed : job?.result);
  const isFirstFlow = searchParams.get("first") === "1" || isStoredFirstComparison(user?.id, id);
  const showCompletionBridge = Boolean(isFirstFlow && job?.status === "completed" && result);
  // Played in full only when the user watched this run finish, not when reopening an old result.
  const sawRunningRef = useRef(false);
  if (job?.status === "running") sawRunningRef.current = true;
  const watchedRunFinish = sawRunningRef.current;

  useEffect(() => {
    if (!showCompletionBridge || !id) return;
    completeFirstComparison(user?.id);
    captureEvent("first_comparison_flow_completed", { comparison_id: id });
    navigate(`/app/ecosystem?welcome=1&comparison=${encodeURIComponent(id)}`, { replace: true });
  }, [id, navigate, showCompletionBridge, user?.id]);
  const versionsQuery = useQuery({
    queryKey: ["comparison-versions", id],
    queryFn: async () => {
      const res = await apiFetch(buildApiUrl(`/api/comparisons/${id}/versions`));
      if (!res.ok) throw new Error("Unable to load comparison history.");
      const data = (await res.json()) as { versions: ComparisonVersion[] };
      return data.versions;
    },
    enabled: Boolean(id && job?.status === "completed"),
    staleTime: 30_000,
  });
  const latestRefreshChange = useMemo(() => {
    const versions = versionsQuery.data || [];
    if (versions.length < 2) return null;
    const latest = versions[versions.length - 1];
    const scores = latest.changeSummary?.diff?.scores?.length || 0;
    const addedFacts = latest.changeSummary?.diff?.facts?.added?.length || 0;
    const removedFacts = latest.changeSummary?.diff?.facts?.removed?.length || 0;
    if (scores === 0 && addedFacts === 0 && removedFacts === 0 && !latest.changeSummary?.alert) return null;
    return { versionNumber: latest.versionNumber, scores, addedFacts, removedFacts, alert: latest.changeSummary?.alert };
  }, [versionsQuery.data]);
  const latestActivityError = useMemo(() => {
    return job?.activity?.find((step) => step.status === "failed" && step.error)?.error ?? null;
  }, [job?.activity]);

  const entityFacts = useMemo(() => {
    if (!result) return { a: [] as { category: string }[], b: [] as { category: string }[] };

    const a = [];
    const b = [];

    for (const category of result.categories) {
      for (const fact of category.facts) {
        if (isMissingEvidenceStatement(fact.value)) continue;
        const enhancedFact = { ...fact, category: category.name };
        if (fact.entity === "a") {
          a.push(enhancedFact);
        } else if (fact.entity === "b") {
          b.push(enhancedFact);
        }
      }
    }

    return { a, b };
  }, [result]);

  const refresh = async () => {
    if (!id) return;
    try {
      setIsRefreshing(true);
      captureEvent("comparison_refresh_started", { comparison_id: id });
      const res = await apiFetch(buildApiUrl(`/api/comparisons/${id}/manage`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh" }),
      });
      if (!res.ok) {
        throw new Error(t("det.toast.refreshFail"));
      }
      await comparisonQuery.refetch();
      captureEvent("comparison_refresh_succeeded", { comparison_id: id });
      notifyResearchStarted();
      toast.success(t("det.toast.refreshed"), {
        description: t("det.toast.refreshedBody"),
      });
    } catch (refreshError) {
      captureEvent("comparison_refresh_failed", {
        comparison_id: id,
        error: refreshError instanceof Error ? refreshError.message : "unknown",
      });
      toast.error(t("det.toast.refreshFail"), {
        description: refreshError instanceof Error ? refreshError.message : t("det.toast.tryAgain"),
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const [isStopping, setIsStopping] = useState(false);
  const stopJob = async () => {
    if (!id) return;
    try {
      setIsStopping(true);
      const res = await apiFetch(buildApiUrl(`/api/comparisons/${id}/manage`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stop" }),
      });
      if (!res.ok) throw new Error(t("exp.run.stopFail"));
      captureEvent("comparison_stopped_frontend", { comparison_id: id });
      await comparisonQuery.refetch();
    } catch (stopError) {
      toast.error(t("exp.run.stopFail"), {
        description: stopError instanceof Error ? stopError.message : t("det.toast.tryAgain"),
      });
    } finally {
      setIsStopping(false);
    }
  };

  const retryJob = async () => {
    if (!id) return;
    try {
      setIsRetrying(true);
      captureEvent("comparison_retry_started", { comparison_id: id });
      const res = await apiFetch(buildApiUrl(`/api/comparisons/${id}/manage`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry" }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || "Unable to retry this comparison.");
      }
      await comparisonQuery.refetch();
      captureEvent("comparison_retry_succeeded", { comparison_id: id });
      notifyResearchStarted();
      toast.success(t("det.toast.restarted"), {
        description: t("det.toast.restartedBody"),
      });
    } catch (retryError) {
      captureEvent("comparison_retry_failed", {
        comparison_id: id,
        error: retryError instanceof Error ? retryError.message : "unknown",
      });
      toast.error(t("det.toast.restartFail"), {
        description: retryError instanceof Error ? retryError.message : t("det.toast.tryAgain"),
      });
    } finally {
      setIsRetrying(false);
    }
  };

  const toggleVisibility = async () => {
    if (!id || !job) return;
    const nextAction = job.visibility === "public" ? "unpublish" : "publish";

    try {
      setIsChangingVisibility(true);
      captureEvent(`comparison_${nextAction}_started`, { comparison_id: id });
      const res = await apiFetch(buildApiUrl(`/api/comparisons/${id}/visibility`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: nextAction }),
      });
      if (!res.ok) {
        throw new Error(
          nextAction === "publish"
            ? t("det.toast.publishFailErr")
            : t("det.toast.privateFailErr"),
        );
      }
      await comparisonQuery.refetch();
      captureEvent(`comparison_${nextAction}_succeeded`, { comparison_id: id });
      toast.success(
        nextAction === "publish" ? t("det.toast.published") : t("det.toast.madePrivate"),
        {
          description:
            nextAction === "publish"
              ? t("det.toast.publishedBody")
              : t("det.toast.privateBody"),
        },
      );
    } catch (visibilityError) {
      captureEvent(`comparison_${nextAction}_failed`, {
        comparison_id: id,
        error: visibilityError instanceof Error ? visibilityError.message : "unknown",
      });
      toast.error(
        nextAction === "publish" ? t("det.toast.publishFail") : t("det.toast.privateFail"),
        {
          description: visibilityError instanceof Error ? visibilityError.message : t("det.toast.tryAgain"),
        }
      );
    } finally {
      setIsChangingVisibility(false);
    }
  };

  useEffect(() => {
    if (!job) return;
    captureEvent("comparison_viewed", {
      comparison_id: job.id,
      status: job.status,
      has_result: Boolean(job.result),
    });
    if (job.status === "failed") {
      captureEvent("comparison_failed_viewed", {
        comparison_id: job.id,
        failed_step: job.failedStep,
        error: job.error,
        retryable: job.retryable,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id, job?.status]);

  useGSAP(() => {
    if (comparisonQuery.isLoading || !result) return;
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const tl = gsap.timeline({ defaults: { clearProps: "transform" } });
      const actions = gsap.utils.toArray(".wb-actions");
      const grid = gsap.utils.toArray(".wb-grid");
      tl.from(".wb-header", { y: -10, duration: 0.35, ease: "power3.out" });
      if (actions.length) {
        tl.from(actions, { x: 10, duration: 0.35, ease: "power3.out" }, "-=0.25");
      }
      if (grid.length) {
        tl.from(grid, { y: 12, duration: 0.4, ease: "expo.out" }, "-=0.25");
      }
    });

    return () => mm.revert();
  }, { scope: containerRef, dependencies: [comparisonQuery.isLoading, result] });

  useGSAP(
    () =>
      runGsapMotion(() => {
        if (job?.status !== "completed" || !result || !readingRailRef.current || !containerRef.current) return;
        createScrollProgressRail(readingRailRef.current, containerRef.current);
      }),
    { scope: containerRef, dependencies: [job?.status, result, activeTab, useAdaptiveCanvas] },
  );

  const activeHandoffWeights = useAdaptiveCanvas
    ? clampCanonicalWeights(canvasWeights)
    : Object.keys(classicWeights).length > 0
      ? classicMapToCanonical(classicWeights)
      : clampCanonicalWeights(canvasWeights);

  const renderWorkbenchGrid = (resultData: ComparisonData, activityData?: ComparisonActivityStep[]) => {
    return (
      <div className="space-y-6 sm:space-y-8">
        {hasAdaptiveCanvasPreviewOptIn() && !useAdaptiveCanvas && (
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] p-3 px-4">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                {t("det.preview.badge")}
              </span>
              <span className="text-xs text-white/50 hidden sm:inline">
                {t("det.preview.body")}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setUseAdaptiveCanvas(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/30 bg-orange-500/10 px-3 py-1 text-xs font-semibold text-orange-300 hover:bg-orange-500/20 transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t("det.preview.button")}
            </button>
          </div>
        )}
        {/* Tab Selector on Mobile */}
        <div className="sticky top-[calc(72px+env(safe-area-inset-top,0px))] z-30 w-full lg:hidden">
          <SmoothTab
            ariaLabel={t("det.tabs.aria")}
            layoutId="comparison-detail-mobile-tabs"
            variant="pill"
            mobileGridCols={3}
            desktopLayout="grid"
            value={activeTab}
            onValueChange={setActiveTab}
            items={[
              {
                id: "overview",
                label: t("det.tabs.overview"),
                shortLabel: t("det.tabs.overview"),
                tabId: "comparison-tab-overview",
                controlsId: "comparison-panel-overview",
              },
              {
                id: "intelligence",
                label: t("det.tabs.matrix"),
                shortLabel: t("det.tabs.matrixShort"),
                tabId: "comparison-tab-intelligence",
                controlsId: "comparison-panel-intelligence",
              },
              {
                id: "metadata",
                label: t("det.tabs.sources"),
                shortLabel: t("det.tabs.sourcesShort"),
                tabId: "comparison-tab-metadata",
                controlsId: "comparison-panel-metadata",
              },
            ]}
          />
        </div>

        {!isDesktop && <button id="follow-up-trigger" type="button" aria-haspopup="dialog" aria-expanded={chatOpen} onClick={() => setChatOpen(true)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-orange-400/30 bg-orange-500/10 px-4 py-3 text-sm font-medium text-orange-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"><Sparkles className="h-4 w-4" />{t("fu.open")}</button>}

        {/* Desktop Grid Layout — mounted exclusively at >= 1024px to prevent duplicate API calls and #id collisions */}
        {isDesktop ? (
        <div className="grid grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_400px] gap-6 xl:gap-8 items-start wb-grid">
          <div className="min-w-0 space-y-10">
            <ComparisonHeader
              result={resultData}
              onRefresh={() => void refresh()}
              comparisonId={job!.id}
              isPublic={job?.visibility === "public"}
              publishReasons={job?.publishEligibility && !job.publishEligibility.eligible ? job.publishEligibility.reasons : undefined}
              publishClassification={job?.publishEligibility?.classification ?? undefined}
              allowMobileHandoff
              handoffWeights={activeHandoffWeights}
            >
              <VerdictReveal result={resultData} cinematic={watchedRunFinish} />
            </ComparisonHeader>
            <SafePanel panelName="Head to head" resetKey={activeRecordKey}>
              <CompareBoard key={job!.id} result={resultData} comparisonId={job!.id} weights={classicWeights} onWeightsChange={setClassicWeights} />
            </SafePanel>
            <SafePanel panelName="Research receipt" resetKey={activeRecordKey}>
              <ResearchReceipt stats={resultData.stats} sources={resultData.sources} />
            </SafePanel>
            <SafePanel panelName="AI benchmarks" resetKey={activeRecordKey}>
              <React.Suspense fallback={<div className="min-h-[120px]" aria-hidden="true" />}>
                <AiBenchmarkPanel comparisonId={job!.id} result={viewedHistoricalResult ?? job!.result ?? resultData} historical={viewedHistoricalVersionNumber !== undefined} />
              </React.Suspense>
            </SafePanel>
            <DecisionIntelligencePanel
              result={resultData}
              activity={activityData}
              comparisonId={job!.id}
              weights={classicWeights}
              onWeightsChange={setClassicWeights}
            />
            <EvidenceGapPanel result={resultData} comparisonId={job!.id} />
            <SafePanel panelName="Research studio" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
              <React.Suspense fallback={<div className="min-h-[120px]" aria-hidden="true" />}>
                <ResearchStudio comparisonId={job!.id} result={resultData} canCollaborate={viewedHistoricalVersionNumber === undefined} />
              </React.Suspense>
            </SafePanel>
            <SafePanel panelName="Score chart" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
              <React.Suspense fallback={<div className="min-h-[280px] rounded-2xl border border-white/10 bg-white/[0.02]" aria-hidden="true" />}>
                <RadarChartPanel result={resultData} />
              </React.Suspense>
            </SafePanel>
            <SafePanel panelName="Consensus view" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
              <ConsensusPanel result={resultData} />
            </SafePanel>
            <SafePanel panelName="Feature matrix" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
              <FeatureMatrixPanel result={resultData} />
            </SafePanel>
            <SafePanel panelName="Decision matrix" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
              <DecisionMatrixPanel result={resultData} comparisonId={job!.id} />
            </SafePanel>
            <div className="space-y-10">
              {resultData.categories.map((category, index) => (
                <CategorySection
                  key={category.name}
                  category={category}
                  entities={resultData.entities}
                  index={index}
                />
              ))}
            </div>
          </div>
          
          <aside className="min-w-0 space-y-6 sticky top-28 self-start pb-8 h-[calc(100vh-8rem)] overflow-y-auto no-scrollbar">
            <div ref={setDesktopChatHost} />
            <TableOfContents result={resultData} />
            <VerdictPanel result={resultData} />
            <DecisionReceiptPanel
              result={resultData}
              comparisonId={job!.id}
              version={viewedHistoricalVersionNumber !== undefined ? (versionsQuery.data?.find((v) => v.versionNumber === viewedHistoricalVersionNumber) ?? null) : null}
              versionNumber={viewedHistoricalVersionNumber}
              isHistorical={viewedHistoricalVersionNumber !== undefined}
            />
            <SafePanel panelName="Watchlist" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
              <WatchlistPanel result={resultData} comparisonId={job!.id} />
            </SafePanel>
            <SafePanel panelName="Team notes" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
              <TeamNotesPanel comparisonId={job!.id} />
            </SafePanel>
            {viewedHistoricalVersionNumber === undefined && (
              <>
                <SafePanel panelName="Team decision" resetKey={job!.id}>
                  <TeamDecisionPanel comparisonId={job!.id} names={{ a: resultData.entities.a.name, b: resultData.entities.b.name }} />
                </SafePanel>
                <SafePanel panelName="Price alerts" resetKey={job!.id}>
                  <React.Suspense fallback={<div className="min-h-[120px]" aria-hidden="true" />}>
                    <PriceAlertPanel comparisonId={job!.id} result={resultData} />
                  </React.Suspense>
                </SafePanel>
              </>
            )}
            <SafePanel panelName="Related comparisons" resetKey={job!.id}>
              <RelatedComparisonsPanel comparisonId={job!.id} result={viewedHistoricalResult ?? job!.result ?? resultData} />
            </SafePanel>
            <EntityFactPanel result={resultData} facts={entityFacts} />
            <SourcesPanel sources={resultData.sources} />
            <SafePanel panelName="Telemetry" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
              <RunTelemetryPanel result={resultData} />
            </SafePanel>
            <FeedbackPanel />
          </aside>
        </div>
        ) : (
        /* Mobile Tab-based Layout — mounted exclusively below 1024px */
        <div
          className="space-y-6 pb-28 sm:space-y-8"
          onTouchStart={(event) => {
            const touch = event.touches[0];
            const fromEdge = touch.clientX < EDGE_GUARD || touch.clientX > window.innerWidth - EDGE_GUARD;
            swipeStart.current =
              event.touches.length > 1 || fromEdge || ownsHorizontalGesture(event.target, event.currentTarget)
                ? null
                : { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(event) => {
            const start = swipeStart.current;
            swipeStart.current = null;
            if (!start) return;
            const touch = event.changedTouches[0];
            const step = swipeStep(touch.clientX - start.x, touch.clientY - start.y);
            const next = MOBILE_TABS[MOBILE_TABS.indexOf(activeTab) + step];
            if (step !== 0 && next) setActiveTab(next);
          }}
        >
          {activeTab === "overview" && (
            <div id="comparison-panel-overview" role="tabpanel" aria-labelledby="comparison-tab-overview" className="space-y-6 animate-fadeIn sm:space-y-8">
              <ComparisonHeader
                result={resultData}
                onRefresh={() => void refresh()}
                comparisonId={job!.id}
                isPublic={job?.visibility === "public"}
                publishReasons={job?.publishEligibility && !job.publishEligibility.eligible ? job.publishEligibility.reasons : undefined}
                publishClassification={job?.publishEligibility?.classification ?? undefined}
                allowMobileHandoff
                handoffWeights={activeHandoffWeights}
              >
                <VerdictReveal result={resultData} cinematic={watchedRunFinish} />
              </ComparisonHeader>
              <SafePanel panelName="Head to head" resetKey={activeRecordKey}>
                <CompareBoard key={job!.id} result={resultData} comparisonId={job!.id} weights={classicWeights} onWeightsChange={setClassicWeights} />
              </SafePanel>
              <VerdictPanel result={resultData} />
              <SafePanel panelName="Research receipt" resetKey={activeRecordKey}>
                <ResearchReceipt stats={resultData.stats} sources={resultData.sources} />
              </SafePanel>
              <SafePanel panelName="AI benchmarks" resetKey={activeRecordKey}>
                <React.Suspense fallback={<div className="min-h-[120px]" aria-hidden="true" />}>
                  <AiBenchmarkPanel comparisonId={job!.id} result={viewedHistoricalResult ?? job!.result ?? resultData} historical={viewedHistoricalVersionNumber !== undefined} />
                </React.Suspense>
              </SafePanel>
              <DecisionReceiptPanel
                result={resultData}
                comparisonId={job!.id}
                version={viewedHistoricalVersionNumber !== undefined ? (versionsQuery.data?.find((v) => v.versionNumber === viewedHistoricalVersionNumber) ?? null) : null}
                versionNumber={viewedHistoricalVersionNumber}
                isHistorical={viewedHistoricalVersionNumber !== undefined}
              />
              <SafePanel panelName="Score chart" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
                <React.Suspense fallback={<div className="min-h-[280px] rounded-2xl border border-white/10 bg-white/[0.02]" aria-hidden="true" />}>
                  <RadarChartPanel result={resultData} />
                </React.Suspense>
              </SafePanel>
              <SafePanel panelName="Consensus view" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
                <ConsensusPanel result={resultData} />
              </SafePanel>
              <SafePanel panelName="Watchlist" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
                <WatchlistPanel result={resultData} comparisonId={job!.id} />
              </SafePanel>
              <SafePanel panelName="Team notes" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
                <TeamNotesPanel comparisonId={job!.id} />
              </SafePanel>
              {viewedHistoricalVersionNumber === undefined && (
                <>
                  <SafePanel panelName="Team decision" resetKey={job!.id}>
                    <TeamDecisionPanel comparisonId={job!.id} names={{ a: resultData.entities.a.name, b: resultData.entities.b.name }} />
                  </SafePanel>
                  <SafePanel panelName="Price alerts" resetKey={job!.id}>
                    <React.Suspense fallback={<div className="min-h-[120px]" aria-hidden="true" />}>
                    <PriceAlertPanel comparisonId={job!.id} result={resultData} />
                  </React.Suspense>
                  </SafePanel>
                </>
              )}
            </div>
          )}

          {activeTab === "intelligence" && (
            <div id="comparison-panel-intelligence" role="tabpanel" aria-labelledby="comparison-tab-intelligence" className="space-y-6 animate-fadeIn sm:space-y-8">
              <DecisionIntelligencePanel
                result={resultData}
                activity={activityData}
                comparisonId={job!.id}
                weights={classicWeights}
                onWeightsChange={setClassicWeights}
              />
              <EvidenceGapPanel result={resultData} comparisonId={job!.id} />
              <SafePanel panelName="Research studio" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
                <React.Suspense fallback={<div className="min-h-[120px]" aria-hidden="true" />}>
                  <ResearchStudio comparisonId={job!.id} result={resultData} canCollaborate={viewedHistoricalVersionNumber === undefined} />
                </React.Suspense>
              </SafePanel>
              <SafePanel panelName="Feature matrix" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
                <FeatureMatrixPanel result={resultData} />
              </SafePanel>
              <SafePanel panelName="Decision matrix" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
                <DecisionMatrixPanel result={resultData} comparisonId={job!.id} />
              </SafePanel>
              <div className="space-y-6">
                {resultData.categories.map((category, index) => (
                  <CategorySection
                    key={category.name}
                    category={category}
                    entities={resultData.entities}
                    index={index}
                  />
                ))}
              </div>
            </div>
          )}

          {activeTab === "metadata" && (
            <div id="comparison-panel-metadata" role="tabpanel" aria-labelledby="comparison-tab-metadata" className="space-y-6 animate-fadeIn sm:space-y-8">
              <EntityFactPanel result={resultData} facts={entityFacts} />
              <SourcesPanel sources={resultData.sources} />
              <SafePanel panelName="Related comparisons" resetKey={job!.id}>
                <RelatedComparisonsPanel comparisonId={job!.id} result={viewedHistoricalResult ?? job!.result ?? resultData} />
              </SafePanel>
              <SafePanel panelName="Telemetry" resetKey={`${job!.id}:${viewedHistoricalVersionNumber ?? "live"}`}>
                <RunTelemetryPanel result={resultData} />
              </SafePanel>
              <FeedbackPanel />
            </div>
          )}
        </div>
        )}
      </div>
    );
  };

  return (
    <div ref={containerRef} className="relative space-y-6 sm:space-y-8">
      {job?.status === "completed" && result && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-0 right-0 top-0 z-[55] h-[2px] bg-white/[0.04]"
        >
          <div
            ref={readingRailRef}
            className="h-full w-full origin-left scale-x-0 bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-300"
          />
        </div>
      )}
      <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
        <div className="wb-header">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/app/comparisons"
              className="inline-flex min-h-10 items-center gap-2 rounded-lg text-[11px] font-semibold text-white/70 transition-colors hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("det.back")}
            </Link>
            {syncPulseAt && (
              <span
                ref={syncPillRef}
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-emerald-300"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {t("handoff.syncBadge")}
              </span>
            )}
          </div>
          <h1 className="mt-2 font-serif text-3xl tracking-tight text-[#fffaf1] sm:text-4xl">
            {t("det.title")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-white/70">
            {t("det.lede")}
          </p>
        </div>

        {result && job && (
          <div className="wb-actions grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <button
              type="button"
              onClick={() => void toggleVisibility()}
              disabled={isChangingVisibility}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-4 text-[10px] font-bold uppercase tracking-wider text-white/70 transition-colors hover:border-orange-500/30 hover:text-orange-300 disabled:opacity-50"
            >
              {job.visibility === "public" ? (
                <LockKeyhole className="h-4 w-4" />
              ) : (
                <Globe2 className="h-4 w-4" />
              )}
              {isChangingVisibility
                ? t("det.updating")
                : job.visibility === "public"
                  ? t("det.makePrivate")
                  : t("det.publish")}
            </button>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={isRefreshing}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 text-[10px] font-bold uppercase tracking-wider text-black transition hover:brightness-110 disabled:opacity-50"
            >
              {isRefreshing ? t("det.refreshing") : t("det.refreshFacts")}
            </button>
            <button
              type="button"
              onClick={() => setIsVersionsOpen(true)}
              className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-4 text-[10px] font-bold uppercase tracking-wider text-white/70 transition-colors hover:border-orange-500/30 hover:text-orange-300 sm:col-auto"
            >
              <Clock className="h-4 w-4" />
              {t("det.history")}
            </button>
            {job.status === "completed" && (
              <>
                <AddToCollectionButton comparisonId={job.id} className="min-h-11 text-[10px] font-bold uppercase tracking-wider" />
                {viewedHistoricalVersionNumber === undefined && <Link
                  to={`/app/comparisons/${job.id}/report`}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-4 text-[10px] font-bold uppercase tracking-wider text-white/70 transition-colors hover:border-yellow-400/30 hover:text-yellow-200"
                >
                  <FileText className="h-4 w-4" />
                  {t("st.report.open")}
                </Link>}
              </>
            )}
          </div>
        )}
      </div>

      {translation.supported && job?.status === "completed" && job.result && !viewedHistoricalResult && (
        <>
          {translation.status === "loading" && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none fixed inset-x-4 top-20 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-sky-400/30 bg-[#0d1117]/95 px-4 py-3 shadow-[0_18px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl animate-in fade-in slide-in-from-top-2 duration-200"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-400/25 bg-sky-400/10">
                <Loader2 className="h-4 w-4 animate-spin text-sky-300" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#fdfbf7]">
                  {t("tr.loading")}
                </p>
                <p className="mt-0.5 text-[11px] text-sky-200/70">
                  {LANGS.find((item) => item.code === translation.lang)?.label ?? translation.lang}
                </p>
              </div>
            </div>
          )}
          <div role="status" aria-live="polite" className="flex flex-col gap-3 rounded-2xl border border-sky-400/20 bg-sky-400/[0.05] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <Globe2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
              <p className="min-w-0 text-xs leading-5 text-white/65">
                {translation.status === "loading"
                  ? t("tr.loading")
                  : translation.status === "error"
                    ? t("tr.error")
                    : translation.status === "limit"
                      ? t("tr.limit")
                      : translation.isTranslated
                        ? t("tr.showing")
                        : t("tr.note")}
              </p>
            </div>
            {translation.status === "loading" ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-300" aria-hidden="true" />
            ) : translation.isTranslated ? (
              <button type="button" onClick={translation.disable} className="min-h-11 shrink-0 rounded-xl border border-white/10 px-4 text-[10px] font-bold uppercase tracking-wider text-white/75 transition-colors hover:bg-white/[0.06]">
                {t("tr.original")}
              </button>
            ) : translation.status === "error" || translation.status === "limit" ? (
              <button type="button" onClick={translation.retry} className="min-h-11 shrink-0 rounded-xl border border-white/10 px-4 text-[10px] font-bold uppercase tracking-wider text-white/75 transition-colors hover:bg-white/[0.06]">
                {t("tr.retry")}
              </button>
            ) : (
              <button type="button" onClick={translation.enable} className="min-h-11 shrink-0 rounded-xl border border-sky-300/30 bg-sky-400/10 px-4 text-[10px] font-bold uppercase tracking-wider text-sky-200 transition-colors hover:bg-sky-400/20">
                {t("tr.show", { language: LANGS.find((item) => item.code === translation.lang)?.label ?? translation.lang })}
              </button>
            )}
          </div>
        </>
      )}

      {viewedHistoricalResult && viewedHistoricalVersionNumber && (
        <div className="rounded-3xl border border-orange-500/30 bg-orange-500/5 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-orange-400 shrink-0" />
            <div>
              <p className="text-sm font-bold text-white">{t("det.historicalTitle", { version: viewedHistoricalVersionNumber })}</p>
              <p className="text-xs text-white/55">{t("det.historicalBody")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setViewedHistoricalResult(null);
              setViewedHistoricalVersionNumber(undefined);
            }}
            className="rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-2 text-xs font-bold uppercase tracking-wider text-orange-400 hover:bg-orange-500/20 transition-colors"
          >
            {t("det.returnLatest")}
          </button>
        </div>
      )}

      {!viewedHistoricalResult && latestRefreshChange && (
        <button
          type="button"
          onClick={() => setIsVersionsOpen(true)}
          className="flex w-full items-start gap-3 rounded-3xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-left transition-colors hover:border-emerald-400/45 hover:bg-emerald-500/10"
        >
          <GitCompare className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
          <span>
            <span className="block text-sm font-bold text-white">{t("det.changedTitle")}</span>
            <span className="mt-1 block text-xs leading-relaxed text-white/60">
              {t("det.changedBody", { version: latestRefreshChange.versionNumber, scores: latestRefreshChange.scores, added: latestRefreshChange.addedFacts, removed: latestRefreshChange.removedFacts })}
              {latestRefreshChange.alert?.message ? ` ${latestRefreshChange.alert.message}` : ""}
            </span>
          </span>
        </button>
      )}

      {comparisonQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-[28px] border border-white/10 bg-black/30 py-24">
          <div className="text-center">
            <Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin text-orange-500/60" />
            <p className="text-sm text-white/45">{t("det.loading")}</p>
          </div>
        </div>
      ) : comparisonQuery.error || !job ? (
        <div className="rounded-[28px] border border-amber-400/25 bg-amber-400/10 p-8">
          <h2 className="text-xl font-bold text-white">{t("det.unavailable")}</h2>
          <p className="mt-2 text-sm text-amber-100/80">
            {comparisonQuery.error instanceof Error
              ? comparisonQuery.error.message
              : t("det.couldNotLoad")}
          </p>
          <button
            type="button"
            onClick={() => void comparisonQuery.refetch()}
            className="mt-5 rounded-full border border-amber-300/30 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-100 transition-colors hover:bg-amber-300/10"
          >
            {t("det.retry")}
          </button>
        </div>
      ) : job.status === "failed" && job.stopped ? (
        <div className="rounded-[28px] border border-white/10 bg-white/[0.03] p-6 sm:p-8">
          <h2 className="text-xl font-bold text-white">{t("exp.run.stopped")}</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-white/60">{t("exp.run.stoppedBody")}</p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {job.retryable !== false && (
              <button type="button" onClick={() => void retryJob()} disabled={isRetrying} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-orange-400 px-5 text-xs font-bold uppercase tracking-[0.18em] text-black disabled:opacity-50">
                {isRetrying ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                {t("exp.run.resume")}
              </button>
            )}
            <Link to="/app/comparisons" className="inline-flex min-h-11 items-center rounded-full border border-white/10 px-5 text-xs font-semibold uppercase tracking-[0.2em] text-white/60 hover:bg-white/5">
              {t("det.newComparison")}
            </Link>
          </div>
        </div>
      ) : job.status === "failed" ? (
        <div className="space-y-6">
          {/* Error banner */}
          <div className="rounded-[28px] border border-red-400/20 bg-red-400/10 p-8">
            <div className="flex items-center gap-3 mb-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-red-300">
                <XCircle className="h-3 w-3" />
                {t("det.failedBadge")}
              </span>
              {job.failedStep && (
                <span className="text-[10px] font-bold uppercase tracking-widest text-red-300/60">
                  {t("det.failedAt", { step: job.failedStep })}
                </span>
              )}
            </div>
            <h2 className="text-xl font-bold text-white">{t("det.failedTitle")}</h2>
            <p className="mt-2 text-sm text-red-100/75">
              {job.error || latestActivityError || t("det.failedDefault")}
            </p>
            {latestActivityError && latestActivityError !== job.error && (
              <p className="mt-3 rounded-2xl border border-red-300/15 bg-black/20 p-3 font-mono text-xs leading-relaxed text-red-100/65">
                {latestActivityError}
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {job.retryable !== false && (
                <button
                  type="button"
                  onClick={() => void retryJob()}
                  disabled={isRetrying}
                  className="inline-flex items-center gap-2 rounded-full border border-red-200/30 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-red-100 transition-colors hover:bg-red-200/10 disabled:opacity-50"
                >
                  {isRetrying ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      {t("det.restarting")}
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3 w-3" />
                      {t("det.retryResearch")}
                    </>
                  )}
                </button>
              )}
              <Link
                to="/app/comparisons"
                className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/60 transition-colors hover:bg-white/5"
              >
                {t("det.newComparison")}
              </Link>
            </div>
          </div>

          {/* Partial result fallback */}
          {result && (
            <div className="rounded-[28px] border border-amber-500/20 bg-amber-500/5 p-6">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-amber-400 font-bold uppercase tracking-widest mb-1">
                    {t("det.partialTitle")}
                  </p>
                  <p className="text-sm text-amber-100/70">
                    {t("det.partialBody")}
                  </p>
                </div>
              </div>
            </div>
          )}

          {result && renderWorkbenchGrid(result, job.activity)}
        </div>
      ) : job.status === "running" || !result ? (
        <ResearchLoader
          query={job.query}
          progress={job.progress}
          activeStep={job.activeStep}
          steps={researchSteps}
          activity={job.activity}
          sourcesFound={job.sourcesFound}
          factsExtracted={job.factsExtracted}
          dimensionsScored={job.dimensionsScored}
          startedAt={job.result ? undefined : job.createdAt}
          depth={job.depth}
          liveSources={job.liveSources}
          userId={user?.id}
          onStop={job.canStop ? () => void stopJob() : undefined}
          isStopping={isStopping}
        />
      ) : useAdaptiveCanvas && result && job.status === "completed" ? (
        <><SafePanel
          panelName="Adaptive Decision Canvas"
          resetKey={activeRecordKey}
          fallback={
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-center">
              <p className="text-sm text-white/70">{t("det.canvasFail")}</p>
              <button
                type="button"
                onClick={() => setUseAdaptiveCanvas(false)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20"
              >
                {t("det.classic")}
              </button>
            </div>
          }
        >
          <React.Suspense fallback={<div className="min-h-[240px]" aria-hidden="true" />}>
            <AdaptiveDecisionCanvas
              comparison={result}
              comparisonId={job.id}
              isPublic={job.visibility === "public"}
              publishEligibility={job.publishEligibility}
              onRefresh={() => void refresh()}
              onToggleClassicMode={() => setUseAdaptiveCanvas(false)}
              onNavigateToFollowUp={() => setChatOpen(true)}
              version={
                viewedHistoricalVersionNumber !== undefined
                  ? versionsQuery.data?.find((v) => v.versionNumber === viewedHistoricalVersionNumber) ?? null
                  : null
              }
              versionNumber={viewedHistoricalVersionNumber}
              isHistorical={viewedHistoricalVersionNumber !== undefined}
              weights={canvasWeights}
              onWeightChange={handleCanvasWeightChange}
              onResetWeights={handleCanvasResetWeights}
            />
          </React.Suspense>
        </SafePanel>
        <SafePanel panelName="AI benchmarks" resetKey={activeRecordKey}>
          <React.Suspense fallback={<div className="min-h-[120px]" aria-hidden="true" />}>
            <AiBenchmarkPanel comparisonId={job.id} result={viewedHistoricalResult ?? job.result ?? result} historical={viewedHistoricalVersionNumber !== undefined} />
          </React.Suspense>
        </SafePanel>
        <SafePanel panelName="Related comparisons" resetKey={activeRecordKey}>
          <RelatedComparisonsPanel comparisonId={job.id} result={viewedHistoricalResult ?? job.result ?? result} />
        </SafePanel></>
      ) : (
        renderWorkbenchGrid(result, job.activity)
      )}

      {id && result && job?.status === "completed" && (
        <section className="dark mx-auto mt-10 flex w-full max-w-sm justify-center px-4 pb-28 sm:pb-32" aria-label={t("det.rate.aria")}>
          <HelpfulRating
            question={t("det.rate.question")}
            onSubmit={({ rating, reasons, note }) => {
              captureEvent("comparison_feedback", {
                comparison_id: id,
                rating,
                reasons,
                has_note: note.trim().length > 0,
              });
              void apiFetch(buildApiUrl("/api/feedback"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  type: "comparison_rating",
                  comparisonId: id,
                  rating,
                  reasons,
                  message: note.trim() || undefined,
                  pageUrl: typeof window !== "undefined" ? window.location.pathname : undefined,
                }),
              }).catch(() => undefined);
              toast.success(t("det.rate.thanks"));
            }}
          />
        </section>
      )}

      {result && job?.status === "completed" && (
        <FollowUpPanel
          key={job.id}
          comparisonId={job.id}
          result={result}
          desktopHost={useAdaptiveCanvas ? null : desktopChatHost}
          isDesktop={isDesktop && !useAdaptiveCanvas}
          open={chatOpen}
          onOpenChange={setChatOpen}
          unavailable={viewedHistoricalVersionNumber !== undefined || result.provenance === "illustrative"}
        />
      )}

      {id && isVersionsOpen && (
        <React.Suspense fallback={null}>
          <VersionHistoryUI
            comparisonId={id}
            isOpen={isVersionsOpen}
            onClose={() => setIsVersionsOpen(false)}
            onSelectResult={(res, verNum) => {
              setViewedHistoricalResult(res);
              setViewedHistoricalVersionNumber(verNum);
            }}
            activeVersionNumber={viewedHistoricalVersionNumber}
          />
        </React.Suspense>
      )}

      {result && job?.status === "completed" && !isDecisionBarDismissed && (
        <StickyDecisionBar
          result={result}
          onScrollToEvidence={() => {
            if (useAdaptiveCanvas) {
              setUseAdaptiveCanvas(false);
            }
            if (!isDesktop && activeTab !== "intelligence") {
              setActiveTab("intelligence");
            }
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                const el = document.getElementById("feature-matrix") || document.getElementById("decision-matrix");
                if (el) el.scrollIntoView({ behavior: "smooth" });
              });
            });
          }}
          onDismiss={() => setIsDecisionBarDismissed(true)}
        />
      )}
    </div>
  );
};

export default ComparisonDetailPage;
