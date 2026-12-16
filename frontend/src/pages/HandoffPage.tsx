import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { toast } from "sonner";
import { ArrowRight, ExternalLink, Loader2, ShieldCheck, Smartphone, XCircle } from "@/components/icons";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { isIosDevice } from "@/lib/pwa/push-sync";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useT } from "@/i18n";

interface ClaimResponse {
  ticketId: string;
  target: "comparison" | "compose" | "library" | "account";
  comparisonId: string | null;
  slug: string | null;
  query: string | null;
  weights: Record<string, number> | null;
  workspaceId: string | null;
  sourceDevice: "web" | "ios";
}

export default function HandoffPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const t = useT();
  usePageTitle(t("handoff.pageTitle"));
  const { user, isLoading: authLoading } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const onIos = isIosDevice();
  const nativeUrl = token ? `sideby://handoff/${encodeURIComponent(token)}` : "sideby://home";

  useGSAP(
    () =>
      runGsapMotion(() => {
        gsap.from(".handoff-shell", {
          opacity: 0,
          y: 16,
          duration: DURATION.short,
          ease: EASE.out,
          clearProps: "transform",
        });
      }),
    { scope: rootRef },
  );

  useEffect(() => {
    if (authLoading || !user || !token) return;
    let cancelled = false;

    const claim = async () => {
      try {
        const res = await apiFetch(buildApiUrl("/api/handoff/claim"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, platform: "web" }),
        });
        const data = (await res.json()) as ClaimResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || t("handoff.expired"));
        }
        if (cancelled) return;

        toast.success(
          data.sourceDevice === "ios"
            ? t("handoff.continuedFromIphone")
            : t("handoff.continuedFromDesktop"),
        );

        if (data.target === "comparison" && data.comparisonId) {
          navigate(`/app/comparisons/${encodeURIComponent(data.comparisonId)}`, {
            replace: true,
            state: {
              handoffWeights: data.weights ?? undefined,
              handoffFrom: data.sourceDevice,
            },
          });
          return;
        }
        if (data.target === "comparison" && data.slug) {
          navigate(`/compare/${encodeURIComponent(data.slug)}`, { replace: true });
          return;
        }
        if (data.target === "compose") {
          const qs = data.query ? `?q=${encodeURIComponent(data.query)}` : "";
          navigate(`/app/comparisons${qs}`, { replace: true });
          return;
        }
        if (data.target === "account") {
          navigate("/app/settings", { replace: true });
          return;
        }
        navigate("/app/library", { replace: true });
      } catch (claimErr) {
        if (cancelled) return;
        setError(claimErr instanceof Error ? claimErr.message : t("handoff.expired"));
      }
    };

    void claim();
    return () => {
      cancelled = true;
    };
  }, [authLoading, navigate, t, token, user]);

  const redirectBack = token ? `/handoff/${encodeURIComponent(token)}` : "/app";

  return (
    <div ref={rootRef} className="flex min-h-screen items-center justify-center bg-[#070605] px-4 text-[#fffaf1]">
      <div className="handoff-shell w-full max-w-md rounded-3xl border border-white/10 bg-[#0d0b0a] p-7 text-center shadow-[0_24px_70px_rgba(0,0,0,0.75)]">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-orange-400/25 bg-orange-500/10 text-orange-300">
          <Smartphone className="h-6 w-6" />
        </div>

        {onIos && (
          <a
            href={nativeUrl}
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-5 text-sm font-semibold text-black shadow-[0_8px_24px_rgba(250,204,21,0.28)]"
          >
            <span>{t("handoff.openNativeCta")}</span>
            <ExternalLink className="h-4 w-4" />
          </a>
        )}

        {error ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-center justify-center gap-2 text-sm text-red-300">
              <XCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <Link
              to="/app"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-medium text-white/85 hover:bg-white/[0.08]"
            >
              <span>{t("handoff.continueWebCta")}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : authLoading || user ? (
          <div className="mt-6 flex flex-col items-center gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-orange-300" />
            <p className="text-sm text-white/75">{t("handoff.claiming")}</p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] text-white/70">
              <ShieldCheck className="h-3.5 w-3.5 text-orange-300" />
              <span>{t("handoff.signInTitle")}</span>
            </div>
            <p className="text-xs leading-5 text-white/60">{t("handoff.signInBody")}</p>
            <Link
              to={`/auth/sign-in?redirect_url=${encodeURIComponent(redirectBack)}`}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-orange-300/30 bg-orange-500/15 px-5 text-sm font-semibold text-orange-100 hover:bg-orange-500/25"
            >
              <span>{t("handoff.signInCta")}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
