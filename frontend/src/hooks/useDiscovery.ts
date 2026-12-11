import { useCallback, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { captureEvent } from "@/lib/posthog";
import { fetchCurrentDiscovery, sendDiscoveryEvent, type Discovery, type DiscoveryEvent } from "@/lib/discoveries";
import { safeSessionGet, safeSessionSet } from "@/lib/safe-storage";
import { useI18n } from "@/i18n";

const SHOWN_KEY = "sideby.discovery.shown";

const readShown = (): string[] => {
  const raw = safeSessionGet(SHOWN_KEY);
  return raw ? raw.split(",").filter(Boolean) : [];
};

/**
 * The open discovery for the signed-in user. The query key carries the user
 * id and language so a cached card never leaks across accounts or locales.
 * Analytics events carry only the kind and surface, never entity names.
 */
export function useDiscovery() {
  const { user } = useAuth();
  const { lang, t } = useI18n();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const queryKey = useMemo(() => ["discovery", userId, lang] as const, [userId, lang]);

  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchCurrentDiscovery(lang, signal),
    enabled: userId !== null,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const discovery = query.data ?? null;

  const clear = useCallback(() => {
    queryClient.setQueryData<Discovery | null>(queryKey, null);
  }, [queryClient, queryKey]);

  const markShown = useCallback(
    (current: Discovery, surface: "card" | "toast") => {
      const seen = readShown();
      if (seen.includes(`${current.id}:${surface}`)) return;
      safeSessionSet(SHOWN_KEY, [...seen, `${current.id}:${surface}`].slice(-20).join(","));
      void sendDiscoveryEvent(current.id, "shown");
      captureEvent("discovery_shown", { kind: current.kind, surface });
    },
    [],
  );

  const record = useCallback(
    async (current: Discovery, event: Exclude<DiscoveryEvent, "shown">, surface: "card" | "toast") => {
      clear();
      captureEvent(`discovery_${event}`, { kind: current.kind, surface });
      const ok = await sendDiscoveryEvent(current.id, event);
      if (event === "not_interested") {
        if (ok) toast.success(t("discoveries.notInterestedDone"));
        else toast.error(t("discoveries.notInterestedFailed"));
      }
      return ok;
    },
    [clear, t],
  );

  return { discovery, loading: query.isLoading, markShown, record };
}

/** Marks the discovery shown once its card is on screen. */
export function useMarkShownOnMount(
  discovery: Discovery | null,
  markShown: (current: Discovery, surface: "card" | "toast") => void,
  surface: "card" | "toast",
) {
  useEffect(() => {
    if (discovery) markShown(discovery, surface);
  }, [discovery, markShown, surface]);
}
