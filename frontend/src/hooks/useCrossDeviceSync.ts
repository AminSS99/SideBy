import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { studioKeys } from "@/lib/studioApi";

export interface ClientSyncEvent {
  seq: number;
  type:
    | "comparison.created"
    | "comparison.progress"
    | "comparison.completed"
    | "comparison.failed"
    | "comparison.updated"
    | "priority_profile.updated"
    | "collection.updated"
    | "handoff.claimed";
  entityId: string;
  timestamp: string;
  source?: "web" | "ios" | "server";
  meta?: Record<string, string | number | boolean | null>;
}

interface SyncEventsResponse {
  seq: number;
  serverTime: string;
  reset?: boolean;
  /** Changes whenever the notification inbox does. Absent on older servers. */
  inbox?: number;
  events: ClientSyncEvent[];
}

export const CROSS_DEVICE_SYNC_EVENT = "sideby:cross-device-sync";
export const CROSS_DEVICE_SYNC_RESET_EVENT = "sideby:cross-device-sync-reset";
const POLL_INTERVAL_MS = 60_000;
/** Untouched this long, a visible tab polls less often. */
const IDLE_AFTER_MS = 5 * 60_000;
const MAX_IDLE_INTERVAL_MS = 4 * 60_000;
/** Without the server's inbox signal the inbox is re-read this often. */
const INBOX_FALLBACK_MS = 120_000;
/** With it, people who are actively here still get a slow safety re-read. */
const INBOX_RECONCILE_MS = 10 * 60_000;
/** A change this recent may have landed between the inbox read and the first poll. */
const INBOX_RECENT_MS = 2 * 60_000;
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"] as const;
const CHANNEL_NAME = "sideby:sync";

interface SharedSync {
  userId: string;
  since: number;
  data: SyncEventsResponse;
}

/**
 * Visibility-aware incremental delta sync loop. Polls `/api/sync/events?since=`
 * while the tab is visible and immediately catches up on foreground/focus so
 * work performed on iPhone or another browser reflects cleanly without manual reload.
 *
 * Visible windows of the same account share each answer, an untouched tab backs
 * off, and the next touch, focus, reconnect or push catches up at once.
 */
export function useCrossDeviceSync(enabled: boolean, userId = "") {
  const queryClient = useQueryClient();
  const cursorRef = useRef<number>(0);
  const initializedRef = useRef(false);
  const inFlightRef = useRef(false);
  // Raised on sign-out or account switch so late answers are ignored.
  const generationRef = useRef(0);
  const inboxRef = useRef(0);
  const inboxReadAtRef = useRef(Date.now());

  const refreshInbox = useCallback(() => {
    inboxReadAtRef.current = Date.now();
    void queryClient.invalidateQueries({ queryKey: studioKeys.notifications });
  }, [queryClient]);

  const applySnapshot = useCallback(
    (data: SyncEventsResponse) => {
      const wasInitialized = initializedRef.current;
      initializedRef.current = true;
      const serverReset =
        Boolean(data.reset) || (typeof data.seq === "number" && data.seq < cursorRef.current);
      if (typeof data.seq === "number" && (serverReset || data.seq > cursorRef.current)) {
        cursorRef.current = data.seq;
      }
      const hasEvents = Array.isArray(data.events) && data.events.length > 0;

      if (typeof data.inbox === "number") {
        const changed = wasInitialized
          ? data.inbox !== inboxRef.current
          : Date.now() - data.inbox < INBOX_RECENT_MS;
        inboxRef.current = data.inbox;
        if (changed || serverReset || Date.now() - inboxReadAtRef.current >= INBOX_RECONCILE_MS) {
          refreshInbox();
        }
      } else if (Date.now() - inboxReadAtRef.current >= INBOX_FALLBACK_MS) {
        refreshInbox();
      }
      // Skip first baseline read so initial mount doesn't spam invalidations,
      // even when the initial baseline cursor is 0.
      if (!wasInitialized || (!hasEvents && !serverReset)) {
        return;
      }

      const invalidatedComparisons = new Set<string>();
      const invalidatedCollections = new Set<string>();
      let invalidateHistory = serverReset;
      let invalidateProfiles = serverReset;
      let invalidateCollections = serverReset;

      if (hasEvents) {
        for (const evt of data.events) {
          if (evt.type.startsWith("comparison.")) {
            invalidatedComparisons.add(evt.entityId);
            if (evt.type !== "comparison.progress") invalidateHistory = true;
          } else if (evt.type === "priority_profile.updated") {
            invalidateProfiles = true;
          } else if (evt.type === "collection.updated") {
            invalidateCollections = true;
            if (evt.entityId) invalidatedCollections.add(evt.entityId);
            if (evt.meta && typeof evt.meta.comparisonId === "string" && evt.meta.comparisonId) {
              invalidatedComparisons.add(evt.meta.comparisonId);
            }
          }
        }
      }

      for (const comparisonId of invalidatedComparisons) {
        void queryClient.invalidateQueries({ queryKey: ["app-comparison", comparisonId] });
        void queryClient.invalidateQueries({ queryKey: ["comparison-versions", comparisonId] });
        void queryClient.invalidateQueries({ queryKey: studioKeys.collections(comparisonId) });
      }
      if (serverReset) {
        void queryClient.invalidateQueries({ queryKey: ["app-comparison"] });
        void queryClient.invalidateQueries({ queryKey: ["comparison-versions"] });
      }
      if (invalidateHistory) {
        void queryClient.invalidateQueries({ queryKey: ["comparisons"] });
        void queryClient.invalidateQueries({ queryKey: ["studio", "library"] });
      }
      if (invalidateProfiles) {
        void queryClient.invalidateQueries({ queryKey: studioKeys.profiles });
      }
      if (invalidateCollections) {
        void queryClient.invalidateQueries({ queryKey: ["studio", "collections"] });
        for (const collectionId of invalidatedCollections) {
          void queryClient.invalidateQueries({ queryKey: studioKeys.collection(collectionId) });
        }
      }

      if (typeof window !== "undefined") {
        if (serverReset) {
          window.dispatchEvent(
            new CustomEvent<{ seq: number }>(CROSS_DEVICE_SYNC_RESET_EVENT, {
              detail: { seq: cursorRef.current },
            }),
          );
        }
        if (hasEvents) {
          window.dispatchEvent(
            new CustomEvent<ClientSyncEvent[]>(CROSS_DEVICE_SYNC_EVENT, {
              detail: data.events,
            }),
          );
        }
      }
    },
    [queryClient, refreshInbox],
  );

  const pollOnce = useCallback(async () => {
    if (!enabled || inFlightRef.current) return null;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return null;

    inFlightRef.current = true;
    const generation = generationRef.current;
    try {
      const since = cursorRef.current;
      const response = await apiFetch(buildApiUrl(`/api/sync/events?since=${since}`));
      if (!response.ok) return null;
      const data = (await response.json()) as SyncEventsResponse;
      if (generation !== generationRef.current) return null;
      applySnapshot(data);
      return { userId, since, data } satisfies SharedSync;
    } catch {
      // Transient network errors never break the UI; next interval catches up.
      return null;
    } finally {
      if (generation === generationRef.current) inFlightRef.current = false;
    }
  }, [applySnapshot, enabled, userId]);

  useEffect(() => {
    if (!enabled) return;

    const channel =
      userId && typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;
    let timer: number | undefined;
    let stopped = false;
    let interval = POLL_INTERVAL_MS;
    let lastActivityAt = Date.now();
    let lastWakeAt = 0;

    const schedule = () => {
      if (stopped) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void tick(), interval);
    };
    const tick = async () => {
      interval =
        Date.now() - lastActivityAt < IDLE_AFTER_MS
          ? POLL_INTERVAL_MS
          : Math.min(interval * 2, MAX_IDLE_INTERVAL_MS);
      schedule();
      const shared = await pollOnce();
      if (shared && !stopped) channel?.postMessage(shared);
    };
    const pollNow = () => {
      lastActivityAt = Date.now();
      interval = POLL_INTERVAL_MS;
      void tick();
    };

    const onWake = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastWakeAt < 2_000) return;
      lastWakeAt = now;
      pollNow();
    };
    const onActivity = () => {
      lastActivityAt = Date.now();
      // Only a tab that had backed off needs to catch up.
      if (interval > POLL_INTERVAL_MS) pollNow();
    };
    const onPush = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type !== "sideby:push-received") return;
      refreshInbox();
      pollNow();
    };
    if (channel) {
      channel.onmessage = (event: MessageEvent<SharedSync>) => {
        const shared = event.data;
        if (shared.userId !== userId || document.visibilityState === "hidden") return;
        // Usable only when it covers everything after this tab's own cursor.
        if (!initializedRef.current || shared.since > cursorRef.current) return;
        // An answer older than ours is late, not a server reset.
        if (!shared.data.reset && shared.data.seq < cursorRef.current) return;
        const events = shared.data.events.filter((item) => item.seq > cursorRef.current);
        applySnapshot({ ...shared.data, events });
        schedule();
      };
    }

    void tick();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("online", pollNow);
    for (const name of ACTIVITY_EVENTS) {
      window.addEventListener(name, onActivity, { passive: true, capture: true });
    }
    const serviceWorker = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    serviceWorker?.addEventListener("message", onPush);

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      channel?.close();
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("online", pollNow);
      for (const name of ACTIVITY_EVENTS) {
        window.removeEventListener(name, onActivity, { capture: true });
      }
      serviceWorker?.removeEventListener("message", onPush);
      // A different account must not inherit this one's position.
      generationRef.current += 1;
      inFlightRef.current = false;
      cursorRef.current = 0;
      initializedRef.current = false;
      inboxRef.current = 0;
    };
  }, [applySnapshot, enabled, pollOnce, refreshInbox, userId]);
}
