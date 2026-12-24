/**
 * The one screen for "we could not load your workspaces". It replaces the app
 * instead of redirecting, so the address the person asked for stays in the bar
 * and opens by itself once the server answers.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ArrowRight, RefreshCw } from "@/components/icons";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { brand } from "@/config/brand";
import { useAuth } from "@/contexts/AuthContext";
import { useWorkspace, type WorkspaceFailure } from "@/contexts/WorkspaceContext";
import { useT, type MessageKey } from "@/i18n";
import { DURATION, EASE, prefersReducedMotion } from "@/lib/motion";

const COPY: Record<WorkspaceFailure, { title: MessageKey; body: MessageKey }> = {
  service: { title: "wsp.down.service.title", body: "wsp.down.service.body" },
  offline: { title: "wsp.down.offline.title", body: "wsp.down.offline.body" },
  "signed-out": { title: "wsp.down.signedOut.title", body: "wsp.down.signedOut.body" },
};

/** Whole seconds until `at`, ticking once a second. Real schedule, never an estimate. */
function useSecondsUntil(at: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [at]);
  return at === null ? null : Math.max(0, Math.ceil((at - now) / 1000));
}

/** Two sides that lost their seam. While a check runs they reach for each other. */
function BrokenSeam({ checking }: { checking: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      if (typeof window.matchMedia !== "function" || prefersReducedMotion()) return;
      const timeline = gsap.timeline({ defaults: { duration: DURATION.medium, ease: EASE.settle } });
      timeline
        .to(".seam-left", { x: checking ? 9 : 0, rotate: checking ? 0 : -4 }, 0)
        .to(".seam-right", { x: checking ? -9 : 0, rotate: checking ? 0 : 4 }, 0)
        .to(".seam-line", { scaleY: checking ? 1 : 0.34, ease: checking ? EASE.settle : EASE.inOut }, 0);
    },
    { scope: root, dependencies: [checking] },
  );
  return (
    <div ref={root} aria-hidden="true" className="relative mx-auto flex h-28 w-52 items-center justify-center gap-7">
      <span className="seam-left h-24 w-[74px] -rotate-[4deg] rounded-2xl border border-white/15 bg-gradient-to-br from-white/[0.1] to-white/[0.02] shadow-[inset_0_1px_0_rgba(255,255,255,.16)]" />
      <span className="seam-line absolute left-1/2 top-1/2 -ml-px -mt-14 h-28 w-0.5 origin-center scale-y-[.34] rounded-full bg-yellow-400 shadow-[0_0_18px_rgba(250,204,20,.55)]" />
      <span className="seam-right h-24 w-[74px] rotate-[4deg] rounded-2xl border border-white/15 bg-gradient-to-bl from-white/[0.1] to-white/[0.02] shadow-[inset_0_1px_0_rgba(255,255,255,.16)]" />
    </div>
  );
}

export function WorkspaceUnavailable() {
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut } = useAuth();
  const { failure, isLoading, refresh, retryAt } = useWorkspace();
  const seconds = useSecondsUntil(retryAt);
  const kind = failure ?? "service";
  const copy = COPY[kind];

  const signInAgain = async () => {
    try {
      await signOut();
    } finally {
      navigate("/auth/sign-in", { replace: true, state: { from: location } });
    }
  };

  const primary =
    "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-yellow-300 to-yellow-500 px-6 text-sm font-bold text-[#11100e] shadow-[inset_0_1px_0_rgba(255,255,255,.55),0_14px_34px_-18px_rgba(250,204,20,.9)] transition-[transform,filter] duration-200 hover:brightness-105 active:scale-[.98] disabled:cursor-default disabled:opacity-70 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070605] sm:w-auto";

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#070605] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] text-[#fffaf1] sm:px-6">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link to="/" className="flex min-h-11 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300">
          <img src="/sideby-mark.png" alt="" className="h-9 w-9 rounded-xl object-contain" />
          <span className="font-serif text-lg">{brand.productName}</span>
        </Link>
        <LanguageSwitcher />
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center py-10 text-center">
        <BrokenSeam checking={isLoading} />
        <h1 className="mt-8 text-balance font-serif text-3xl tracking-tight sm:text-4xl">{t(copy.title)}</h1>
        <p className="mt-4 text-pretty text-base leading-7 text-[#a39c8f]">{t(copy.body)}</p>

        <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:flex-row">
          {kind === "signed-out" ? (
            <button type="button" className={primary} onClick={() => void signInAgain()}>
              {t("wsp.down.signIn")} <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button type="button" className={primary} disabled={isLoading} onClick={() => void refresh()}>
              <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin motion-reduce:animate-none" : ""}`} />
              {t(isLoading ? "wsp.down.checking" : "wsp.down.tryNow")}
            </button>
          )}
          <Link
            to="/"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl border border-white/15 px-6 text-sm font-semibold text-[#f6f4ee] transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300 sm:w-auto"
          >
            {t("wsp.down.home")}
          </Link>
        </div>

        {/* Fixed height, so the countdown never moves the buttons. */}
        <p className="mt-5 min-h-6 text-sm tabular-nums text-[#a39c8f]">
          {!isLoading && seconds !== null && seconds > 0 ? t("wsp.down.nextCheck", { n: seconds }) : ""}
        </p>
        {/* Announces state changes only; the ticking number above stays quiet. */}
        <p role="status" className="sr-only">{t(isLoading ? "wsp.down.checking" : copy.title)}</p>
      </main>
    </div>
  );
}

/** Shown above a page that still works from the last known workspaces. */
export function WorkspaceStaleNotice() {
  const t = useT();
  const { error, failure, isLoading, refresh } = useWorkspace();
  if (!error) return null;
  return (
    <div role="status" className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-100 sm:flex-row sm:items-center sm:justify-between">
      <span>{t(failure === "offline" ? "wsp.down.staleOffline" : "wsp.down.stale")}</span>
      <button
        type="button"
        disabled={isLoading}
        onClick={() => void refresh()}
        className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-amber-200/30 px-4 font-semibold transition-colors hover:bg-amber-200/10 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300"
      >
        {t(isLoading ? "wsp.down.checking" : "wsp.down.tryNow")}
      </button>
    </div>
  );
}
