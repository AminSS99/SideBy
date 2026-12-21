import { useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, ChevronDown, ExternalLink, Mail } from "@/components/icons";
import { buildSnapSolveCancelUrl } from "@/lib/snapsolve-plans";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

export interface NoRefundPolicyBannerProps {
  compact?: boolean;
  className?: string;
}

/**
 * Visible pre-checkout strict No Refund Policy & cancellation email disclosure.
 * Rendered prominently before/beside paid CTAs (never hidden in a footnote).
 */
export function NoRefundPolicyBanner({
  compact = false,
  className,
}: NoRefundPolicyBannerProps) {
  const t = useT();

  return (
    <div
      data-testid="no-refund-policy-banner"
      role="note"
      aria-label={t("billing.policy.ariaLabel")}
      className={cn(
        "rounded-2xl border border-amber-300/30 bg-[linear-gradient(135deg,rgba(245,158,11,0.12)_0%,rgba(22,18,14,0.9)_62%,rgba(12,11,10,0.96)_100%)] text-left backdrop-blur-sm",
        compact ? "px-3.5 py-3" : "px-4 py-3.5 sm:px-5 sm:py-4",
        className,
      )}
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-amber-300/35 bg-amber-300/15 text-amber-200"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <p
              className={cn(
                "font-semibold text-amber-100",
                compact ? "text-xs leading-5" : "text-[13px] leading-5",
              )}
            >
              {t("billing.policy.headline")}
            </p>
            <p
              className={cn(
                "mt-0.5 flex items-center gap-1.5 text-white/75",
                compact ? "text-[11px] leading-4" : "text-xs leading-5",
              )}
            >
              <Mail className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
              <span>{t("billing.policy.cancelNote")}</span>
            </p>
          </div>
        </div>
        <Link
          to="/legal/refund"
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-amber-200/25 bg-amber-200/10 px-4 py-2 text-xs font-semibold text-amber-100 transition-[background-color,border-color,transform] duration-200 hover:border-amber-200/45 hover:bg-amber-200/20 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
        >
          {t("billing.policy.readLink")}
        </Link>
      </div>
    </div>
  );
}

const CANCEL_STEPS = [
  {
    step: "01",
    titleKey: "billing.policy.step1.title" as const,
    detailKey: "billing.policy.step1.detail" as const,
  },
  {
    step: "02",
    titleKey: "billing.policy.step2.title" as const,
    detailKey: "billing.policy.step2.detail" as const,
  },
  {
    step: "03",
    titleKey: "billing.policy.step3.title" as const,
    detailKey: "billing.policy.step3.detail" as const,
  },
] as const;

export interface ManageCancelControlProps {
  workspaceId?: string | null;
  compact?: boolean;
  defaultOpen?: boolean;
  className?: string;
}

/**
 * Animated "Manage or cancel plan" preview & Cockpit handoff linking safely to
 * https://snapsolve.ink/cockpit/#/subscription?from=sideby&action=cancel.
 */
export function ManageCancelControl({
  workspaceId = null,
  compact = false,
  defaultOpen = false,
  className,
}: ManageCancelControlProps) {
  const t = useT();
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(defaultOpen);
  const cancelUrl = buildSnapSolveCancelUrl({ workspaceId });

  return (
    <div
      data-testid="manage-cancel-control"
      className={cn(
        "overflow-hidden rounded-2xl border border-white/12 bg-[linear-gradient(160deg,rgba(255,255,255,0.045)_0%,rgba(12,11,10,0.95)_100%)] text-left",
        className,
      )}
    >
      <div
        className={cn(
          "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
          compact ? "p-3.5" : "p-4 sm:p-5",
        )}
      >
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="group flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-xl px-1 text-left transition-opacity duration-200 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <span className="min-w-0">
            <span className={cn("block font-semibold text-white", compact ? "text-xs" : "text-sm")}>
              {t("billing.policy.manageTitle")}
            </span>
            <span
              className={cn(
                "mt-0.5 block text-white/60",
                compact ? "text-[11px] leading-4" : "text-xs leading-5",
              )}
            >
              {t("billing.policy.manageSubtitle")}
            </span>
          </span>
          <motion.span
            aria-hidden="true"
            animate={{ rotate: expanded ? 180 : 0 }}
            transition={{ duration: reduced ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-white/75"
          >
            <ChevronDown className="h-4 w-4" />
          </motion.span>
        </button>

        <a
          href={cancelUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="manage-cancel-link"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-white/18 bg-white/[0.07] px-4 py-2 text-xs font-semibold text-white transition-[background-color,border-color,transform] duration-200 hover:border-amber-300/50 hover:bg-amber-400/15 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <span>{t("billing.policy.openCockpit")}</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="cancel-steps"
            initial={reduced ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: reduced ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "grid grid-cols-1 gap-2.5 border-t border-white/10 bg-black/25 sm:grid-cols-3",
              compact ? "p-3.5" : "p-4 sm:p-5",
            )}
          >
            {CANCEL_STEPS.map((item, idx) => (
              <motion.div
                key={item.step}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: reduced ? 0 : 0.24,
                  delay: reduced ? 0 : idx * 0.05,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-3"
              >
                <span className="text-[10px] font-bold tracking-[0.18em] text-emerald-300">
                  {item.step}
                </span>
                <p className="mt-1 text-xs font-semibold text-white">{t(item.titleKey)}</p>
                <p className="mt-1 text-[11px] leading-4 text-white/60">{t(item.detailKey)}</p>
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
