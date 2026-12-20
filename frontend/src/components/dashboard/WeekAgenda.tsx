import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Radar } from "@/components/icons";
import { TasksEventsTimeline, type AgendaItem } from "@/components/ui/tasks-events-timeline";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { useI18n } from "@/i18n";

type ComparisonRow = {
  id: string;
  query: string;
  status: "running" | "completed" | "failed";
  sourceCount: number;
  updatedAt: string;
  entityA: string | null;
  entityB: string | null;
};

type WatchlistRow = {
  id: string;
  name: string;
  comparisonId: string | null;
  status: "active" | "paused";
  nextRunAt: string | null;
};

type Linked = AgendaItem & { href: string };

// Browsers often ship without Azerbaijani date names, so spell them out.
const AZ_CALENDAR = {
  weekdaysShort: ["B.e.", "Ç.a.", "Ç.", "C.a.", "C.", "Ş.", "B."],
  weekdaysLong: ["Bazar ertəsi", "Çərşənbə axşamı", "Çərşənbə", "Cümə axşamı", "Cümə", "Şənbə", "Bazar"],
  monthsShort: ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avq", "sen", "okt", "noy", "dek"],
  monthsLong: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"],
};

function weekBounds(now: Date) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start: start.getTime(), end: end.getTime() };
}

function place(date: Date) {
  return { day: (date.getDay() + 6) % 7, minutes: date.getHours() * 60 + date.getMinutes() };
}

/**
 * "This week" on the dashboard: comparisons the user ran this week, placed
 * at the time they last updated, plus scheduled monitor re-checks.
 * Selecting an item opens its comparison.
 */
export function WeekAgenda({ className }: { className?: string }) {
  const { t, lang, locale } = useI18n();
  const navigate = useNavigate();
  const [comparisons, setComparisons] = useState<ComparisonRow[]>([]);
  const [watchlists, setWatchlists] = useState<WatchlistRow[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [compRes, watchRes] = await Promise.allSettled([
        apiFetch(buildApiUrl("/api/comparisons?limit=50")),
        apiFetch(buildApiUrl("/api/watchlists")),
      ]);
      if (!mounted) return;
      if (compRes.status === "fulfilled" && compRes.value.ok) {
        const data = (await compRes.value.json()) as { comparisons?: ComparisonRow[] };
        if (mounted) setComparisons(Array.isArray(data.comparisons) ? data.comparisons : []);
      } else if (mounted) {
        setFailed(true);
      }
      // Monitors are optional: a failure here just leaves re-checks off the agenda.
      if (watchRes.status === "fulfilled" && watchRes.value.ok) {
        const data = (await watchRes.value.json()) as { watchlists?: WatchlistRow[] };
        if (mounted) setWatchlists(Array.isArray(data.watchlists) ? data.watchlists : []);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const items = useMemo<Linked[]>(() => {
    const { start, end } = weekBounds(new Date());
    const inWeek = (iso: string | null) => {
      if (!iso) return null;
      const date = new Date(iso);
      const time = date.getTime();
      return Number.isFinite(time) && time >= start && time < end ? date : null;
    };

    const runs: Linked[] = comparisons.flatMap((row) => {
      const date = inWeek(row.updatedAt);
      if (!date) return [];
      const { day, minutes } = place(date);
      const title = row.entityA && row.entityB ? `${row.entityA} vs ${row.entityB}` : row.query;
      const meta =
        row.status === "running"
          ? t("dash.week.running")
          : row.status === "failed"
            ? t("dash.week.failed")
            : t("dash.week.sources", { count: row.sourceCount });
      return [
        {
          id: `c-${row.id}`,
          type: "event" as const,
          title,
          day,
          start: Math.min(minutes, 24 * 60 - 60),
          end: Math.min(minutes + 60, 24 * 60),
          meta,
          tone: row.status === "completed" ? ("yellow" as const) : row.status === "failed" ? ("rose" as const) : ("gray" as const),
          live: row.status === "running",
          href: `/app/comparisons/${row.id}`,
        },
      ];
    });

    const checks: Linked[] = watchlists.flatMap((row) => {
      const date = row.status === "active" ? inWeek(row.nextRunAt) : null;
      if (!date || !row.comparisonId) return [];
      const { day, minutes } = place(date);
      return [
        {
          id: `w-${row.id}`,
          type: "task" as const,
          title: t("dash.week.recheck", { name: row.name }),
          day,
          start: Math.min(minutes, 24 * 60 - 30),
          end: Math.min(minutes + 30, 24 * 60),
          tone: "sky" as const,
          icon: <Radar aria-hidden="true" />,
          href: `/app/comparisons/${row.comparisonId}`,
        },
      ];
    });

    return [...runs, ...checks];
  }, [comparisons, watchlists, t]);

  return (
    <TasksEventsTimeline
      items={items}
      locale={locale}
      className={className}
      onItemSelect={(item) => {
        const target = items.find((candidate) => candidate.id === item.id);
        if (target) navigate(target.href);
      }}
      labels={{
        title: t("dash.week.title"),
        summary: ({ events, tasks }) => t("dash.week.summary", { runs: events, checks: tasks }),
        empty: failed ? t("dash.week.error") : t("dash.week.empty"),
        dayTabs: t("dash.week.days"),
        calendar: lang === "az" ? AZ_CALENDAR : undefined,
      }}
    />
  );
}
