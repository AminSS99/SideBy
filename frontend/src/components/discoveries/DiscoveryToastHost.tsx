import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { X } from "@/components/icons";
import { DiscoveryVisual } from "@/components/discoveries/DiscoveryVisual";
import { useDiscovery } from "@/hooks/useDiscovery";
import { useI18n } from "@/i18n";

export const IDLE_BEFORE_TOAST_MS = 45_000;
const TOAST_DURATION_MS = 14_000;
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"] as const;

/**
 * Toast variant for a user who is mid-session and idle. Never competes with the
 * card (the comparisons page shows it inline) and never fires twice for one
 * discovery in a session.
 */
export function DiscoveryToastHost() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { discovery, markShown, record } = useDiscovery();
  const announced = useRef<Set<string>>(new Set());
  const visibleToast = useRef<string | null>(null);
  const onCardPage = /^\/app\/?$|^\/app\/comparisons\/?$/.test(pathname);

  // Opting out (or any cache clear) also removes a toast that is already on screen.
  useEffect(() => {
    if (!discovery && visibleToast.current) {
      toast.dismiss(visibleToast.current);
      visibleToast.current = null;
    }
  }, [discovery]);

  useEffect(() => {
    if (!discovery || onCardPage || announced.current.has(discovery.id)) return;
    let timer: number | undefined;

    const show = () => {
      if (document.visibilityState !== "visible" || announced.current.has(discovery.id)) return;
      announced.current.add(discovery.id);
      let handled = false;
      markShown(discovery, "toast");
      visibleToast.current = `discovery-${discovery.id}`;
      toast.custom(
        (toastId) => (
          <div
            role="status"
            data-discovery-toast
            className="w-[calc(100vw-2rem)] max-w-[420px] overflow-hidden rounded-2xl border border-[#ff8a3d]/30 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(255,138,61,0.18),transparent_60%),linear-gradient(180deg,#15110e,#0c0b0a)] p-4 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)]"
          >
            <div className="flex items-start gap-3">
              <DiscoveryVisual a={discovery.visual.a} b={discovery.visual.b} size="sm" className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="break-words font-serif text-base leading-snug text-[#fffaf1]">{discovery.title}</p>
                <p className="mt-1 break-words text-xs leading-5 text-[#c9c9c6]">{discovery.body}</p>
              </div>
              <button
                type="button"
                aria-label={t("discoveries.dismiss")}
                onClick={() => {
                  handled = true;
                  toast.dismiss(toastId);
                  void record(discovery, "dismissed", "toast");
                }}
                className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#fdfbf7]/45 hover:bg-white/5 hover:text-[#fdfbf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8a3d]/80"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  handled = true;
                  toast.dismiss(toastId);
                  void record(discovery, "opened", "toast");
                  navigate(discovery.url);
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#ff8a3d] px-4 text-xs font-bold text-[#140a03] hover:bg-[#ffa05e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd9bd]"
              >
                {discovery.cta}
              </button>
              <button
                type="button"
                onClick={() => {
                  handled = true;
                  toast.dismiss(toastId);
                  void record(discovery, "not_interested", "toast");
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-full px-3 text-xs font-semibold text-[#fdfbf7]/60 hover:text-[#fdfbf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8a3d]/80"
              >
                {t("discoveries.notInterested")}
              </button>
            </div>
          </div>
        ),
        {
          id: `discovery-${discovery.id}`,
          duration: TOAST_DURATION_MS,
          onAutoClose: () => {
            handled = true;
          },
          onDismiss: () => {
            if (!handled) void record(discovery, "dismissed", "toast");
          },
        },
      );
    };

    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(show, IDLE_BEFORE_TOAST_MS);
    };

    arm();
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, arm, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, arm);
    };
  }, [discovery, onCardPage, markShown, record, navigate, t]);

  return null;
}
