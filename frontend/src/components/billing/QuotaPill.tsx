import { Sparkles } from "@/components/icons";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { useOptionalBilling } from "@/contexts/BillingContext";
import { cn } from "@/lib/utils";

interface QuotaPillProps {
  compact?: boolean;
  className?: string;
}

const RING_R = 6.5;
const RING_C = 2 * Math.PI * RING_R;

/**
 * Persistent quota indicator inside workbench nav & mobile 390px header.
 * Features an animated SVG remaining-quota ring, count-up numbers, urgency
 * radar ping when depleted, and hover reset tooltip on desktop.
 */
export function QuotaPill({ compact = false, className }: QuotaPillProps) {
  const billing = useOptionalBilling();
  if (!billing || !billing.hasLoaded) return null;

  const { comparisonQuota, isPaid, canonicalPlan, openUpgradeDrawer } = billing;
  const remaining = Math.max(0, comparisonQuota.remaining);
  const limit = Math.max(1, comparisonQuota.limit);
  const ratio = Math.min(1, Math.max(0, remaining / limit));
  const dashOffset = RING_C * (1 - ratio);
  const exhausted = remaining === 0;
  const resetHint =
    comparisonQuota.window === "monthly"
      ? "Resets 1st UTC · 3-day free trial on Pulse"
      : "Daily allowance · Resets 00:00 UTC";

  if (isPaid) {
    return (
      <button
        type="button"
        data-testid="quota-pill"
        title={resetHint}
        onClick={() =>
          openUpgradeDrawer({
            feature: "comparison",
            recommendedPlan: canonicalPlan === "pulse" ? "core" : "orbit",
          })
        }
        className={cn(
          "group inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 text-[11px] font-semibold text-emerald-200 transition-all hover:border-emerald-300/50 hover:bg-emerald-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 active:scale-[0.97]",
          className,
        )}
      >
        <svg viewBox="0 0 18 18" className="h-4 w-4 -rotate-90 shrink-0" aria-hidden="true">
          <circle cx="9" cy="9" r={RING_R} fill="none" stroke="rgba(16,185,129,0.22)" strokeWidth="2" />
          <circle
            cx="9"
            cy="9"
            r={RING_R}
            fill="none"
            stroke="#34d399"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={RING_C}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
          />
        </svg>
        <span className="capitalize">{canonicalPlan}</span>
        {!compact && (
          <span className="tabular-nums text-emerald-100/75">
            <AnimatedNumber value={remaining} /> / {limit}
          </span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid="quota-pill"
      title={resetHint}
      onClick={() => openUpgradeDrawer({ feature: "comparison", recommendedPlan: "pulse" })}
      className={cn(
        "group relative inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 sm:px-3 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 active:scale-[0.97]",
        exhausted
          ? "border-rose-400/45 bg-rose-500/15 text-rose-100 hover:border-rose-300/65 hover:bg-rose-500/20"
          : "border-amber-300/30 bg-amber-400/10 text-amber-100 hover:border-amber-300/60 hover:bg-amber-400/15",
        className,
      )}
    >
      <span className="relative grid h-4 w-4 shrink-0 place-items-center" aria-hidden="true">
        <svg viewBox="0 0 18 18" className="h-4 w-4 -rotate-90">
          <circle
            cx="9"
            cy="9"
            r={RING_R}
            fill="none"
            stroke={exhausted ? "rgba(251,113,133,0.22)" : "rgba(251,191,36,0.22)"}
            strokeWidth="2"
          />
          <circle
            cx="9"
            cy="9"
            r={RING_R}
            fill="none"
            stroke={exhausted ? "#fb7185" : "#fbbf24"}
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={RING_C}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
          />
        </svg>
        <span
          className={cn(
            "pointer-events-none absolute inset-0 m-auto h-1.5 w-1.5 rounded-full",
            exhausted ? "bg-rose-400 sb-quota-ping" : "bg-amber-300",
          )}
        />
        <span
          className={cn(
            "pointer-events-none absolute inset-0 m-auto h-1.5 w-1.5 rounded-full",
            exhausted ? "bg-rose-400" : "bg-amber-300",
          )}
        />
      </span>
      <span className="tabular-nums">
        <AnimatedNumber value={remaining} /> / {limit} {compact ? "" : "left"}
      </span>
      <span className="text-white/35" aria-hidden="true">·</span>
      <span className="inline-flex items-center gap-1 font-bold text-amber-300 transition-colors group-hover:text-amber-200">
        {!compact && <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />}
        Upgrade
      </span>
    </button>
  );
}
