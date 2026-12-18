import { useState } from "react";
import { Bell, CheckCircle2, Loader2 } from "@/components/icons";
import { useT } from "@/i18n";
import { enablePushOnThisDevice, getDevicePushPref, getPushAvailability } from "@/lib/pwa/push-sync";

/**
 * Says honestly how the person will hear about a finished run, and offers push
 * where this device supports it. The inbox row is written either way.
 */
export function NotifyWhenReady({ userId }: { userId: string }) {
  const t = useT();
  const availability = getPushAvailability();
  const permission = availability === "supported" ? Notification.permission : "denied";
  const [enabled, setEnabled] = useState(permission === "granted" && getDevicePushPref(userId) === "on");
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const enable = async () => {
    setWorking(true);
    setProblem(null);
    // Called straight from the tap: iOS only shows the prompt for a gesture.
    const outcome = await enablePushOnThisDevice(userId);
    setWorking(false);
    if (outcome.ok) setEnabled(true);
    else setProblem(outcome.message ?? null);
  };

  if (enabled) {
    return (
      <p className="flex items-center gap-2 text-xs text-emerald-300 animate-in fade-in zoom-in-95">
        <CheckCircle2 className="h-4 w-4 shrink-0" /> {t("exp.run.notifyOn")}
      </p>
    );
  }

  const canAsk = availability === "supported" && permission !== "denied";
  return (
    <div className="flex flex-col items-start gap-1.5">
      {canAsk && (
        <button
          type="button"
          onClick={() => void enable()}
          disabled={working}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-orange-300/30 bg-orange-400/10 px-4 text-xs font-semibold text-orange-200 transition-colors hover:bg-orange-400/20 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
        >
          {working ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bell className="h-3.5 w-3.5" />}
          {t("exp.run.notify")}
        </button>
      )}
      <p className="max-w-md text-[11px] leading-4 text-white/45">
        {problem ??
          (availability === "ios-needs-install"
            ? t("exp.run.notifyInstall")
            : canAsk
              ? t("exp.run.inbox")
              : t("exp.run.notifyBlocked"))}
      </p>
    </div>
  );
}
