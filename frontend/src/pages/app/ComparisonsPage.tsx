import React, { Fragment, useCallback, useEffect, useMemo, useState, useRef } from "react";
import { EntityMark } from "@/components/composer/EntityMark";
import {
  CheckCircle2,
  Clock3,
  ExternalLink,
  Globe2,
  Folder,
  GitCompareArrows,
  LoaderCircle,
  LockKeyhole,
  Search,
  Share2,
  Sparkles,
  Star,
  Tag,
  XCircle,
  ArrowRight,
  RefreshCw,
  Trash2,
} from "@/components/icons";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { apiFetch, ApiError } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useProjects } from "@/contexts/ProjectsContext";
import { useAuth } from "@/contexts/AuthContext";
import { captureEvent } from "@/lib/posthog";
import { notifyResearchStarted } from "@/lib/background-research";
import { markFirstComparisonStarted } from "@/lib/onboardingAttribution";
import { EmptyState } from "@/components/EmptyState";
import { GlowCard } from "@/components/GlowCard";
import { DiscoveryCard } from "@/components/discoveries/DiscoveryCard";
import { ComparisonComposer } from "@/components/ComparisonComposer";
import type { ResearchDepth } from "@/lib/research";
import { MultiOptionBracketComposer, type BracketRun } from "@/components/MultiOptionBracketComposer";
import {
  CROSS_DEVICE_SYNC_EVENT,
  CROSS_DEVICE_SYNC_RESET_EVENT,
  type ClientSyncEvent,
} from "@/hooks/useCrossDeviceSync";
import { SUPPORTED_COMPARISON_CATEGORIES } from "@/lib/comparisonTaxonomy";
import { formatDateTime, statusLabel, useI18n, type Lang, type MessageKey } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";
import { refreshResearchFeed } from "@/lib/research-feed";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

type ComparisonStatus = "running" | "completed" | "failed";
type ComparisonVisibility = "private" | "team" | "public";

type ComparisonHistoryItem = {
  id: string;
  query: string;
  slug: string;
  status: ComparisonStatus;
  visibility: ComparisonVisibility;
  isFavorited: boolean;
  folder: string | null;
  tags: string[];
  sourceCount: number;
  progress: number;
  updatedAt: string;
  stopped?: boolean;
  summary: string | null;
  entityA: string | null;
  entityB: string | null;
  queryCategory?: string | null;
  taxonomyStatus?: string | null;
  safetyLevel?: string | null;
};

const searchMapCache = new WeakMap<ComparisonHistoryItem, string>();

type ComparisonJob = {
  id: string;
  status: "running" | "completed" | "failed";
  progress: number;
  query: string;
  result: {
    slug: string;
    sourceCount: number;
    verdict: { summary: string };
    taxonomy?: { category: string; label: string; status: string; safetyLevel: string };
    entities: {
      a: { name: string };
      b: { name: string };
    };
  } | null;
  sourcesFound?: number;
  factsExtracted?: number;
  dimensionsScored?: number;
};


type FilterKey = "all" | "favorites" | ComparisonStatus | ComparisonVisibility;

// One example from a spread of everyday categories, not just the tech ones.
const EXAMPLE_CATEGORY_ORDER = ["product", "sports", "food_drink", "software", "entertainment_media", "place"];
const examples = EXAMPLE_CATEGORY_ORDER
  .map((id) => SUPPORTED_COMPARISON_CATEGORIES.find((category) => category.id === id)?.examples[0])
  .filter((example): example is string => Boolean(example));

const filters: Array<{ key: FilterKey; label: MessageKey }> = [
  { key: "all", label: "cmp.filter.all" },
  { key: "favorites", label: "cmp.filter.favorites" },
  { key: "completed", label: "cmp.filter.completed" },
  { key: "running", label: "cmp.filter.running" },
  { key: "failed", label: "cmp.filter.failed" },
  { key: "public", label: "cmp.filter.public" },
  { key: "private", label: "cmp.filter.private" },
];

const formatTimestamp = (value: string, lang: Lang) => formatDateTime(value, lang);

const statusIcon = {
  completed: CheckCircle2,
  running: LoaderCircle,
  failed: XCircle,
} satisfies Record<ComparisonStatus, React.ComponentType<{ className?: string }>>;

const statusClass = {
  completed: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
  running: "bg-[#222] text-[#fdfbf7]/60 border-[#333]",
  failed: "bg-red-500/10 text-red-400 border-red-500/20",
} satisfies Record<ComparisonStatus, string>;

const visibilityIcon = {
  private: LockKeyhole,
  team: Sparkles,
  public: Globe2,
} satisfies Record<ComparisonVisibility, React.ComponentType<{ className?: string }>>;

const ComparisonsPage = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const { activeWorkspace, status: workspaceStatus } = useWorkspace();
  const { activeProject } = useProjects();
  const [items, setItems] = useState<ComparisonHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [composerQuery, setComposerQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [isCreating, setIsCreating] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [organizingId, setOrganizingId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(12);

  useEffect(() => {
    setVisibleCount(12);
  }, [filter, query]);


  const load = useCallback(
    async ({ silent = false, signal }: { silent?: boolean; signal?: AbortSignal } = {}) => {
      try {
        if (!silent) {
          setIsLoading(true);
          setError(null);
        }
        const params = new URLSearchParams({ limit: "50" });
        if (activeWorkspace?.id) params.set("workspaceId", activeWorkspace.id);
        if (activeProject?.id) params.set("projectId", activeProject.id);

        const res = await apiFetch(buildApiUrl(`/api/comparisons?${params.toString()}`), {
          signal,
        });
        const contentType = res.headers.get("content-type");
        if (!res.ok || !contentType?.includes("application/json")) {
          throw new Error("Unable to load saved comparisons.");
        }

        const data = (await res.json()) as { comparisons: ComparisonHistoryItem[] };
        if (signal?.aborted) return;

        // Precompute search strings for all loaded comparisons to optimize the keystroke filter loop
        for (const item of data.comparisons) {
          const searchString = [
            item.query,
            item.entityA,
            item.entityB,
            item.folder,
            ...item.tags,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          searchMapCache.set(item, searchString);
        }

        setItems(data.comparisons);
        if (silent) setError(null);
      } catch (loadError) {
        if (
          signal?.aborted ||
          (loadError instanceof Error && loadError.name === "AbortError")
        ) {
          return;
        }
        if (!silent) {
          setItems([]);
          setError(loadError instanceof Error ? loadError.message : t("cmp.loadError"));
        }
      } finally {
        if (!silent && !signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [activeWorkspace?.id, activeProject?.id, t],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load({ signal: controller.signal });
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    let syncController: AbortController | null = null;
    const reloadSilently = () => {
      syncController?.abort();
      syncController = new AbortController();
      void load({ silent: true, signal: syncController.signal });
    };
    const onSync = (event: Event) => {
      const events = (event as CustomEvent<ClientSyncEvent[]>).detail;
      if (!Array.isArray(events)) return;
      const hasHistoryChange = events.some(
        (evt) => evt.type.startsWith("comparison.") && evt.type !== "comparison.progress",
      );
      if (hasHistoryChange) reloadSilently();
    };
    window.addEventListener(CROSS_DEVICE_SYNC_EVENT, onSync);
    window.addEventListener(CROSS_DEVICE_SYNC_RESET_EVENT, reloadSilently);
    return () => {
      window.removeEventListener(CROSS_DEVICE_SYNC_EVENT, onSync);
      window.removeEventListener(CROSS_DEVICE_SYNC_RESET_EVENT, reloadSilently);
      syncController?.abort();
    };
  }, [load]);

  // Handle ?q= query param from landing page quick-start
  const [searchParams] = useSearchParams();
  const isFirstComparisonFlow = searchParams.get("first") === "1";
  useEffect(() => {
    const q = searchParams.get("q");
    // Until the workspace is open this page can still be replaced by onboarding
    // or an outage screen. The question stays in the address until then.
    if (q && workspaceStatus === "ready") {
      setComposerQuery(q);
      // Clear the param so refresh doesn't re-trigger
      navigate(isFirstComparisonFlow ? "/app/comparisons?first=1" : "/app/comparisons", { replace: true });
    }
  }, [searchParams, navigate, isFirstComparisonFlow, workspaceStatus]);

  const hasRunningRef = useRef(false);

  useEffect(() => {
    hasRunningRef.current = items.some((item) => item.status === "running");
  }, [items]);

  useEffect(() => {
    let pollController: AbortController | null = null;
    const interval = window.setInterval(() => {
      if (
        hasRunningRef.current &&
        (typeof document === "undefined" || document.visibilityState === "visible")
      ) {
        pollController?.abort();
        pollController = new AbortController();
        void load({ silent: true, signal: pollController.signal });
      }
    }, 4500);

    return () => {
      window.clearInterval(interval);
      pollController?.abort();
    };
  }, [load]);

  const animatedRef = useRef(false);

  useGSAP(() => {
    if (!isLoading && !animatedRef.current) {
      animatedRef.current = true;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.from(".comp-row", {
        y: 6,
        duration: 0.2,
        stagger: { each: 0.02, amount: 0.12 },
        ease: "power2.out",
        clearProps: "transform,opacity",
      });
    }
  }, { scope: containerRef, dependencies: [isLoading] });

  useGSAP(() => {
    if (!isFirstComparisonFlow || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.from(".first-flow-step", {
      y: 6,
      duration: 0.2,
      stagger: 0.03,
      ease: "power2.out",
      clearProps: "transform,opacity",
    });
  }, { scope: containerRef, dependencies: [isFirstComparisonFlow] });

  const { filteredItems, counts } = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const nextFiltered: ComparisonHistoryItem[] = [];
    const newCounts = {
      all: items.length,
      favorites: 0,
      completed: 0,
      running: 0,
      failed: 0,
      public: 0,
      private: 0,
    };

    for (const item of items) {
      // O(1) space counts accumulation
      if (item.isFavorited) newCounts.favorites++;
      if (item.status === "completed") newCounts.completed++;
      else if (item.status === "running") newCounts.running++;
      else if (item.status === "failed") newCounts.failed++;

      if (item.visibility === "public") newCounts.public++;
      else if (item.visibility === "private") newCounts.private++;

      // Filter evaluation
      const filterMatch =
        filter === "all" ||
        (filter === "favorites" && item.isFavorited) ||
        item.status === filter ||
        item.visibility === filter;

      if (filterMatch) {
        // Search text evaluation
        let textMatch = true;
        if (needle) {
          let searchString = searchMapCache.get(item);
          if (searchString === undefined) {
             searchString = [
              item.query,
              item.entityA,
              item.entityB,
              item.folder,
              ...item.tags,
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase();
            searchMapCache.set(item, searchString);
          }
          textMatch = searchString.includes(needle);
        }

        if (textMatch) {
          nextFiltered.push(item);
        }
      }
    }

    return { filteredItems: nextFiltered, counts: newCounts };
  }, [items, filter, query]);

  const remove = async (item: ComparisonHistoryItem) => {
    try {
      const res = await apiFetch(buildApiUrl(`/api/comparisons/${item.id}/manage`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete" }),
      });
      if (!res.ok) throw new Error("delete failed");
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      void refreshResearchFeed();
      toast.success(t("exp.history.deleted"));
    } catch {
      toast.error(t("exp.history.deleteFail"), { id: `cmp-delete-fail-${item.id}` });
    }
  };

  const publish = async (item: ComparisonHistoryItem) => {
    try {
      setPublishingId(item.id);
      const res = await apiFetch(buildApiUrl(`/api/comparisons/${item.id}/visibility`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publish" }),
      });
      if (!res.ok) {
        throw new Error("Unable to publish this comparison.");
      }

      setItems((current) =>
        current.map((candidate) =>
          candidate.id === item.id
            ? { ...candidate, visibility: "public" }
            : candidate,
        ),
      );
      toast.success(t("cmp.toast.published"), {
        description: t("cmp.toast.publishedBody"),
      });
    } catch (publishError) {
      toast.error(t("cmp.toast.publishFail"), {
        description: publishError instanceof Error ? publishError.message : t("cmp.toast.tryAgain"),
      });
    } finally {
      setPublishingId(null);
    }
  };

  const organize = async (
    item: ComparisonHistoryItem,
    updates: Pick<ComparisonHistoryItem, "isFavorited" | "folder" | "tags">,
  ) => {
    try {
      setOrganizingId(item.id);
      const res = await apiFetch(buildApiUrl(`/api/comparisons/${item.id}/manage`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "organize", ...updates }),
      });
      if (!res.ok) throw new Error("Unable to save this organization.");
      const data = (await res.json()) as {
        comparison?: Pick<ComparisonHistoryItem, "isFavorited" | "folder" | "tags" | "updatedAt">;
      };
      if (!data.comparison) throw new Error("The saved organization was incomplete.");
      setItems((current) => current.map((candidate) =>
        candidate.id === item.id ? { ...candidate, ...data.comparison! } : candidate,
      ));
      captureEvent("comparison_organized_frontend", {
        comparison_id: item.id,
        is_favorited: data.comparison.isFavorited,
        has_folder: Boolean(data.comparison.folder),
        tag_count: data.comparison.tags.length,
      });
    } catch (organizeError) {
      toast.error(t("cmp.toast.orgFail"), {
        id: `cmp-org-fail-${item.id}`,
        description: organizeError instanceof Error ? organizeError.message : t("cmp.toast.tryAgain"),
      });
      throw organizeError;
    } finally {
      setOrganizingId(null);
    }
  };

  const startComparison = async (clean: string, options?: { depth: ResearchDepth }) => {
    try {
      setIsCreating(true);
      const res = await apiFetch(buildApiUrl("/api/comparisons"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: clean,
          workspaceId: activeWorkspace?.id,
          projectId: activeProject?.id,
          depth: options?.depth,
        }),
      });
      const contentType = res.headers.get("content-type");
      if (!res.ok || !contentType?.includes("application/json")) {
        throw new Error("Unable to start comparison research.");
      }

      const job = (await res.json()) as ComparisonJob;
      notifyResearchStarted();
      const historyItem = jobToHistoryItem(job);
      setItems((current) => {
        const next = [historyItem];
        for (const item of current) {
          if (item.id !== job.id) next.push(item);
        }
        return next;
      });
      setComposerQuery("");
      captureEvent("comparison_created_frontend", {
        query: clean,
        workspace_id: activeWorkspace?.id,
        project_id: activeProject?.id,
      });
      toast.success(t("cmp.toast.started"), {
        description: t("cmp.toast.opening"),
      });
      if (isFirstComparisonFlow && user?.id) markFirstComparisonStarted(user.id, job.id);
      navigate(`/app/comparisons/${job.id}${isFirstComparisonFlow ? "?first=1" : ""}`);
    } catch (creationError) {
      captureEvent("comparison_created_failed", {
        query: clean,
        error: creationError instanceof Error ? creationError.message : "unknown",
        status: creationError instanceof ApiError ? creationError.status : undefined,
      });
      if (creationError instanceof ApiError && creationError.status === 429) {
        toast.error(t("cmp.toast.limit"), {
          description: localizeServerMessage(t, creationError.message) || t("cmp.toast.limitTry"),
        });
      } else if (creationError instanceof ApiError && creationError.status === 422) {
        toast.error(t("cmp.toast.shape"), {
          description: creationError.message,
        });
      } else {
        toast.error(t("cmp.toast.startFail"), {
          description: creationError instanceof Error ? creationError.message : t("cmp.toast.tryAgain"),
        });
      }
      // The composer keeps the entry and offers a retry beside this reason.
      return {
        error: creationError instanceof Error
          ? localizeServerMessage(t, creationError.message) || creationError.message
          : t("cmp.toast.tryAgain"),
      };
    } finally {
      setIsCreating(false);
    }
  };

  const startMultiOptionBracket = async (options: string[], context: string): Promise<BracketRun[]> => {
    setIsCreating(true);
    try {
      const pairs = options.flatMap((left, index) => options.slice(index + 1).map((right) => `${left} vs ${right}${context.trim() ? ` for ${context.trim()}` : ""}`));

      const fetchPromises = pairs.map(async (query) => {
        const res = await apiFetch(buildApiUrl("/api/comparisons"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, workspaceId: activeWorkspace?.id, projectId: activeProject?.id }) });
        const data = await res.json() as ComparisonJob & { error?: string };
        if (!res.ok) throw new Error(data.error || `Unable to start ${query}.`);
        return { data, query };
      });

      const results = await Promise.allSettled(fetchPromises);
      notifyResearchStarted();
      const successfulRuns: BracketRun[] = [];
      const newItems: ComparisonHistoryItem[] = [];
      const failedQueries: string[] = [];

      for (const result of results) {
        if (result.status === "fulfilled") {
          const { data, query } = result.value;
          successfulRuns.push({ id: data.id, query, status: data.status });
          newItems.push(jobToHistoryItem(data));
        } else {
          failedQueries.push(result.reason?.message || "Unknown error");
        }
      }

      if (newItems.length > 0) {
        setItems((current) => {
          const next = [...newItems];
          const newItemIds = new Set(newItems.map(item => item.id));
          for (const item of current) {
            if (!newItemIds.has(item.id)) next.push(item);
          }
          return next;
        });
      }

      if (failedQueries.length > 0) {
        toast.error(t("cmp.toast.batchFail", { count: failedQueries.length }), {
          description: failedQueries[0],
        });
      }

      if (successfulRuns.length === 0 && pairs.length > 0) {
         throw new Error("Unable to start any bracket comparisons.");
      }

      captureEvent("comparison_bracket_created", { option_count: options.length, pair_count: pairs.length, successful_runs: successfulRuns.length });
      return successfulRuns;
    } finally { setIsCreating(false); }
  };

  return (
    <div ref={containerRef} className="space-y-6 sm:space-y-8">
      <DiscoveryCard />
      {isFirstComparisonFlow && (
        <section className="first-flow-step relative overflow-hidden rounded-[28px] border border-orange-300/20 bg-[radial-gradient(circle_at_90%_0%,rgba(168,162,158,.14),transparent_36%),linear-gradient(135deg,rgba(250,204,21,.12),rgba(255,255,255,.025))] p-5 sm:p-7">
          <div className="relative z-10 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
            <div>
              <div className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-[0.2em] text-orange-200"><Sparkles className="h-3.5 w-3.5" /> {t("cmp.first.kicker")}</div>
              <h2 className="mt-3 max-w-2xl font-serif text-3xl leading-tight text-white sm:text-4xl">{t("cmp.first.title")}</h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-white/60">{t("cmp.first.body")}</p>
            </div>
            <button type="button" onClick={() => document.getElementById("comparison-builder")?.scrollIntoView({ behavior: "smooth", block: "center" })} className="group inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/15 bg-white px-5 text-xs font-bold text-black transition hover:bg-orange-100">
              {t("cmp.first.build")} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </button>
          </div>
          <div className="relative z-10 mt-6 grid grid-cols-3 gap-2">
            {(["cmp.first.step1", "cmp.first.step2", "cmp.first.step3"] as const).map((labelKey, index) => (
              <div key={labelKey} className={`first-flow-step rounded-xl border px-2 py-3 text-center text-[9px] font-bold uppercase tracking-[0.14em] ${index < 2 ? "border-emerald-300/15 bg-emerald-400/[0.055] text-emerald-200" : "border-orange-300/25 bg-orange-400/10 text-orange-100"}`}>
                {index < 2 ? <CheckCircle2 className="mx-auto mb-1.5 h-3.5 w-3.5" /> : <GitCompareArrows className="mx-auto mb-1.5 h-3.5 w-3.5" />}{t(labelKey)}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-orange-300">
            {t("cmp.kicker")}
          </p>
          <h1 className="mt-2 font-serif text-3xl tracking-tight text-[#fffaf1] sm:text-4xl">
            {t("cmp.title")}
          </h1>
          {/* On phones the composer comes first; this explanation can wait. */}
          <p className="mt-3 hidden max-w-2xl text-sm leading-6 text-[#fdfbf7]/60 sm:block">
            {t("cmp.lede")}
          </p>
        </div>

        <div id="comparison-builder" className="w-full scroll-mt-24 xl:max-w-xl xl:shrink-0">
          <ComparisonComposer
            key={composerQuery}
            initialQuery={composerQuery}
            onStart={startComparison}
            isCreating={isCreating}
            recent={items}
            onOpenExisting={(id) => navigate(`/app/comparisons/${id}`)}
            onStartMany={startMultiOptionBracket}
            showDepth
            className="w-full"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <Metric label={t("cmp.metric.total")} value={counts.all} />
        <Metric label={t("cmp.metric.completed")} value={counts.completed} />
        <Metric label={t("cmp.metric.favorites")} value={counts.favorites} />
      </div>

      <MultiOptionBracketComposer onStart={startMultiOptionBracket} isCreating={isCreating} />

      <div className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-4 sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#fdfbf7]/60" />
            <input
              id="filter-comparisons-input"
              aria-label={t("cmp.searchAria")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("cmp.searchPlaceholder")}
              className="h-12 w-full rounded-xl border border-white/10 bg-black/30 pl-11 pr-4 text-sm text-[#fdfbf7] outline-none transition-colors placeholder:text-white/60 focus:border-orange-400/40"
            />
          </div>

          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar xl:mx-0 xl:px-0 xl:pb-0">
            {filters.map((item) => {
              const active = filter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilter(item.key)}
                  className={[
                    "min-h-10 shrink-0 rounded-full border px-4 py-2 text-[10px] font-bold uppercase tracking-wider transition-colors",
                    active
                      ? "border-orange-300/20 bg-gradient-to-r from-orange-500 to-amber-500 text-black"
                      : "border-white/[0.08] bg-black/20 text-white/60 hover:border-white/15 hover:text-white",
                  ].join(" ")}
                >
                  {t(item.label)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-sm border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-500">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-4 rounded-sm border border-amber-500/40 px-4 py-2 text-[10px] font-bold uppercase tracking-widest transition-colors hover:bg-amber-500/20"
          >
            {t("cmp.retry")}
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-12 text-center text-sm text-[#fdfbf7]/60 animate-pulse">
          {t("cmp.loading")}
        </div>
      ) : filteredItems.length === 0 ? (
        <EmptyState 
          icon={Sparkles}
          title={t("cmp.emptyTitle")}
          description={t("cmp.emptyBody")}
          glowColor="orange"
        />
      ) : (
        <div className="space-y-4">
          {filteredItems.slice(0, visibleCount).map((item, index, shown) => {
            const period = periodOf(item.updatedAt);
            // The list arrives newest first, so a heading marks each change of period.
            const startsPeriod = index === 0 || periodOf(shown[index - 1].updatedAt) !== period;
            return (
              <Fragment key={item.id}>
                {startsPeriod && (
                  <h3 className="flex items-center gap-3 pt-2 text-[10px] font-bold uppercase tracking-[0.2em] text-white/45">
                    {t(period)}
                    <span aria-hidden="true" className="h-px flex-1 bg-white/10" />
                  </h3>
                )}
                <ComparisonRow
                  item={item}
                  isPublishing={publishingId === item.id}
                  isOrganizing={organizingId === item.id}
                  onPublish={() => void publish(item)}
                  onOrganize={(updates) => organize(item, updates)}
                  onDelete={() => remove(item)}
                />
              </Fragment>
            );
          })}
          {filteredItems.length > visibleCount && (
            <div className="flex justify-center pt-4">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 12)}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-6 text-xs font-bold uppercase tracking-wider text-white transition hover:border-white/20 hover:bg-white/[0.08]"
              >
                {t("cmp.showMore", { count: filteredItems.length - visibleCount })}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const Metric = ({ label, value }: { label: string; value: number }) => (
  <GlowCard containerClassName="comp-row !rounded-2xl !border-white/[0.08] !bg-white/[0.025]" className="p-3.5 sm:p-6">
    <p className="text-[8px] font-bold uppercase tracking-wider text-[#fdfbf7]/60 sm:text-[10px]">
      {label}
    </p>
    <p className="mt-2 font-serif text-2xl text-[#fdfbf7] sm:mt-3 sm:text-4xl">{value}</p>
  </GlowCard>
);

const rowAction =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 text-[10px] font-bold uppercase tracking-wider text-white/65 transition-colors hover:border-white/20 hover:text-white";

const periodOf = (iso: string): MessageKey => {
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  const age = startOfToday - new Date(iso).getTime();
  const day = 86_400_000;
  if (age <= 0) return "exp.history.today";
  if (age <= day) return "exp.history.yesterday";
  if (age <= 6 * day) return "exp.history.week";
  return "exp.history.earlier";
};

const jobToHistoryItem = (job: ComparisonJob): ComparisonHistoryItem => ({
  id: job.id,
  query: job.query,
  slug: job.result?.slug || slugFromQuery(job.query),
  status: job.status,
  visibility: "private",
  isFavorited: false,
  folder: null,
  tags: [],
  sourceCount: job.result?.sourceCount || 0,
  progress: job.progress,
  updatedAt: new Date().toISOString(),
  // The create endpoint can legitimately return an early, partial result
  // while the asynchronous research job is still enriching it. The detail
  // page fetches the complete job independently, so history construction
  // must not prevent navigation when these optional preview fields are absent.
  summary: job.result?.verdict?.summary || null,
  entityA: job.result?.entities?.a?.name || null,
  entityB: job.result?.entities?.b?.name || null,
  queryCategory: job.result?.taxonomy?.label || null,
  taxonomyStatus: job.result?.taxonomy?.status || null,
  safetyLevel: job.result?.taxonomy?.safetyLevel || null,
});

const slugFromQuery = (query: string) => {
  const [left, rest = "comparison"] = query.split(/\s+vs\.?\s+/i);
  const [right] = rest.split(/\s+for\s+/i);
  return `${left || "comparison"}-vs-${right || "target"}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
};

const ComparisonRow = ({
  item,
  isPublishing,
  isOrganizing,
  onPublish,
  onOrganize,
  onDelete,
}: {
  item: ComparisonHistoryItem;
  isPublishing: boolean;
  isOrganizing: boolean;
  onPublish: () => void;
  onOrganize: (updates: Pick<ComparisonHistoryItem, "isFavorited" | "folder" | "tags">) => Promise<void>;
  onDelete: () => Promise<void>;
}) => {
  const { t, lang } = useI18n();
  const StatusIcon = statusIcon[item.status];
  const VisibilityIcon = visibilityIcon[item.visibility];
  const title = [item.entityA, item.entityB].filter(Boolean).join(" vs ") || item.query;
  const categoryLabel = item.queryCategory
    ? item.queryCategory.replace(/_/g, " ")
    : null;
  const [isEditingOrganization, setIsEditingOrganization] = useState(false);
  const [folderDraft, setFolderDraft] = useState(item.folder || "");
  const [tagsDraft, setTagsDraft] = useState(item.tags.join(", "));

  const saveOrganization = async () => {
    const tags = [...new Set(tagsDraft.split(",").map((tag) => tag.trim()).filter(Boolean))].slice(0, 8);
    try {
      await onOrganize({
        isFavorited: item.isFavorited,
        folder: folderDraft.trim() || null,
        tags,
      });
      setIsEditingOrganization(false);
      toast.success(t("cmp.toast.orgSaved"));
    } catch (error) {
      toast.error(t("cmp.toast.orgFail"), {
        id: `cmp-org-fail-${item.id}`,
        description: error instanceof Error ? error.message : t("cmp.toast.tryAgain"),
      });
    }
  };

  return (
    <GlowCard containerClassName="comp-row !rounded-2xl !border-white/[0.08] !bg-white/[0.025]" className="p-5 sm:p-7">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest ${statusClass[item.status]}`}>
              <StatusIcon className={`h-3 w-3 ${item.status === "running" ? "animate-spin" : ""}`} />
              {item.stopped ? t("exp.nav.stopped") : statusLabel(t, item.status)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#333] bg-[#0c0b0a] px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
              <VisibilityIcon className="h-3 w-3" />
              {t(`visibility.${item.visibility}`)}
            </span>
            {categoryLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-orange-500/20 bg-orange-500/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest text-orange-300">
                {categoryLabel}
              </span>
            )}
            {item.folder && (
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#333] bg-[#0c0b0a] px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
                <Folder className="h-3 w-3" />
                {item.folder}
              </span>
            )}
            {item.tags.map((tag) => (
              <span key={tag} className="inline-flex items-center gap-1 rounded-sm border border-[#333] bg-[#0c0b0a] px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
                <Tag className="h-3 w-3" />
                {tag}
              </span>
            ))}
          </div>

          <div className="mt-4 flex min-w-0 items-center gap-3">
            {item.entityA && item.entityB && (
              <span className="flex shrink-0 -space-x-2">
                <EntityMark name={item.entityA} other={item.entityB} className="h-10 w-10 rounded-xl text-sm" />
                <EntityMark name={item.entityB} other={item.entityA} className="h-10 w-10 rounded-xl text-sm" />
              </span>
            )}
            <h2 className="min-w-0 break-words font-serif text-2xl tracking-tight text-[#fffaf1]">{title}</h2>
          </div>
          <p className="mt-2 break-words text-[10px] font-bold uppercase leading-5 tracking-wider text-[#fdfbf7]/60">{item.query}</p>

          {item.summary && (
            <p className="mt-4 line-clamp-2 max-w-4xl text-sm leading-relaxed text-[#fdfbf7]/70 border-l-2 border-orange-500 pl-4">
              {item.summary}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[9px] font-bold uppercase tracking-wider text-[#fdfbf7]/60">
            <span className="flex items-center gap-2">
              <Clock3 className="h-3 w-3" />
              {formatTimestamp(item.updatedAt, lang)}
            </span>
            <span className="h-1 w-1 rounded-full bg-[#333]" />
            <span>{t("cmp.row.sources", { count: item.sourceCount })}</span>
            <span className="h-1 w-1 rounded-full bg-[#333]" />
            <span>{t("cmp.row.complete", { percent: item.progress })}</span>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_auto] gap-2 sm:flex sm:flex-wrap sm:items-center lg:shrink-0 lg:justify-end">
          <Link
            to={`/app/comparisons/${item.id}`}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-5 text-[10px] font-bold uppercase tracking-wider text-black transition hover:brightness-110"
          >
            {t("cmp.row.review")}
          </Link>
          <button
            type="button"
            aria-label={item.isFavorited ? t("cmp.row.unfav") : t("cmp.row.fav")}
            aria-pressed={item.isFavorited}
            onClick={() => void onOrganize({
              isFavorited: !item.isFavorited,
              folder: item.folder,
              tags: item.tags,
            }).catch(() => undefined)}
            disabled={isOrganizing}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${item.isFavorited ? "border-orange-500 bg-orange-500 text-[#0b0a09]" : "border-white/10 bg-black/20 text-white/70 hover:border-orange-500 hover:text-orange-300"}`}
          >
            <Star className={`h-4 w-4 ${item.isFavorited ? "fill-current" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => setIsEditingOrganization((open) => !open)}
            aria-expanded={isEditingOrganization}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 text-[10px] font-bold uppercase tracking-wider text-white/65 transition-colors hover:border-white/20"
          >
            <Folder className="h-3.5 w-3.5" />
            {isEditingOrganization ? t("cmp.row.close") : t("cmp.row.organize")}
          </button>
          {item.visibility === "public" ? (
            <Link
              to={`/compare/${item.slug}`}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/20 px-5 text-[10px] font-bold uppercase tracking-wider text-white transition-colors hover:border-white/20"
            >
              {t("cmp.row.openLink")}
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={onPublish}
              disabled={item.status !== "completed" || isPublishing}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-orange-500/25 bg-orange-500/[0.08] px-5 text-[10px] font-bold uppercase tracking-wider text-orange-300 transition-colors hover:bg-orange-500/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isPublishing ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              {t("cmp.row.publish")}
            </button>
          )}
          <Link to={`/app/comparisons?q=${encodeURIComponent(item.query)}`} className={rowAction}>
            <RefreshCw className="h-3.5 w-3.5" />
            {t("exp.history.again")}
          </Link>
          <AlertDialog>
            <AlertDialogTrigger aria-label={t("exp.history.delete")} title={t("exp.history.delete")} className={`${rowAction} w-11 !px-0 hover:!border-red-400/50 hover:!text-red-300`}>
              <Trash2 className="h-4 w-4" />
            </AlertDialogTrigger>
            <AlertDialogContent className="max-w-[min(92vw,26rem)] rounded-2xl border-white/10 bg-[#141210] text-white">
              <AlertDialogHeader>
                <AlertDialogTitle>{t("exp.history.confirmTitle", { title })}</AlertDialogTitle>
                <AlertDialogDescription className="text-white/60">{t("exp.history.confirmBody")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="border-white/15 bg-transparent text-white hover:bg-white/10 hover:text-white">{t("cmp.row.cancel")}</AlertDialogCancel>
                <AlertDialogAction className="bg-red-600 text-white hover:bg-red-500" onClick={() => void onDelete()}>{t("exp.history.delete")}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
      {isEditingOrganization && (
        <div className="mt-6 grid gap-3 border-t border-[#2a2a2a] pt-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] md:items-end">
          <label className="grid gap-2 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
            {t("cmp.row.folder")}
            <input value={folderDraft} onChange={(event) => setFolderDraft(event.target.value)} maxLength={80} placeholder={t("cmp.row.folderPlaceholder")} className="h-10 rounded-sm border border-[#333] bg-[#0c0b0a] px-3 text-sm font-normal normal-case tracking-normal text-[#fdfbf7] outline-none focus:border-orange-500" />
          </label>
          <label className="grid gap-2 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
            {t("cmp.row.tags")}
            <input value={tagsDraft} onChange={(event) => setTagsDraft(event.target.value)} placeholder={t("cmp.row.tagsPlaceholder")} className="h-10 rounded-sm border border-[#333] bg-[#0c0b0a] px-3 text-sm font-normal normal-case tracking-normal text-[#fdfbf7] outline-none focus:border-orange-500" />
          </label>
          <div className="flex gap-2 md:col-span-3 md:justify-end lg:col-span-1">
            <button type="button" onClick={() => void saveOrganization()} disabled={isOrganizing} className="h-10 rounded-sm bg-orange-700 px-4 text-[10px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-orange-600 disabled:opacity-50">
              {isOrganizing ? t("cmp.row.saving") : t("cmp.row.save")}
            </button>
            <button
              type="button"
              onClick={() => {
                setFolderDraft(item.folder || "");
                setTagsDraft(item.tags.join(", "));
                setIsEditingOrganization(false);
              }}
              disabled={isOrganizing}
              className="h-10 rounded-sm border border-[#333] bg-[#0c0b0a] px-4 text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 transition-colors hover:text-[#fdfbf7] disabled:opacity-50"
            >
              {t("cmp.row.cancel")}
            </button>
          </div>
        </div>
      )}
    </GlowCard>
  );
};

export default ComparisonsPage;
