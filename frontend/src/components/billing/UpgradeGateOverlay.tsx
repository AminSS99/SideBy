import { Lock, Sparkles } from "@/components/icons";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { MagneticCtaButton } from "@/components/billing/MagneticCtaButton";
import { cn } from "@/lib/utils";
import type { PaidCanonicalPlan, PlanFeatureGate } from "@/lib/snapsolve-plans";

interface UpgradeGateOverlayProps {
  feature: PlanFeatureGate;
  title: string;
  description: string;
  ctaLabel?: string;
  lockedCount?: number;
  recommendedPlan?: PaidCanonicalPlan;
  onUpgrade: (feature: PlanFeatureGate, recommendedPlan?: PaidCanonicalPlan) => void;
  className?: string;
  compact?: boolean;
}

/**
 * Frosted-glass upgrade gate layered over locked citations, criterion sliders,
 * follow-up chat, or export formats. Features diagonal glass sheen sweep,
 * floating lock emblem with hover wiggle, optional animated locked counter,
 * and a shimmering magnetic Pulse CTA button.
 */
export function UpgradeGateOverlay({
  feature,
  title,
  description,
  ctaLabel = "Unlock with Pulse",
  lockedCount,
  recommendedPlan = "pulse",
  onUpgrade,
  className,
  compact = false,
}: UpgradeGateOverlayProps) {
  return (
    <div
      data-testid={`upgrade-gate-${feature}`}
      className={cn(
        "sb-frost-sheen sb-lock-hover group relative flex flex-col items-center justify-center rounded-2xl border border-amber-300/25 bg-[#0b0a09]/72 text-center backdrop-blur-md transition-colors duration-300 hover:border-amber-300/40",
        compact ? "gap-2.5 p-4" : "gap-3.5 p-6 sm:p-8",
        className,
      )}
    >
      <div className="pointer-events-none absolute inset-0 rounded-2xl bg-[radial-gradient(circle_at_50%_0%,rgba(251,191,36,0.16),transparent_65%)]" />
      <div className="relative flex items-center gap-2">
        <div className="sb-float-subtle flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300/35 bg-amber-400/12 text-amber-300 shadow-[0_0_24px_-6px_rgba(251,191,36,0.45)]">
          <Lock className="h-4 w-4" aria-hidden="true" />
        </div>
        {typeof lockedCount === "number" && lockedCount > 0 && (
          <span className="sb-badge-pulse rounded-full border border-amber-300/35 bg-amber-400/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-amber-200 tabular-nums">
            +<AnimatedNumber value={lockedCount} /> locked
          </span>
        )}
      </div>
      <div className="relative max-w-sm space-y-1">
        <p className={cn("font-serif tracking-tight text-[#fffaf1]", compact ? "text-base" : "text-xl")}>
          {title}
        </p>
        <p className="text-xs leading-relaxed text-white/65">{description}</p>
      </div>
      <MagneticCtaButton
        onClick={() => onUpgrade(feature, recommendedPlan)}
        className="relative"
      >
        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{ctaLabel}</span>
      </MagneticCtaButton>
    </div>
  );
}
