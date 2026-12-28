import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Popover from "@radix-ui/react-popover";
import { useNavigate } from "react-router-dom";
import { Bell, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";
import { apiJson, studioKeys, type AppNotification } from "@/lib/studioApi";
import { useResearchFeed } from "@/lib/research-feed";

type Inbox = { unread: number; notifications: AppNotification[] };

/** In-app inbox for price alerts, team decisions and fact flags. Re-read when cross-device sync reports a change. */
export function NotificationBell() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const inbox = useQuery({
    queryKey: studioKeys.notifications,
    // useCrossDeviceSync invalidates this query when the inbox changes.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: true,
    // A visit elsewhere may have missed a change the sync poll no longer reports.
    refetchOnMount: "always",
    refetchOnReconnect: "always",
    retry: false,
    queryFn: ({ signal }) => apiJson<Inbox>("/api/notifications?limit=20", { signal }),
  });
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: studioKeys.notifications });

  // A finished run writes to the inbox, so look as soon as one stops running.
  const feed = useResearchFeed();
  const running = useRef(new Set<string>());
  useEffect(() => {
    if (!feed) return;
    const finished = feed.some((item) => item.status !== "running" && running.current.has(item.id));
    running.current = new Set(feed.filter((item) => item.status === "running").map((item) => item.id));
    if (finished) void queryClient.invalidateQueries({ queryKey: studioKeys.notifications });
  }, [feed, queryClient]);
  const markRead = useMutation({ mutationFn: (id: string) => apiJson(`/api/notifications/${id}`, { method: "PATCH" }), onSuccess: invalidate });
  const dismiss = useMutation({ mutationFn: (id: string) => apiJson(`/api/notifications/${id}`, { method: "DELETE" }), onSuccess: invalidate });
  const readAll = useMutation({ mutationFn: () => apiJson("/api/notifications/read-all", { method: "POST" }), onSuccess: invalidate });

  // The inbox tables ship with migration 021; until then the endpoint errors and the bell stays hidden.
  if (inbox.isError) return null;
  const unread = inbox.data?.unread ?? 0;
  const items = inbox.data?.notifications ?? [];
  const relative = (iso: string) => {
    const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    if (Math.abs(minutes) < 60) return rtf.format(-minutes, "minute");
    if (Math.abs(minutes) < 1440) return rtf.format(-Math.round(minutes / 60), "hour");
    return rtf.format(-Math.round(minutes / 1440), "day");
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && Date.now() - inbox.dataUpdatedAt > 30_000) void inbox.refetch();
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/70 hover:bg-white/[0.06] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400"
          aria-label={unread > 0 ? t("st.inbox.labelUnread", { count: unread }) : t("st.inbox.label")}
        >
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-yellow-300 px-1 text-[9px] font-bold text-black">{unread > 9 ? "9+" : unread}</span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} className="z-[70] w-[min(22rem,calc(100vw-24px))] rounded-2xl border border-white/10 bg-[#0d0b0a] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
            <p className="text-sm font-semibold text-white">{t("st.inbox.title")}</p>
            {unread > 0 && (
              <button type="button" className="text-[11px] font-semibold text-yellow-200/80 hover:text-yellow-200" onClick={() => readAll.mutate()}>
                {t("st.inbox.readAll")}
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-white/60">{t("st.inbox.empty")}</p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto py-1">
              {items.map((item) => (
                <li key={item.id} className={cn("group flex gap-2 px-2", !item.read && "bg-yellow-300/[0.04]")}>
                  <button
                    type="button"
                    className="min-w-0 flex-1 rounded-lg px-2 py-2.5 text-left hover:bg-white/[0.04]"
                    onClick={() => {
                      if (!item.read) markRead.mutate(item.id);
                      if (item.link?.startsWith("/")) {
                        setOpen(false);
                        navigate(item.link);
                      }
                    }}
                  >
                    <p className="flex items-center gap-2 text-xs font-semibold text-white/90">
                      {!item.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-yellow-300" aria-hidden />}
                      <span className="truncate">{item.title}</span>
                    </p>
                    {item.body && <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-white/55">{item.body}</p>}
                    <p className="mt-1 text-[10px] text-white/60">{relative(item.createdAt)}</p>
                  </button>
                  <button
                    type="button"
                    className="my-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/[0.06] hover:text-white"
                    aria-label={t("st.inbox.dismiss")}
                    onClick={() => dismiss.mutate(item.id)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
