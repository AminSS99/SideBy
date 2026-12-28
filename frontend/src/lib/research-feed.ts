/**
 * One shared view of the reader's recent research, so the sidebar, drawer,
 * command palette and research island poll once between them. Polls only while
 * something is running and the tab is visible; forgets everything when the last
 * subscriber leaves (sign-out unmounts them all).
 */
import { useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { RESEARCH_STARTED_EVENT } from "@/lib/background-research";
import { CROSS_DEVICE_SYNC_EVENT, CROSS_DEVICE_SYNC_RESET_EVENT, type ClientSyncEvent } from "@/hooks/useCrossDeviceSync";

export type ResearchItem = {
  id: string;
  query: string;
  status: "running" | "completed" | "failed";
  progress: number | null;
  entityA: string | null;
  entityB: string | null;
  isFavorited?: boolean;
  folder?: string | null;
  tags?: string[];
  stopped?: boolean;
  updatedAt?: string;
};

const POLL_MS = 4000;
const LIMIT = 30;

let items: ResearchItem[] | null = null;
const listeners = new Set<() => void>();
let timer = 0;
let inFlight = false;
let again = false;
let generation = 0;

export const researchTitle = (item: ResearchItem) =>
  item.entityA && item.entityB ? `${item.entityA} vs ${item.entityB}` : item.query;

const emit = () => listeners.forEach((listener) => listener());

export async function refreshResearchFeed(): Promise<void> {
  if (listeners.size === 0) return;
  window.clearTimeout(timer);
  // A change during a request would be missed by its response: ask again after.
  if (inFlight) {
    again = true;
    return;
  }
  inFlight = true;
  const run = generation;
  try {
    const response = await apiFetch(buildApiUrl(`/api/comparisons?limit=${LIMIT}`));
    if (response.ok) {
      const data = (await response.json()) as { comparisons?: ResearchItem[] };
      if (run === generation) {
        items = data.comparisons ?? [];
        emit();
      }
    }
  } catch {
    // Best-effort: comparison pages show the authoritative state.
  } finally {
    if (run === generation) {
      inFlight = false;
      if (again) {
        again = false;
        void refreshResearchFeed();
      } else if (items?.some((item) => item.status === "running") && !document.hidden) {
        timer = window.setTimeout(() => void refreshResearchFeed(), POLL_MS);
      }
    }
  }
}

const refresh = () => void refreshResearchFeed();
const onSyncEvent = (event: Event) => {
  const events = (event as CustomEvent<ClientSyncEvent[] | undefined>).detail;
  if (!Array.isArray(events) || events.length === 0) {
    refresh();
    return;
  }
  const relevant = events.some(
    (item) => item.type.startsWith("comparison.") && item.type !== "comparison.progress",
  );
  if (relevant) refresh();
};
const onVisibility = () => {
  if (!document.hidden) refresh();
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener(RESEARCH_STARTED_EVENT, refresh);
    window.addEventListener(CROSS_DEVICE_SYNC_EVENT, onSyncEvent);
    window.addEventListener(CROSS_DEVICE_SYNC_RESET_EVENT, refresh);
    document.addEventListener("visibilitychange", onVisibility);
    refresh();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.clearTimeout(timer);
    window.removeEventListener(RESEARCH_STARTED_EVENT, refresh);
    window.removeEventListener(CROSS_DEVICE_SYNC_EVENT, onSyncEvent);
    window.removeEventListener(CROSS_DEVICE_SYNC_RESET_EVENT, refresh);
    document.removeEventListener("visibilitychange", onVisibility);
    generation += 1;
    items = null;
    inFlight = false;
    again = false;
  };
}

/** `null` until the first response arrives. */
export const useResearchFeed = () => useSyncExternalStore<ResearchItem[] | null>(subscribe, () => items, () => null);
