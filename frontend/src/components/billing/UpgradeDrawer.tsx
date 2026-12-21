import React, { useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  ArrowRight,
  Check,
  Lock,
  Orbit,
  ShieldCheck,
  Sparkles,
  X,
} from "@/components/icons";
import { BorderBeam } from "@/components/ui/border-beam";
import { ManageCancelControl, NoRefundPolicyBanner } from "@/components/billing/BillingPolicyDisclosure";
import { SpotlightCard } from "@/components/billing/SpotlightCard";
import { MagneticCtaButton } from "@/components/billing/MagneticCtaButton";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import {
  PAID_PLAN_ORDER,
  PLAN_ENTITLEMENTS,
  buildSnapSolveBillingUrl,
  formatPlanPrice,
  type PaidCanonicalPlan,
  type PlanFeatureGate,
} from "@/lib/snapsolve-plans";
import { cn } from "@/lib/utils";

const GATE_COPY: Record<
  PlanFeatureGate,
  { eyebrow: string; title: string; subtitle: string; unlockBadge: string }
> = {
  comparison: {
    eyebrow: "Monthly comparison limit",
    title: "Keep researching without waiting",
    subtitle:
      "Flow includes 1 new comparison per month. Start Pulse with a 3-day free trial for 10 cited comparisons/day.",
    unlockBadge: "Unlocks 10× daily comparisons",
  },
  citations: {
    eyebrow: "Primary citations locked",
    title: "Unlock every source URL & proof",
    subtitle:
      "Flow previews the first 2 citations. Upgrade to Pulse to inspect all primary source links behind every claim.",
    unlockBadge: "Unlocks 100% of citations & URLs",
  },
  weightedSliders: {
    eyebrow: "Weighted scoring locked",
    title: "Re-weight criteria to fit your decision",
    subtitle:
      "Slide priorities in real time and save custom decision matrices on Pulse, Core, and Orbit.",
    unlockBadge: "Unlocks live sliders & saved matrices",
  },
  export: {
    eyebrow: "Export locked on Flow",
    title: "Export JSON, CSV & Markdown reports",
    subtitle:
      "Download clean, citation-ready decision packs for Notion, docs, spreadsheets, or internal reviews.",
    unlockBadge: "Unlocks JSON, CSV & Markdown",
  },
  followUp: {
    eyebrow: "Follow-up preview ended",
    title: "Ask unlimited grounded follow-ups",
    subtitle:
      "Flow includes 1 preview turn. Pulse unlocks 30 cited follow-up Q&As every day.",
    unlockBadge: "Unlocks 30 follow-ups / day",
  },
};

const TIER_ICONS: Record<PaidCanonicalPlan, React.ComponentType<{ className?: string }>> = {
  pulse: Sparkles,
  core: ShieldCheck,
  orbit: Orbit,
};

interface UpgradeDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  feature?: PlanFeatureGate;
  recommendedPlan?: PaidCanonicalPlan;
  currentPlan?: string;
}

/**
 * Animated Upgrade Comparison Drawer (desktop right drawer, iPhone bottom sheet)
 * with GSAP timeline choreography, ambient aurora, animated price/limit count-ups,
 * Monthly/Annual preview switch, Spotlight 3D cards, and shimmering magnetic CTAs.
 */
export function UpgradeDrawer({
  open,
  onOpenChange,
  feature = "comparison",
  recommendedPlan = "pulse",
  currentPlan = "flow",
}: UpgradeDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [hoveredPlan, setHoveredPlan] = useState<PaidCanonicalPlan | null>(null);
  const copy = GATE_COPY[feature] ?? GATE_COPY.comparison;
  const activeHighlight = hoveredPlan ?? recommendedPlan;

  useGSAP(
    () => {
      if (!open || !panelRef.current) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const tl = gsap.timeline({ defaults: { ease: "power3.out", clearProps: "transform,opacity" } });
      tl.fromTo(".ud-header-item", { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, stagger: 0.05 })
        .fromTo(".ud-tier-card", { y: 18, opacity: 0, scale: 0.98 }, { y: 0, opacity: 1, scale: 1, duration: 0.36, stagger: 0.06 }, "-=0.18")
        .fromTo(".ud-check", { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.22, stagger: 0.02, ease: "back.out(2)" }, "-=0.24");
    },
    { scope: panelRef, dependencies: [open, feature] },
  );

  const handleCheckout = (plan: PaidCanonicalPlan) => {
    window.location.href = buildSnapSolveBillingUrl(plan);
  };

  const priceFor = (monthly: number) =>
    billingCycle === "annual" ? Number((monthly * 0.8).toFixed(2)) : monthly;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-black/78 backdrop-blur-sm duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 motion-reduce:animate-none" />
        <Dialog.Content
          ref={panelRef}
          data-testid="upgrade-drawer"
          className={cn(
            "fixed z-[95] flex flex-col overflow-hidden border-white/10 bg-[#0b0a09] text-[#fffaf1] shadow-2xl outline-none",
            // Mobile bottom sheet (390px)
            "inset-x-0 bottom-0 max-h-[90dvh] rounded-t-3xl border-t pb-[max(1.25rem,env(safe-area-inset-bottom))]",
            // Desktop right drawer (768px / 1440px)
            "md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[min(92vw,520px)] md:rounded-none md:border-l md:border-t-0 md:pb-0",
            "duration-250 data-[state=open]:animate-in data-[state=closed]:animate-out",
            "data-[state=open]:slide-in-from-bottom md:data-[state=open]:slide-in-from-right",
            "data-[state=closed]:slide-out-to-bottom md:data-[state=closed]:slide-out-to-right",
            "motion-reduce:animate-none",
          )}
        >
          {/* Ambient aurora */}
          <div aria-hidden="true" className="sb-aurora-a pointer-events-none absolute -top-20 -right-12 h-52 w-80 rounded-full bg-amber-500/18 blur-[90px]" />

          {/* Mobile grab handle */}
          <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-white/25 md:hidden" aria-hidden="true" />

          <div className="relative flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 pb-4 pt-4 md:px-6 md:pt-6">
            <div className="min-w-0">
              <p className="ud-header-item inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300">
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                {copy.eyebrow}
              </p>
              <Dialog.Title className="ud-header-item mt-1.5 font-serif text-2xl leading-tight tracking-tight text-[#fffaf1]">
                {copy.title}
              </Dialog.Title>
              <Dialog.Description className="ud-header-item mt-1.5 text-xs leading-relaxed text-white/65">
                {copy.subtitle}
              </Dialog.Description>
              <div className="ud-header-item mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-200">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {copy.unlockBadge}
                </span>
                <div className="inline-flex rounded-lg border border-white/10 bg-white/[0.04] p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setBillingCycle("monthly")}
                    className={cn(
                      "min-h-11 rounded-md px-3 py-1 transition-colors",
                      billingCycle === "monthly" ? "bg-amber-400/20 text-amber-200" : "text-white/50 hover:text-white/80",
                    )}
                  >
                    Mo
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle("annual")}
                    className={cn(
                      "min-h-11 rounded-md px-3 py-1 transition-colors",
                      billingCycle === "annual" ? "bg-amber-400/20 text-amber-200" : "text-white/50 hover:text-white/80",
                    )}
                  >
                    Yr -20%
                  </button>
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <kbd className="hidden rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-white/45 md:inline-block">
                ESC
              </kbd>
              <Dialog.Close
                aria-label="Close upgrade drawer"
                className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-white/70 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Dialog.Close>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 py-4 md:px-6 md:py-5">
            {PAID_PLAN_ORDER.map((planId) => {
              const plan = PLAN_ENTITLEMENTS[planId];
              const Icon = TIER_ICONS[planId];
              const isRecommended = planId === recommendedPlan;
              const isHighlighted = planId === activeHighlight;
              const isCurrent = currentPlan === planId;
              const displayPrice = priceFor(plan.priceMonthly);

              const card = (
                <SpotlightCard
                  active={isHighlighted}
                  spotlightColor={isHighlighted ? "rgba(251, 191, 36, 0.2)" : "rgba(255, 255, 255, 0.09)"}
                  onMouseEnter={() => setHoveredPlan(planId)}
                  onMouseLeave={() => setHoveredPlan(null)}
                  className="ud-tier-card p-4 sm:p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={cn(
                          "grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition-colors",
                          isHighlighted
                            ? "border-amber-300/40 bg-amber-400/15 text-amber-300"
                            : "border-white/10 bg-white/[0.04] text-white/75",
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-serif text-lg text-[#fffaf1]">{plan.name}</h3>
                          {plan.badge && (
                            <span
                              className={cn(
                                "rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em]",
                                isRecommended
                                  ? "sb-badge-pulse border-amber-300/40 bg-amber-400/15 text-amber-200"
                                  : "border-white/15 bg-white/[0.05] text-white/70",
                              )}
                            >
                              {plan.badge}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-white/60">{plan.tagline}</p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-serif text-2xl tabular-nums text-[#fffaf1]">
                        $<AnimatedNumber value={displayPrice} format={formatPlanPrice} />
                      </p>
                      <p className="text-[10px] uppercase tracking-wider text-white/50">/mo</p>
                    </div>
                  </div>

                  {/* Quick daily metric bar */}
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-center text-[10px] tabular-nums">
                    <div>
                      <p className="font-serif text-sm text-[#fffaf1]">
                        <AnimatedNumber value={plan.comparisonsPerDay} />
                      </p>
                      <p className="text-white/45">comp/day</p>
                    </div>
                    <div className="border-x border-white/[0.06]">
                      <p className="font-serif text-sm text-[#fffaf1]">
                        <AnimatedNumber value={plan.followUpsPerDay} />
                      </p>
                      <p className="text-white/45">follow-ups</p>
                    </div>
                    <div>
                      <p className="font-serif text-sm text-[#fffaf1]">
                        <AnimatedNumber value={plan.exportsPerDay} />
                      </p>
                      <p className="text-white/45">exports</p>
                    </div>
                  </div>

                  <ul className="mt-3.5 grid gap-1.5 text-xs text-white/80">
                    {plan.highlights.map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <span className="ud-check inline-flex shrink-0">
                          <Check
                            className={cn("h-3.5 w-3.5", isHighlighted ? "text-amber-300" : "text-emerald-400")}
                            aria-hidden="true"
                          />
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <MagneticCtaButton
                    disabled={isCurrent}
                    tone={isRecommended ? "gold" : "ghost"}
                    onClick={() => handleCheckout(planId)}
                    className="mt-4 w-full"
                  >
                    <span>
                      {isCurrent
                        ? "Current plan"
                        : plan.trialDays > 0
                          ? `Start ${plan.trialDays}-day free trial`
                          : `Upgrade to ${plan.name}`}
                    </span>
                    {!isCurrent && <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  </MagneticCtaButton>
                </SpotlightCard>
              );

              return isRecommended ? (
                <BorderBeam key={planId} duration={6} strength={0.9} className="rounded-2xl">
                  {card}
                </BorderBeam>
              ) : (
                <div key={planId}>{card}</div>
              );
            })}

            <NoRefundPolicyBanner compact />
            <ManageCancelControl compact />
            <p className="pt-1 text-center text-[11px] leading-relaxed text-white/50">
              One subscription powers SideBy, SnapSolve, Orizonte, and Rallia. Cancel anytime with email confirmation.
            </p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
