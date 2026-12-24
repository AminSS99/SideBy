import React, { useEffect, useState } from "react";
import { DiscoveryCard } from "@/components/discoveries/DiscoveryCard";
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
  GitCompareArrows,
} from "@/components/icons";
import { useAuth } from "@/contexts/AuthContext";
import { useProjects } from "@/contexts/ProjectsContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { localizeServerMessage } from "@/i18n/serverMessages";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { GlowCard } from "@/components/GlowCard";
import { AnimatedCounter } from "@/components/kokonutui/animated-counter";
import { BentoSpotlight } from "@/components/kokonutui/bento-spotlight";
import { ShimmerText } from "@/components/kokonutui/shimmer-text";
import { WeekAgenda } from "@/components/dashboard/WeekAgenda";
import { InstallAppButton } from "@/components/pwa/InstallAppButton";
import { CorbelRow, Land, RiseTitle } from "@/components/ui/corbel-motion";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";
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
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const { user, isConfigured } = useAuth();
  const { activeWorkspace, isLoading, workspaces } = useWorkspace();
  const { activeProject, projects, isLoading: projectsLoading } = useProjects();
  const [comparisons, setComparisons] = useState<ComparisonHistoryItem[]>([]);
  const [comparisonsLoading, setComparisonsLoading] = useState(true);
  const [comparisonsError, setComparisonsError] = useState<string | null>(null);
  const [comparisonsAttempt, setComparisonsAttempt] = useState(0);
  const activeWorkspaceId = activeWorkspace?.id ?? null;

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
          setComparisonsError(
            loadError instanceof Error ? localizeServerMessage(t, loadError.message) : t("dash.loadError"),
          );
        }
      } finally {
        if (mounted) setComparisonsLoading(false);
      }
    };

    void loadComparisons();
    return () => {
      mounted = false;
    };
  }, [activeWorkspaceId, comparisonsAttempt, isConfigured, t]);

  const stats = [
    {
      title: t("dash.stat.workspaces"),
      value: isLoading ? "-" : workspaces.length,
      desc: activeWorkspace?.name || t("dash.stat.workspacesNone"),
      icon: Layers3,
      color: "text-blue-400",
    },
    {
      title: t("dash.stat.projects"),
      value: projectsLoading ? "-" : projects.length,
      desc: activeProject?.name || t("dash.stat.projectsNone"),
      icon: FolderKanban,
      color: "text-emerald-400",
    },
    {
      title: t("dash.stat.comparisons"),
      // A failed load is "not known", never zero.
      value: comparisonsLoading || comparisonsError ? "-" : comparisons.length,
      desc: t("dash.stat.comparisonsDesc"),
      icon: Workflow,
      color: "text-orange-400",
    },
    {
      title: t("dash.stat.platform"),
      value: isConfigured ? t("dash.stat.live") : t("dash.stat.setup"),
      desc: isConfigured ? t("dash.stat.connected") : t("dash.stat.missing"),
      icon: Sparkles,
      color: "text-purple-400",
    },
  ];

  const greetingName =
    user?.fullName?.split(" ")[0] ||
    user?.email?.split("@")[0] ||
    t("dash.fallbackName");

  return (
    <div className="max-w-6xl space-y-6 sm:space-y-8" data-motion-owner="corbel">
      <DiscoveryCard />
      {/* Hero Header */}
      <Land i={0}>
        <div className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-gradient-to-br from-orange-500/[0.09] via-[#111]/80 to-fuchsia-500/[0.06] p-5 sm:p-8">
          <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-orange-500/10 blur-[70px]" />
          <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <ShimmerText
                as="p"
                tone="amber"
                className="text-[10px] font-bold uppercase tracking-[0.2em]"
              >
                {t("dash.kicker")}
              </ShimmerText>
              <RiseTitle
                as="h1"
                text={t("dash.title", { name: greetingName })}
                className="mt-3 max-w-2xl font-serif text-4xl tracking-tight text-[#fdfbf7] sm:text-5xl"
              />
              <p className="mt-4 max-w-xl text-sm leading-6 text-[#fdfbf7]/65">
                {t("dash.lede")}
              </p>
            </div>

            {/* Activity Summary */}
            <div className="flex shrink-0 flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              <InstallAppButton />
              <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-black/25 p-4 backdrop-blur-sm">
                <div>
                  <p className="mb-1 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/50">
                    {t("dash.totalRuns")}
                  </p>
                  <div className="flex items-center gap-2">
                    <Activity className="h-3.5 w-3.5 text-emerald-400" />
                    {comparisonsLoading ? (
                      <span className="text-xs text-[#fdfbf7]/60">{t("dash.loading")}</span>
                    ) : comparisonsError ? (
                      <span className="font-serif text-xl text-[#fdfbf7]">-</span>
                    ) : (
                      <>
                        <AnimatedCounter
                          value={comparisons.length}
                          duration={850}
                          className="font-serif text-xl text-[#fdfbf7]"
                        />
                        <span className="text-xs text-[#fdfbf7]/60">{t("dash.comparisonsUnit")}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Land>

      {/* Quick Actions (Preserved BentoSpotlight cards) */}
      <Land i={1}>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[1.35fr_1fr_1fr]">
          <BentoSpotlight
            tone="amber"
            className="col-span-2 rounded-3xl border-orange-400/20 bg-gradient-to-r from-orange-500/15 via-rose-500/10 to-fuchsia-500/10 hover:border-orange-400/45 hover:shadow-[0_18px_45px_rgba(0,0,0,.2)] lg:col-span-1"
          >
            <Link
              to="/app/comparisons"
              className="group flex h-full w-full items-center justify-between gap-4 p-5 sm:p-6"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-orange-400/25 bg-orange-400/15 text-orange-300 transition-colors group-hover:bg-orange-400/25">
                <Plus className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-orange-200 transition-colors">{t("dash.new")}</h3>
                <p className="mt-1 text-[10px] uppercase tracking-widest text-[#fdfbf7]/50">
                  {t("dash.newHint")}
                </p>
              </div>
              <ArrowRight className="h-4 w-4 text-orange-300 transition-transform group-hover:translate-x-1" />
            </Link>
          </BentoSpotlight>

          <BentoSpotlight
            tone="sky"
            className="rounded-3xl border-white/[0.08] bg-white/[0.035] hover:border-blue-400/35 hover:bg-blue-500/[0.06]"
          >
            <Link
              to="/app/uploads"
              className="group flex h-full min-h-36 w-full flex-col items-start justify-between gap-3 p-5"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-[#fdfbf7] transition-colors group-hover:border-blue-400/30 group-hover:text-blue-300">
                <UploadCloud className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#fdfbf7] transition-colors group-hover:text-blue-300">
                  {t("dash.upload")}
                </h3>
                <p className="mt-1 text-[9px] uppercase tracking-widest text-[#fdfbf7]/45">
                  {t("dash.uploadHint")}
                </p>
              </div>
            </Link>
          </BentoSpotlight>

          <BentoSpotlight
            tone="fuchsia"
            className="rounded-3xl border-white/[0.08] bg-white/[0.035] hover:border-fuchsia-400/35 hover:bg-fuchsia-500/[0.06]"
          >
            <Link
              to="/app/team"
              className="group flex h-full min-h-36 w-full flex-col items-start justify-between gap-3 p-5"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-[#fdfbf7] transition-colors group-hover:border-fuchsia-400/30 group-hover:text-fuchsia-300">
                <UserPlus className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#fdfbf7] transition-colors group-hover:text-fuchsia-300">
                  {t("dash.invite")}
                </h3>
                <p className="mt-1 text-[9px] uppercase tracking-widest text-[#fdfbf7]/45">
                  {t("dash.inviteHint")}
                </p>
              </div>
            </Link>
          </BentoSpotlight>
        </div>
      </Land>

      {/* Stats Grid (Preserved GlowCard + Corbel KPI Land + AnimatedCounter) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {stats.map((stat, idx) => (
          <Land key={stat.title} i={2 + idx} variant="kpi" className="h-full">
            <GlowCard className="h-full rounded-3xl p-4 sm:p-6">
              <stat.icon className={`h-5 w-5 ${stat.color}`} />
              <p className="mt-4 text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/50">
                {stat.title}
              </p>
              <h2 className="mt-2 font-serif text-3xl text-[#fdfbf7]">
                {typeof stat.value === "number" ? (
                  <AnimatedCounter value={stat.value} duration={850} />
                ) : (
                  stat.value
                )}
              </h2>
              <p className="mt-2 truncate text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/60">
                {stat.desc}
              </p>
            </GlowCard>
          </Land>
        ))}
      </div>

      {/* Recent History + Weekly Agenda */}
      <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <Land i={4}>
          <div className="rounded-[28px] border border-white/[0.08] bg-white/[0.03] p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2a2a2a] pb-6">
            <div className="min-w-0">
              <h2 className="font-serif text-2xl text-[#fdfbf7]">{t("dash.recent")}</h2>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/50">
                {t("dash.recentHint")}
              </p>
            </div>
            {!comparisonsLoading && comparisons.length > 0 && (
              <LiquidMetalButton
                to="/app/comparisons"
                mode="webgl"
                tint="sideby"
                className="shrink-0 text-[10px] font-bold uppercase tracking-widest"
              >
                {t("dash.viewAll")}
              </LiquidMetalButton>
            )}
          </div>

          {comparisonsError && (
            <div role="alert" className="mt-6 flex flex-col gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-200 sm:flex-row sm:items-center sm:justify-between">
              <span>{comparisonsError}</span>
              <button
                type="button"
                onClick={() => setComparisonsAttempt((attempt) => attempt + 1)}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-amber-200/30 px-4 font-semibold transition-colors hover:bg-amber-200/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300"
              >
                {t("wsp.down.tryNow")}
              </button>
            </div>
          )}

          {comparisonsLoading ? (
            <div className="mt-8 py-12 text-center font-serif text-sm italic text-[#fdfbf7]/40 animate-pulse">
              {t("dash.loadingRecords")}
            </div>
          ) : comparisonsError ? null : comparisons.length === 0 ? (
            <div className="mt-8 rounded-3xl border border-dashed border-white/10 bg-black/20 p-6 text-center sm:p-12">
              <div className="mb-8">
                <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-sm border border-orange-500/20 bg-orange-500/10 text-orange-400">
                  <GitCompareArrows className="h-8 w-8" />
                </div>
                <h3 className="mb-3 font-serif text-2xl text-[#fdfbf7]">
                  {t("dash.firstTitle")}
                </h3>
                <p className="mx-auto max-w-md text-sm leading-relaxed text-[#fdfbf7]/60">
                  {t("dash.firstBody")}
                </p>
              </div>

              <div className="mb-8">
                <p className="mb-4 text-[9px] font-bold uppercase tracking-[0.2em] text-[#fdfbf7]/60">
                  {t("dash.tryExample")}
                </p>
                <div className="mx-auto flex max-w-2xl flex-wrap justify-center gap-2.5">
                  {onboardingExamples.map((example) => (
                    <LiquidMetalButton
                      key={example}
                      mode="css"
                      tint="sideby"
                      onClick={() => {
                        captureEvent("onboarding_example_clicked", { example });
                        navigate(`/app/comparisons?q=${encodeURIComponent(example)}`);
                      }}
                      className="text-[11px] font-semibold tracking-wide"
                    >
                      {example}
                    </LiquidMetalButton>
                  ))}
                </div>
              </div>

              <div className="mx-auto grid max-w-2xl gap-4 sm:grid-cols-3">
                <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-5 text-center">
                  <Scale className="mx-auto mb-3 h-5 w-5 text-[#fdfbf7]/45" />
                  <p className="mb-1 text-xs font-bold text-[#fdfbf7]">{t("dash.tip1.title")}</p>
                  <p className="text-[10px] leading-relaxed text-[#fdfbf7]/55">{t("dash.tip1.body")}</p>
                </div>
                <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-5 text-center">
                  <Zap className="mx-auto mb-3 h-5 w-5 text-orange-400" />
                  <p className="mb-1 text-xs font-bold text-[#fdfbf7]">{t("dash.tip2.title")}</p>
                  <p className="text-[10px] leading-relaxed text-[#fdfbf7]/55">{t("dash.tip2.body")}</p>
                </div>
                <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-5 text-center">
                  <ShieldCheck className="mx-auto mb-3 h-5 w-5 text-emerald-400" />
                  <p className="mb-1 text-xs font-bold text-[#fdfbf7]">{t("dash.tip3.title")}</p>
                  <p className="text-[10px] leading-relaxed text-[#fdfbf7]/55">{t("dash.tip3.body")}</p>
                </div>
              </div>

              <div className="mt-8 flex justify-center">
                <LiquidMetalButton
                  to="/app/comparisons"
                  mode="webgl"
                  tint="sideby"
                  trailingIcon={<ArrowRight className="h-3.5 w-3.5" />}
                  className="text-[11px] font-bold uppercase tracking-widest"
                >
                  {t("dash.start")}
                </LiquidMetalButton>
              </div>
            </div>
          ) : (
            <div className="mt-6 divide-y divide-[#2a2a2a]">
              {comparisons.map((comparison, index) => {
                const comparisonTitle =
                  [comparison.entityA, comparison.entityB].filter(Boolean).join(" vs ") ||
                  comparison.query;

                return (
                  <CorbelRow
                    key={comparison.id}
                    i={index}
                    className="group -mx-2 flex flex-col gap-4 rounded-xl px-2 py-5 transition-colors hover:bg-white/[0.025] md:flex-row md:items-center md:justify-between"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/app/comparisons/${comparison.id}`}
                        className="block truncate font-serif text-lg text-[#fdfbf7] transition-colors group-hover:text-orange-400"
                      >
                        {comparisonTitle}
                      </Link>
                      <div className="mt-2 flex items-center gap-3 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/50">
                        <span>
                          {comparison.visibility === "public" || comparison.visibility === "private"
                            ? t(`visibility.${comparison.visibility}`)
                            : comparison.visibility}
                        </span>
                        <span className="h-1 w-1 rounded-full bg-[#333]" />
                        <span>{t("dash.sourcesCount", { count: comparison.sourceCount })}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-6 md:justify-end">
                      <div className="flex flex-col gap-1.5 md:items-end">
                        <span
                          className={[
                            "inline-flex rounded-sm border px-2 py-0.5 text-[8px] font-bold uppercase tracking-widest",
                            comparison.status === "completed"
                              ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400"
                              : comparison.status === "failed"
                                ? "border-red-500/20 bg-red-500/10 text-red-400"
                                : "border-[#333] bg-[#222] text-[#fdfbf7]/70",
                          ].join(" ")}
                        >
                          {statusLabel(t, comparison.status)}
                        </span>
                        <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/45">
                          <Clock3 className="h-3 w-3" />
                          {formatTimestamp(comparison.updatedAt, lang)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 opacity-100 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 md:opacity-0">
                        {comparison.visibility === "public" && (
                          <LiquidMetalButton
                            to={`/compare/${comparison.slug}`}
                            mode="css"
                            viewMode="icon"
                            tint="sideby"
                            icon={<ExternalLink className="h-4 w-4" />}
                            title={t("dash.publicPage")}
                            aria-label={`${t("dash.publicPage")}: ${comparisonTitle}`}
                          />
                        )}
                      </div>
                    </div>
                  </CorbelRow>
                );
              })}
            </div>
          )}
          </div>
        </Land>
        <Land i={5} className="xl:sticky xl:top-6">
          <WeekAgenda />
        </Land>
      </div>
    </div>
  );
};

export default DashboardHome;
