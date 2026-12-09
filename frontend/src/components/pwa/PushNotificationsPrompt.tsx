import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import { Bell, X } from "@/components/icons";
import { useAuth } from "@/contexts/AuthContext";
import { useT } from "@/i18n";
import { sendActivityHeartbeat } from "@/lib/pwa/activity";
import {
  enablePushOnThisDevice,
  fetchPushStatus,
  getCurrentSubscription,
  getDevicePushPref,
  getPushAvailability,
  isPromptSnoozed,
  isStandaloneDisplay,
  snoozePrompt,
  syncPushSubscription,
} from "@/lib/pwa/push-sync";

/** Give the launch intro and first paint room before asking anything. */
const PROMPT_DELAY_MS = 4000;

/**
 * Two jobs for the installed app (iPhone/iPad Home Screen app, Android app):
 *
 * 1. Silent re-sync: once signed in, keep this device's push subscription
 *    registered with the account (after sign-in, and when the browser
 *    rotates the subscription). Never prompts.
 * 2. One-tap opt-in: inside the installed app, offer to turn notifications
 *    on. Permission is only requested when the user taps "Turn on" (iOS
 *    requires a user gesture). "Not now" snoozes the card for two weeks.
 */
export function PushNotificationsPrompt() {
  const t = useT();
  const { user, isLoading } = useAuth();
  const { pathname } = useLocation();
  const userId = isLoading ? null : (user?.id ?? null);
  const inApp = pathname === "/app" || pathname.startsWith("/app/");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  // 1. Silent re-sync.
  useEffect(() => {
    if (!userId) return;
    void syncPushSubscription(userId);

    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown } | null;
      if (data?.type === "push-subscription-changed") void syncPushSubscription(userId);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [userId]);

  // Activity heartbeat: tells the server this person is around (so nudges go to
  // people who've been away) and attributes taps on a notification. Throttled.
  useEffect(() => {
    if (!userId || !inApp) return;
    void sendActivityHeartbeat();
    const onVisible = () => {
      if (document.visibilityState === "visible") void sendActivityHeartbeat();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [userId, inApp]);

  // 2. Installed-app opt-in card.
  useEffect(() => {
    setVisible(false);
    if (!userId || !inApp || !isStandaloneDisplay()) return;
    if (getPushAvailability() !== "supported" || Notification.permission === "denied") return;
    if (getDevicePushPref(userId) !== null || isPromptSnoozed()) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        // Re-check: the silent sync may have adopted an existing subscription.
        if (getDevicePushPref(userId) !== null) return;
        if (Notification.permission === "granted" && (await getCurrentSubscription())) return;
        const status = await fetchPushStatus();
        if (!cancelled && status?.configured) setVisible(true);
      })();
    }, PROMPT_DELAY_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [userId, inApp]);

  if (!visible) return null;

  const handleEnable = async () => {
    setBusy(true);
    try {
      const result = await enablePushOnThisDevice(userId);
      if (result.ok) {
        setVisible(false);
        toast.success(t("push.prompt.enabled"), { description: t("push.prompt.enabledBody") });
        return;
      }
      if (result.reason === "dismissed") {
        snoozePrompt();
        setVisible(false);
        return;
      }
      setVisible(false);
      toast.error(t("push.prompt.failed"), {
        description: result.reason === "denied" ? t("push.prompt.blocked") : result.message,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLater = () => {
    snoozePrompt();
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-labelledby="push-prompt-title"
      aria-describedby="push-prompt-body"
      className="w-full max-w-sm rounded-2xl border border-orange-500/25 bg-[#0c0b0a]/96 p-4 shadow-[0_0_40px_rgba(0,0,0,0.6)] backdrop-blur-xl"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-orange-500/15 text-orange-300">
          <Bell className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p id="push-prompt-title" className="text-sm font-bold text-[#fdfbf7]">
            {t("push.prompt.title")}
          </p>
          <p id="push-prompt-body" className="mt-1 text-xs leading-relaxed text-[#fdfbf7]/75">
            {t("push.prompt.body")}
          </p>
        </div>
        <button
          type="button"
          aria-label={t("push.prompt.later")}
          onClick={handleLater}
          disabled={busy}
          className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#fdfbf7]/70 transition-colors hover:bg-white/5 hover:text-[#fdfbf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={handleLater}
          disabled={busy}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-[#fdfbf7]/80 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 disabled:opacity-60"
        >
          {t("push.prompt.later")}
        </button>
        <button
          type="button"
          onClick={() => void handleEnable()}
          disabled={busy}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 px-4 text-xs font-semibold text-white transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 active:scale-[0.99] disabled:opacity-60 motion-reduce:transition-none"
        >
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          {t("push.prompt.enable")}
        </button>
      </div>
    </div>
  );
}
