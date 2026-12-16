import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { toast } from "sonner";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  Smartphone,
  X,
} from "@/components/icons";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { copyText } from "@/lib/clipboard";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { useT } from "@/i18n";
import { QrCodeSvg } from "./QrCodeSvg";

export interface MobileHandoffModalProps {
  open: boolean;
  onClose: () => void;
  target?: "comparison" | "compose" | "library" | "account";
  comparisonId?: string;
  slug?: string;
  query?: string;
  weights?: Record<string, number>;
  workspaceId?: string;
  title?: string;
}

interface HandoffResponse {
  id: string;
  token: string;
  status: "pending" | "claimed";
  expiresAt: string;
  webUrl: string;
  nativeUrl: string;
}

interface HandoffStatusResponse {
  id: string;
  status: "pending" | "claimed";
  claimedAt: string | null;
  claimedDevice: string | null;
  expiresAt: string;
}

export function MobileHandoffModal({
  open,
  onClose,
  target = "comparison",
  comparisonId,
  slug,
  query,
  weights,
  workspaceId,
  title,
}: MobileHandoffModalProps) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const [ticket, setTicket] = useState<HandoffResponse | null>(null);
  const [claimedDevice, setClaimedDevice] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "claimed" | "expired" | "error">("loading");
  const [secondsLeft, setSecondsLeft] = useState<number>(600);
  const [copied, setCopied] = useState(false);

  const generateTicket = useCallback(async () => {
    setStatus("loading");
    setClaimedDevice(null);
    try {
      const cleanWeights = weights
        ? Object.fromEntries(
            Object.entries(weights).filter(([, val]) => Number.isFinite(val) && val >= 0 && val <= 10),
          )
        : undefined;
      const response = await apiFetch(buildApiUrl("/api/handoff"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          ...(comparisonId ? { comparisonId } : {}),
          ...(slug ? { slug } : {}),
          ...(query ? { query } : {}),
          ...(cleanWeights && Object.keys(cleanWeights).length > 0 ? { weights: cleanWeights } : {}),
          ...(workspaceId ? { workspaceId } : {}),
          sourceDevice: "web",
        }),
      });
      if (!response.ok) {
        throw new Error(t("handoff.errorLoad"));
      }
      const data = (await response.json()) as HandoffResponse;
      setTicket(data);
      setStatus(data.status === "claimed" ? "claimed" : "ready");
      const diff = Math.max(0, Math.floor((new Date(data.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    } catch {
      setStatus("error");
    }
  }, [comparisonId, query, slug, t, target, weights, workspaceId]);

  useEffect(() => {
    if (!open) return;
    void generateTicket();
  }, [open, generateTicket]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // Countdown + status polling while pending
  useEffect(() => {
    if (!open || !ticket || status !== "ready") return;
    const countdownTimer = window.setInterval(() => {
      const remaining = Math.max(0, Math.floor((new Date(ticket.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        setStatus("expired");
      }
    }, 1000);

    const pollTimer = window.setInterval(async () => {
      try {
        const res = await apiFetch(buildApiUrl(`/api/handoff/${ticket.id}`));
        if (res.status === 404) {
          setStatus("expired");
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as HandoffStatusResponse;
        if (data.status === "claimed") {
          setClaimedDevice(data.claimedDevice || "iPhone");
          setStatus("claimed");
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 2500);

    return () => {
      window.clearInterval(countdownTimer);
      window.clearInterval(pollTimer);
    };
  }, [open, ticket, status]);

  useGSAP(
    () => {
      if (!open) return;
      return runGsapMotion(() => {
        gsap.fromTo(
          ".handoff-card",
          { opacity: 0, y: 14, scale: 0.97 },
          { opacity: 1, y: 0, scale: 1, duration: DURATION.short, ease: EASE.out, clearProps: "transform" },
        );
      });
    },
    { scope: rootRef, dependencies: [open] },
  );

  useGSAP(
    () => {
      if (!open || status !== "claimed") return;
      return runGsapMotion(() => {
        gsap.fromTo(
          ".handoff-claimed-badge",
          { opacity: 0, scale: 0.78 },
          { opacity: 1, scale: 1, duration: 0.5, ease: EASE.pop, clearProps: "transform" },
        );
      });
    },
    { scope: rootRef, dependencies: [open, status] },
  );

  if (!open || typeof document === "undefined") return null;

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  const handleCopy = async () => {
    if (!ticket) return;
    await copyText(ticket.webUrl);
    setCopied(true);
    toast.success(t("handoff.copied"));
    window.setTimeout(() => setCopied(false), 1800);
  };

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-handoff-title"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="handoff-card relative w-full max-w-md overflow-hidden rounded-3xl border border-orange-300/20 bg-[#0d0b0a] p-6 text-[#fffaf1] shadow-[0_30px_90px_rgba(0,0,0,0.85)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-orange-400/15 blur-3xl"
        />

        <div className="relative flex items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-orange-300">
              <Smartphone className="h-3.5 w-3.5" />
              {t("handoff.modalEyebrow")}
            </p>
            <h2 id="mobile-handoff-title" className="mt-1.5 font-serif text-2xl tracking-tight text-[#fffaf1]">
              {title || t("handoff.modalTitle")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("handoff.close")}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="relative mt-2 text-xs leading-5 text-white/65">{t("handoff.modalSubtitle")}</p>

        <div className="relative mt-5 flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#070605] p-5">
          {status === "loading" && (
            <div className="flex h-[216px] flex-col items-center justify-center gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-orange-300" />
              <span className="text-xs text-white/55">{t("handoff.claiming")}</span>
            </div>
          )}

          {status === "error" && (
            <div className="flex h-[216px] flex-col items-center justify-center gap-4 text-center">
              <p className="text-sm text-amber-200">{t("handoff.errorLoad")}</p>
              <button
                type="button"
                onClick={() => void generateTicket()}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-orange-300/30 bg-orange-500/15 px-4 text-xs font-semibold text-orange-200 hover:bg-orange-500/25"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t("handoff.refreshQr")}
              </button>
            </div>
          )}

          {status === "expired" && (
            <div className="flex h-[216px] flex-col items-center justify-center gap-4 text-center">
              <p className="text-sm text-white/75">{t("handoff.expired")}</p>
              <button
                type="button"
                onClick={() => void generateTicket()}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 text-xs font-semibold text-black"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t("handoff.refreshQr")}
              </button>
            </div>
          )}

          {status === "claimed" && (
            <div className="handoff-claimed-badge flex h-[216px] flex-col items-center justify-center gap-3 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <p className="font-serif text-xl text-[#fffaf1]">
                {t("handoff.claimedTitle", { device: claimedDevice || "iPhone" })}
              </p>
              <p className="max-w-xs text-xs leading-5 text-white/65">{t("handoff.claimedBody")}</p>
            </div>
          )}

          {status === "ready" && ticket && (
            <>
              <div className="rounded-2xl border border-orange-200/20 bg-[#fffaf1] p-2.5 shadow-[0_12px_40px_rgba(250,204,21,0.14)]">
                <QrCodeSvg value={ticket.webUrl} size={196} label={t("handoff.qrAlt")} />
              </div>
              <div className="mt-4 flex items-center gap-2 text-xs text-white/65">
                <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
                <span>{t("handoff.waiting")}</span>
                <span className="text-white/35">·</span>
                <span className="tabular-nums text-white/55">
                  {t("handoff.expiresIn", { minutes: mins, seconds: secs })}
                </span>
              </div>
            </>
          )}
        </div>

        {ticket && status !== "error" && (
          <div className="relative mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 text-xs font-semibold text-white/85 transition-colors hover:border-orange-300/30 hover:text-white"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{t("handoff.copyLink")}</span>
            </button>
            <a
              href={ticket.nativeUrl}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-orange-400/30 bg-orange-500/15 px-3 text-xs font-semibold text-orange-200 transition-colors hover:bg-orange-500/25"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{t("handoff.openApp")}</span>
            </a>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
