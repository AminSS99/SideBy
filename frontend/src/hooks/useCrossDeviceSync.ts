import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";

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
  events: ClientSyncEvent[];
}

export const CROSS_DEVICE_SYNC_EVENT = "sideby:cross-device-sync";
const POLL_INTERVAL_MS = 12_000;

/**
 * Visibility-aware incremental delta sync loop. Polls `/api/sync/events?since=`
 * while the tab is visible and immediately catches up on foreground/focus so
 * work performed on iPhone or another browser reflects cleanly without manual reload.
 */
export function useCrossDeviceSync(enabled: boolean) {
  const queryClient = useQueryClient();
  const cursorRef = useRef<number>(0);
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
      if (typeof data.seq === "number" && data.seq > cursorRef.current) {
        // Skip first baseline read so initial mount doesn't spam invalidations.
        const hadCursor = cursorRef.current > 0;
        cursorRef.current = data.seq;
        if (!hadCursor || !Array.isArray(data.events) || data.events.length === 0) {
          return;
        }
      } else if (!Array.isArray(data.events) || data.events.length === 0) {
        return;
      }

      const invalidatedComparisons = new Set<string>();
      let invalidateHistory = false;
      let invalidateProfiles = false;
      let invalidateCollections = false;

      for (const evt of data.events) {
        if (evt.type.startsWith("comparison.")) {
          invalidatedComparisons.add(evt.entityId);
          if (evt.type !== "comparison.progress") invalidateHistory = true;
        } else if (evt.type === "priority_profile.updated") {
          invalidateProfiles = true;
        } else if (evt.type === "collection.updated") {
          invalidateCollections = true;
        }
      }

      for (const comparisonId of invalidatedComparisons) {
        void queryClient.invalidateQueries({ queryKey: ["app-comparison", comparisonId] });
      }
      if (invalidateHistory) {
        void queryClient.invalidateQueries({ queryKey: ["comparisons"] });
      }
      if (invalidateProfiles) {
        void queryClient.invalidateQueries({ queryKey: ["priority-profiles"] });
      }
      if (invalidateCollections) {
        void queryClient.invalidateQueries({ queryKey: ["collections"] });
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent<ClientSyncEvent[]>(CROSS_DEVICE_SYNC_EVENT, {
            detail: data.events,
          }),
        );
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
      return;
    }

    void pollOnce();
    const timer = window.setInterval(() => {
      void pollOnce();
    }, POLL_INTERVAL_MS);

    const onWake = () => {
      if (document.visibilityState === "visible") {
        void pollOnce();
      }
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
