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
  events: ClientSyncEvent[];
}

export const CROSS_DEVICE_SYNC_EVENT = "sideby:cross-device-sync";
export const CROSS_DEVICE_SYNC_RESET_EVENT = "sideby:cross-device-sync-reset";
const POLL_INTERVAL_MS = 60_000;

/**
 * Visibility-aware incremental delta sync loop. Polls `/api/sync/events?since=`
 * while the tab is visible and immediately catches up on foreground/focus so
 * work performed on iPhone or another browser reflects cleanly without manual reload.
 */
export function useCrossDeviceSync(enabled: boolean) {
  const queryClient = useQueryClient();
  const cursorRef = useRef<number>(0);
  const initializedRef = useRef(false);
  const inFlightRef = useRef(false);

  const pollOnce = useCallback(async () => {
    if (!enabled || inFlightRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;

    inFlightRef.current = true;
    try {
      const response = await apiFetch(
        buildApiUrl(`/api/sync/events?since=${cursorRef.current}`),
      );
      if (!response.ok) return;
      const data = (await response.json()) as SyncEventsResponse;
      const wasInitialized = initializedRef.current;
      initializedRef.current = true;
      const serverReset =
        Boolean(data.reset) || (typeof data.seq === "number" && data.seq < cursorRef.current);
      if (typeof data.seq === "number" && (serverReset || data.seq > cursorRef.current)) {
        cursorRef.current = data.seq;
      }
      const hasEvents = Array.isArray(data.events) && data.events.length > 0;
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
    } catch {
      // Transient network errors never break the UI; next interval catches up.
    } finally {
      inFlightRef.current = false;
    }
  }, [enabled, queryClient]);

  useEffect(() => {
    if (!enabled) {
      cursorRef.current = 0;
      initializedRef.current = false;
      return;
    }

    void pollOnce();
    const timer = window.setInterval(() => {
      void pollOnce();
    }, POLL_INTERVAL_MS);

    let lastWakeAt = 0;
    const onWake = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastWakeAt < 2_000) return;
      lastWakeAt = now;
      void pollOnce();
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, [enabled, pollOnce]);
}
