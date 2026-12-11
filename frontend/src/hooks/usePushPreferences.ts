import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";

export type PushFrequency = "off" | "light" | "balanced" | "lively";

export interface PushPreferences {
  frequency: PushFrequency;
  allowResults: boolean;
  allowSuggestions: boolean;
  allowReminders: boolean;
  allowDiscoveries: boolean;
}

const DEFAULTS: PushPreferences = {
  frequency: "balanced",
  allowResults: true,
  allowSuggestions: true,
  allowReminders: true,
  allowDiscoveries: true,
};

/**
 * Server-backed notification preferences with optimistic updates: the control
 * moves immediately and rolls back (with a toast) if the save fails.
 */
export function usePushPreferences(enabled: boolean) {
  const [preferences, setPreferences] = useState<PushPreferences>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const latest = useRef(preferences);
  latest.current = preferences;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await apiFetch(buildApiUrl("/api/push/preferences"), { signal: controller.signal });
        if (!response.ok) return;
        const body = (await response.json()) as { preferences?: PushPreferences };
        if (body.preferences) setPreferences({ ...DEFAULTS, ...body.preferences });
      } catch {
        // Defaults stay in place; saving will surface any real problem.
      } finally {
        if (!controller.signal.aborted) setLoaded(true);
      }
    })();
    return () => controller.abort();
  }, [enabled]);

  const update = useCallback(async (patch: Partial<PushPreferences>) => {
    const previous = latest.current;
    setPreferences({ ...previous, ...patch });
    setSaving(true);
    try {
      const response = await apiFetch(buildApiUrl("/api/push/preferences"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!response.ok) throw new Error("save-failed");
      const body = (await response.json()) as { preferences?: PushPreferences };
      if (body.preferences) setPreferences({ ...DEFAULTS, ...body.preferences });
      // Discoveries follow these switches immediately: drop cached cards (every
      // language) when silenced, refetch when switched back on.
      if (patch.allowDiscoveries === false || patch.frequency === "off") {
        queryClient.setQueriesData({ queryKey: ["discovery"] }, null);
      } else if (patch.allowDiscoveries === true || patch.frequency !== undefined) {
        void queryClient.invalidateQueries({ queryKey: ["discovery"] });
      }
    } catch {
      setPreferences(previous);
      toast.error("Couldn't save your notification settings", { description: "Check your connection and try again." });
    } finally {
      setSaving(false);
    }
  }, [queryClient]);

  return { preferences, loaded, saving, update };
}
