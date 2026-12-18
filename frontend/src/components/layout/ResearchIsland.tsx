import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { StatusIsland, type IslandTask } from "@/components/kokonutui/status-island";
import { researchTitle, useResearchFeed } from "@/lib/research-feed";
import { useT } from "@/i18n";
import "./bottom-notices.css";

type Tracked = { id: string; detail: string; status: IslandTask["status"]; progress?: number };

const DONE_VISIBLE_MS = 6000;

/**
 * Reports comparisons that are researching in the background, app-wide. A run
 * that finishes this session turns into "ready" with an Open action; one the
 * reader stopped just leaves.
 */
export function ResearchIsland() {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [tracked, setTracked] = useState<Tracked[]>([]);
  const seenRunning = useRef(new Set<string>());
  const comparisons = useResearchFeed();

  useEffect(() => {
    if (!comparisons) return;
    const byId = new Map(comparisons.map((item) => [item.id, item]));
    setTracked((prev) => {
      const next: Tracked[] = [];
      // Keep the island's order stable: existing tasks first, new ones after.
      for (const task of prev) {
        const item = byId.get(task.id);
        if (!item) {
          if (task.status !== "running") next.push(task);
          continue;
        }
        byId.delete(task.id);
        if (item.status === "running") {
          next.push({ ...task, detail: researchTitle(item), status: "running", progress: (item.progress ?? 0) / 100 });
        } else if (seenRunning.current.has(item.id) && !item.stopped) {
          next.push({ ...task, detail: researchTitle(item), status: item.status === "completed" ? "done" : "error", progress: undefined });
        }
      }
      for (const item of byId.values()) {
        if (item.status !== "running") continue;
        next.push({ id: item.id, detail: researchTitle(item), status: "running", progress: (item.progress ?? 0) / 100 });
      }
      for (const task of next) if (task.status === "running") seenRunning.current.add(task.id);
      return next;
    });
  }, [comparisons]);

  // The detail page already shows its own live progress; don't repeat it there.
  const viewingId = /^\/app\/comparisons\/([^/?#]+)/.exec(pathname)?.[1] ?? null;

  // Opening a finished run's page counts as having seen it.
  useEffect(() => {
    if (!viewingId) return;
    setTracked((prev) => prev.filter((task) => task.id !== viewingId || task.status === "running"));
  }, [viewingId]);

  const dismiss = useCallback((id: string) => {
    setTracked((prev) => prev.filter((task) => task.id !== id));
  }, []);

  const tasks = useMemo<IslandTask[]>(
    () =>
      tracked
        .filter((task) => task.id !== viewingId)
        // The island shows its last task, so finished runs (which need the
        // reader) go last and running ones wait behind them.
        .sort((a, b) => Number(a.status !== "running") - Number(b.status !== "running"))
        .map((task) => ({
          id: task.id,
          detail: task.detail,
          status: task.status,
          progress: task.progress,
          label:
            task.status === "running"
              ? t("island.researching")
              : task.status === "done"
                ? t("island.ready")
                : t("island.failed"),
          action:
            task.status === "running"
              ? undefined
              : { label: t("island.open"), onClick: () => navigate(`/app/comparisons/${task.id}`) },
        })),
    [navigate, t, tracked, viewingId],
  );

  // Lift toasts above the island while it is on screen so they never cover it.
  const visible = tasks.length > 0;
  useEffect(() => {
    const root = document.documentElement;
    if (visible) root.style.setProperty("--sideby-island-offset", "3.25rem");
    else root.style.removeProperty("--sideby-island-offset");
    return () => {
      root.style.removeProperty("--sideby-island-offset");
    };
  }, [visible]);

  return (
    <div className="sideby-research-island">
      <StatusIsland
        tasks={tasks}
        onDismiss={dismiss}
        dismissAfter={DONE_VISIBLE_MS}
        labels={{ list: t("island.list"), pill: (summary, count) => t("island.pill", { summary, count }) }}
      />
    </div>
  );
}

export default ResearchIsland;
