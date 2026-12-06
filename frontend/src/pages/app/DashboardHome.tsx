import React, { useEffect, useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Clock3,
  ExternalLink,
  FolderKanban,
  Layers3,
  Sparkles,
  Workflow,
  Plus,
  UploadCloud,
  UserPlus,
  Activity,
  ArrowRight,
  Zap,
  ShieldCheck,
  Scale,
  GitCompareArrows
} from "@/components/icons";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { brand } from "@/config/brand";
import { useAuth } from "@/contexts/AuthContext";
import { useProjects } from "@/contexts/ProjectsContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { GlowCard } from "@/components/GlowCard";
import { BentoSpotlight } from "@/components/kokonutui/bento-spotlight";
import { ShimmerText } from "@/components/kokonutui/shimmer-text";
import ActivityTerrain from "@/components/kokonutui/activity-terrain";
import { WeekAgenda } from "@/components/dashboard/WeekAgenda";
import { InstallAppButton } from "@/components/pwa/InstallAppButton";
import { captureEvent } from "@/lib/posthog";
import { formatDateTime, statusLabel, useI18n, type Lang } from "@/i18n";

type ComparisonHistoryItem = {
  id: string;
  query: string;
  slug: string;
  status: "running" | "completed" | "failed";
  visibility: "private" | "team" | "public";
  sourceCount: number;
  progress: number;
  updatedAt: string;
  summary: string | null;
  entityA: string | null;
  entityB: string | null;
};

const formatTimestamp = (value: string, lang: Lang) => formatDateTime(value, lang);

const onboardingExamples = [
  "React vs Vue for a SaaS",
  "Supabase vs Firebase",
  "Cursor vs Windsurf",
  "Notion vs Linear",
  "ChatGPT Plus vs Claude Pro",
];

const DashboardHome = () => {
  const { t, lang, locale } = useI18n();
  const navigate = useNavigate();
  const { user, isConfigured } = useAuth();
  const { activeWorkspace, error, isLoading, workspaces } = useWorkspace();
  const { activeProject, projects, isLoading: projectsLoading } = useProjects();
  const [comparisons, setComparisons] = useState<ComparisonHistoryItem[]>([]);
  const [comparisonsLoading, setComparisonsLoading] = useState(true);
  const [comparisonsError, setComparisonsError] = useState<string | null>(null);
  const [activity, setActivity] = useState<{ endDate: string; counts: number[] } | null>(null);
  const activeWorkspaceId = activeWorkspace?.id ?? null;
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    if (!comparisonsLoading && !isLoading && !projectsLoading) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.from(".dash-header, .dash-action, .dash-card, .dash-list-item", {
        y: 6,
        duration: 0.22,
        ease: "power2.out",
        clearProps: "transform",
      });
    }
  }, { dependencies: [comparisonsLoading, isLoading, projectsLoading], scope: containerRef });

  useEffect(() => {
    if (!activeWorkspaceId || !isConfigured) {
      setComparisons([]);
      setComparisonsError(null);
      setComparisonsLoading(false);
      return;
    }

    let mounted = true;

    const loadComparisons = async () => {
      try {
        setComparisonsLoading(true);
        setComparisonsError(null);
        const res = await apiFetch(buildApiUrl("/api/comparisons?limit=5"));
        if (!res.ok) throw new Error(t("dash.loadError"));

        const data = (await res.json()) as { comparisons: ComparisonHistoryItem[] };
        if (mounted) setComparisons(data.comparisons);
      } catch (loadError) {
        if (mounted) {
          setComparisons([]);
          setComparisonsError(loadError instanceof Error ? loadError.message : t("dash.loadError"));
        }
      } finally {
        if (mounted) setComparisonsLoading(false);
      }
    };

    void loadComparisons();
    return () => { mounted = false; };
  }, [activeWorkspaceId, isConfigured, t]);

  // Personal activity is account-wide, so it only depends on being signed in.
  useEffect(() => {
    if (!user || !isConfigured) {
      setActivity(null);
      return;
    }
    let mounted = true;
    void (async () => {
      try {
        const res = await apiFetch(buildApiUrl("/api/usage?type=activity"));
        if (!res.ok) throw new Error(`activity ${res.status}`);
        const data = (await res.json()) as { endDate?: unknown; counts?: unknown };
        const valid =
          typeof data.endDate === "string" &&
          Array.isArray(data.counts) &&
          data.counts.length > 0 &&
          data.counts.every((n) => typeof n === "number" && Number.isFinite(n));
        if (mounted) setActivity(valid ? { endDate: data.endDate as string, counts: data.counts as number[] } : null);
      } catch {
        // Decorative summary: the card simply stays hidden when it can't load.
        if (mounted) setActivity(null);
      }
    })();
    return () => { mounted = false; };
  }, [user, isConfigured]);

  const stats = [
    { title: t("dash.stat.workspaces"), value: isLoading ? "-" : workspaces.length, desc: activeWorkspace?.name || t("dash.stat.workspacesNone"), icon: Layers3, color: "text-blue-400" },
    { title: t("dash.stat.projects"), value: projectsLoading ? "-" : projects.length, desc: activeProject?.name || t("dash.stat.projectsNone"), icon: FolderKanban, color: "text-emerald-400" },
    { title: t("dash.stat.comparisons"), value: comparisonsLoading ? "-" : comparisons.length, desc: t("dash.stat.comparisonsDesc"), icon: Workflow, color: "text-orange-400" },
    { title: t("dash.stat.platform"), value: isConfigured ? t("dash.stat.live") : t("dash.stat.setup"), desc: isConfigured ? t("dash.stat.connected") : t("dash.stat.missing"), icon: Sparkles, color: "text-purple-400" },
  ];

  return (
    <div ref={containerRef} className="max-w-6xl space-y-6 sm:space-y-8">
      <div className="dash-header relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-gradient-to-br from-orange-500/[0.09] via-[#111]/80 to-fuchsia-500/[0.06] p-5 sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-orange-500/10 blur-[70px]" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <ShimmerText
            as="p"
            tone="amber"
            className="text-[10px] font-bold uppercase tracking-[0.2em]"
          >
            {t("dash.kicker")}
          </ShimmerText>
          <h1 className="mt-3 max-w-2xl font-serif text-4xl tracking-tight text-[#fdfbf7] sm:text-5xl">
            {t("dash.title", { name: user?.fullName?.split(' ')[0] || user?.email?.split('@')[0] || t("dash.fallbackName") })}
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-[#fdfbf7]/60">
            {t("dash.lede")}
          </p>
        </div>
        
        {/* Activity Summary */}
        <div className="flex shrink-0 flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <InstallAppButton />
          <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-black/25 p-4 backdrop-blur-sm">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 mb-1">{t("dash.totalRuns")}</p>
              <div className="flex items-center gap-2">
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
                {comparisonsLoading ? (
                  <span className="text-xs text-[#fdfbf7]/60">{t("dash.loading")}</span>
                ) : (
                  <>
                    <span className="font-serif text-xl text-[#fdfbf7]">{comparisons.length}</span>
                    <span className="text-xs text-[#fdfbf7]/60">{t("dash.comparisonsUnit")}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[1.35fr_1fr_1fr]">
          <BentoSpotlight
            tone="amber"
            className="dash-action col-span-2 rounded-3xl border-orange-400/20 bg-gradient-to-r from-orange-500/15 via-amber-500/10 to-fuchsia-500/10 hover:border-orange-400/45 hover:shadow-[0_18px_45px_rgba(0,0,0,.2)] lg:col-span-1"
          >
            <Link to="/app/comparisons" className="group flex h-full w-full items-center justify-between gap-4 p-5 sm:p-6">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-orange-400/25 bg-orange-400/15 text-orange-300 transition-colors group-hover:bg-orange-400/25">
                <Plus className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-orange-200 transition-colors">{t("dash.new")}</h3>
                <p className="mt-1 text-[10px] uppercase tracking-widest text-[#fdfbf7]/60">{t("dash.newHint")}</p>
              </div>
              <ArrowRight className="h-4 w-4 text-orange-300 transition-transform group-hover:translate-x-1" />
            </Link>
          </BentoSpotlight>

          <BentoSpotlight
            tone="sky"
            className="dash-action rounded-3xl border-white/[0.08] bg-white/[0.035] hover:border-blue-400/35 hover:bg-blue-500/[0.06]"
          >
            <Link to="/app/uploads" className="group flex min-h-36 h-full w-full flex-col items-start justify-between gap-3 p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-[#fdfbf7] transition-colors group-hover:border-blue-400/30 group-hover:text-blue-300">
                <UploadCloud className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#fdfbf7] transition-colors group-hover:text-blue-300">{t("dash.upload")}</h3>
                <p className="mt-1 text-[9px] uppercase tracking-widest text-[#fdfbf7]/60">{t("dash.uploadHint")}</p>
              </div>
            </Link>
          </BentoSpotlight>

          <BentoSpotlight
            tone="fuchsia"
            className="dash-action rounded-3xl border-white/[0.08] bg-white/[0.035] hover:border-fuchsia-400/35 hover:bg-fuchsia-500/[0.06]"
          >
            <Link to="/app/team" className="group flex min-h-36 h-full w-full flex-col items-start justify-between gap-3 p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-[#fdfbf7] transition-colors group-hover:border-fuchsia-400/30 group-hover:text-fuchsia-300">
                <UserPlus className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#fdfbf7] transition-colors group-hover:text-fuchsia-300">{t("dash.invite")}</h3>
                <p className="mt-1 text-[9px] uppercase tracking-widest text-[#fdfbf7]/60">{t("dash.inviteHint")}</p>
              </div>
            </Link>
          </BentoSpotlight>
        </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <GlowCard key={stat.title} containerClassName="dash-card" className="rounded-3xl p-4 sm:p-6">
            <stat.icon className={`h-5 w-5 ${stat.color}`} />
            <p className="mt-4 text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
              {stat.title}
            </p>
            <h2 className="mt-2 font-serif text-3xl text-[#fdfbf7]">
              {typeof stat.value === "number" ? (
                <span className="stat-number inline-block" data-value={stat.value}>
                  {stat.value}
                </span>
              ) : (
                stat.value
              )}
            </h2>
            <p className="mt-2 text-[10px] uppercase tracking-widest font-bold text-[#fdfbf7]/60 truncate">
              {stat.desc}
            </p>
          </GlowCard>
        ))}
      </div>

      {/* Research activity */}
      {activity && (
        <div className="dash-card">
          <ActivityTerrain
            data={activity.counts}
            endDate={activity.endDate}
            locale={locale}
            title={t("dash.activity.title")}
            labels={{
              flat: t("dash.activity.flat"),
              terrain: t("dash.activity.terrain"),
              less: t("dash.activity.less"),
              more: t("dash.activity.more"),
            }}
            formatReadout={(day, total, weeks) =>
              day
                ? t("dash.activity.day", {
                    count: day.count,
                    date: day.date.toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }),
                  })
                : t("dash.activity.total", { count: total, weeks })
            }
            ariaLabel={t("dash.activity.aria", { count: activity.counts.reduce((sum, n) => sum + n, 0), weeks: Math.round(activity.counts.length / 7) })}
            className="max-w-none rounded-[28px]"
          />
        </div>
      )}

      <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_23rem]">
      {/* Recent History */}
      <div className="dash-card rounded-[28px] border border-white/[0.08] bg-white/[0.03] p-5 sm:p-8">
        <div className="flex items-center justify-between gap-4 border-b border-[#2a2a2a] pb-6">
          <div>
            <h2 className="font-serif text-2xl text-[#fdfbf7]">{t("dash.recent")}</h2>
            <p className="mt-1 text-[10px] text-[#fdfbf7]/60 uppercase tracking-widest font-bold">
              {t("dash.recentHint")}
            </p>
          </div>
          <Link
            to="/app/comparisons"
            className="hidden sm:flex rounded-sm border border-[#333] bg-[#0c0b0a] px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 transition-colors hover:border-[#555] hover:text-[#fdfbf7]"
          >
            {t("dash.viewAll")}
          </Link>
        </div>

        {comparisonsError && (
          <div className="mt-6 rounded-sm border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-500">
            {comparisonsError}
          </div>
        )}

        {comparisonsLoading ? (
          <div className="mt-8 py-12 text-sm text-[#fdfbf7]/60 text-center font-serif italic animate-pulse">
            {t("dash.loadingRecords")}
          </div>
        ) : comparisons.length === 0 ? (
            <div className="mt-8 rounded-3xl border border-dashed border-white/10 bg-black/20 p-6 text-center sm:p-12">
              <div className="mb-8">
                <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-sm border border-orange-500/20 bg-orange-500/10 text-orange-400">
                  <GitCompareArrows className="h-8 w-8" />
                </div>
                <h3 className="font-serif text-2xl text-[#fdfbf7] mb-3">
                  {t("dash.firstTitle")}
                </h3>
              <p className="text-sm text-[#fdfbf7]/60 max-w-md mx-auto leading-relaxed">
                {t("dash.firstBody")}
              </p>
            </div>

            <div className="mb-8">
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#fdfbf7]/60 mb-4">
                {t("dash.tryExample")}
              </p>
              <div className="flex flex-wrap justify-center gap-2 max-w-xl mx-auto">
                {onboardingExamples.map((example) => (
                  <button
                    key={example}
                    onClick={() => {
                      captureEvent("onboarding_example_clicked", { example });
                      navigate(`/app/comparisons?q=${encodeURIComponent(example)}`);
                    }}
                    className="rounded-full border border-[#333] bg-[#111] px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 transition-all hover:border-orange-500/40 hover:bg-orange-500/10 hover:text-orange-400"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 max-w-2xl mx-auto">
              <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-5 text-center">
                <Scale className="h-5 w-5 text-[#fdfbf7]/60 mx-auto mb-3" />
                <p className="text-xs font-bold text-[#fdfbf7] mb-1">{t("dash.tip1.title")}</p>
                <p className="text-[10px] leading-relaxed text-[#fdfbf7]/60">{t("dash.tip1.body")}</p>
              </div>
              <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-5 text-center">
                <Zap className="h-5 w-5 text-orange-400 mx-auto mb-3" />
                <p className="text-xs font-bold text-[#fdfbf7] mb-1">{t("dash.tip2.title")}</p>
                <p className="text-[10px] leading-relaxed text-[#fdfbf7]/60">{t("dash.tip2.body")}</p>
              </div>
              <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-5 text-center">
                <ShieldCheck className="h-5 w-5 text-emerald-400 mx-auto mb-3" />
                <p className="text-xs font-bold text-[#fdfbf7] mb-1">{t("dash.tip3.title")}</p>
                <p className="text-[10px] leading-relaxed text-[#fdfbf7]/60">{t("dash.tip3.body")}</p>
              </div>
            </div>

            <Link
              to="/app/comparisons"
              className="inline-flex items-center gap-2 mt-8 rounded-sm bg-[#fdfbf7] px-6 py-3 text-[10px] font-bold uppercase tracking-widest text-black transition-colors hover:bg-[#e0e0e0]"
            >
              {t("dash.start")} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="mt-6 divide-y divide-[#2a2a2a]">
            {comparisons.map((comparison) => {
              return (
                <div
                  key={comparison.id}
                  className="dash-list-item flex flex-col gap-4 py-5 md:flex-row md:items-center md:justify-between group"
                >
                  <div className="min-w-0">
                    <Link to={`/app/comparisons/${comparison.id}`} className="font-serif text-lg text-[#fdfbf7] group-hover:text-orange-400 transition-colors truncate block">
                      {[comparison.entityA, comparison.entityB].filter(Boolean).join(" vs ") || comparison.query}
                    </Link>
                    <div className="mt-2 flex items-center gap-3 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
                      <span>{comparison.visibility === "public" || comparison.visibility === "private" ? t(`visibility.${comparison.visibility}`) : comparison.visibility}</span>
                      <span className="h-1 w-1 rounded-full bg-[#333]" />
                      <span>{t("dash.sourcesCount", { count: comparison.sourceCount })}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-6 shrink-0">
                    <div className="flex flex-col md:items-end gap-1.5">
                      <span
                        className={[
                          "inline-flex rounded-sm px-2 py-0.5 text-[8px] font-bold uppercase tracking-widest border",
                          comparison.status === "completed"
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                            : comparison.status === "failed"
                              ? "bg-red-500/10 text-red-400 border-red-500/20"
                              : "bg-[#222] text-[#fdfbf7]/60 border-[#333]",
                        ].join(" ")}
                      >
                        {statusLabel(t, comparison.status)}
                      </span>
                      <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
                        <Clock3 className="h-3 w-3" />
                        {formatTimestamp(comparison.updatedAt, lang)}
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-2 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity">
                      {comparison.visibility === "public" && (
                        <Link
                          to={`/compare/${comparison.slug}`}
                          className="flex h-8 w-8 items-center justify-center rounded-sm border border-[#333] bg-[#0c0b0a] text-[#fdfbf7]/60 hover:text-white hover:border-[#555] transition-colors"
                          title={t("dash.publicPage")}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* This week: comparisons run + scheduled re-checks */}
      <div className="dash-card xl:sticky xl:top-6">
        <WeekAgenda />
      </div>
      </div>
    </div>
  );
};

export default DashboardHome;
