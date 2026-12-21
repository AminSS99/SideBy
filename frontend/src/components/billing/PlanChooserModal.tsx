import React, { useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  ArrowRight,
  Check,
  ChevronDown,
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
} from "@/lib/snapsolve-plans";
import { cn } from "@/lib/utils";

const ICONS: Record<PaidCanonicalPlan, React.ComponentType<{ className?: string }>> = {
  pulse: Sparkles,
  core: ShieldCheck,
  orbit: Orbit,
};

const COMPARE_ROWS: Array<{
  label: string;
  flow: string;
  pulse: string;
  core: string;
  orbit: string;
}> = [
  { label: "New comparisons", flow: "1 / mo", pulse: "10 / day", core: "25 / day", orbit: "60 / day" },
  { label: "Primary citations", flow: "First 2", pulse: "All URLs", core: "All URLs", orbit: "All URLs" },
  { label: "Weighted sliders", flow: "Locked", pulse: "Live", core: "Live", orbit: "Live" },
  { label: "Follow-up Q&As", flow: "1 preview", pulse: "30 / day", core: "80 / day", orbit: "200 / day" },
  { label: "JSON / CSV / MD export", flow: "Locked", pulse: "20 / day", core: "50 / day", orbit: "120 / day" },
  { label: "Pipeline & API", flow: "Standard", pulse: "Standard", core: "Priority + Team", orbit: "Priority + API" },
];

interface PlanChooserModalProps {
  open: boolean;
  onDismiss: () => void;
}

/**
 * High-craft post-login Plan Chooser with GSAP timeline choreography,
 * ambient breathing aurora, Monthly/Annual preview toggle with animated price
 * count-ups, 3D-tilting Spotlight cards, pulsing 3-day trial badge, staggered
 * checkmarks, ecosystem trust strip, and collapsible comparison matrix.
 */
export function PlanChooserModal({ open, onDismiss }: PlanChooserModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [hoveredPlan, setHoveredPlan] = useState<PaidCanonicalPlan | null>(null);
  const [matrixOpen, setMatrixOpen] = useState(false);

  const activePlan = hoveredPlan ?? "pulse";

  useGSAP(
    () => {
      if (!open || !containerRef.current) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const tl = gsap.timeline({ defaults: { ease: "power3.out", clearProps: "transform,opacity" } });
      tl.fromTo(".pc-kicker", { y: -10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3 })
        .fromTo(".pc-title", { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.38 }, "-=0.2")
        .fromTo(".pc-sub", { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.32 }, "-=0.24")
        .fromTo(".pc-toggle", { scale: 0.94, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: "back.out(1.6)" }, "-=0.22")
        .fromTo(".pc-card", { y: 24, opacity: 0, scale: 0.97 }, { y: 0, opacity: 1, scale: 1, duration: 0.44, stagger: 0.08 }, "-=0.2")
        .fromTo(".pc-check", { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.24, stagger: 0.025, ease: "back.out(2)" }, "-=0.28")
        .fromTo(".pc-trust", { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3 }, "-=0.2");
    },
    { scope: containerRef, dependencies: [open] },
  );

  const priceFor = (monthly: number) =>
    billingCycle === "annual" ? Number((monthly * 0.8).toFixed(2)) : monthly;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onDismiss(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-black/82 backdrop-blur-md duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 motion-reduce:animate-none" />
        <Dialog.Content
          ref={containerRef}
          data-testid="plan-chooser-modal"
          className={cn(
            "fixed z-[95] flex flex-col overflow-hidden border border-white/10 bg-[#090807] text-[#fffaf1] shadow-[0_32px_100px_rgba(0,0,0,0.82)] outline-none",
            // Mobile bottom sheet
            "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-3xl pb-[max(1rem,env(safe-area-inset-bottom))]",
            // Desktop centered modal
            "md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[min(94vw,1060px)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl md:pb-0",
          )}
        >
          {/* Ambient breathing aurora orbs */}
          <div aria-hidden="true" className="sb-aurora-a pointer-events-none absolute -top-24 left-1/4 h-56 w-[28rem] rounded-full bg-amber-500/18 blur-[100px]" />
          <div aria-hidden="true" className="sb-aurora-b pointer-events-none absolute -top-16 right-1/4 h-48 w-80 rounded-full bg-orange-600/14 blur-[95px]" />

          {/* Mobile grab handle */}
          <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-white/25 md:hidden" aria-hidden="true" />

          <div className="relative flex items-start justify-between gap-4 px-5 pb-4 pt-4 sm:px-8 sm:pt-7">
            <div className="min-w-0 max-w-2xl">
              <div className="pc-kicker flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-200">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                  SnapSolve Ecosystem Plans
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-200">
                  4 apps · 1 plan
                </span>
              </div>
              <Dialog.Title className="pc-title mt-3 font-serif text-3xl leading-[1.06] tracking-tight text-[#fffaf1] sm:text-4xl">
                Unlock source-backed research at full depth
              </Dialog.Title>
              <Dialog.Description className="pc-sub mt-2 text-sm leading-relaxed text-white/65">
                Start with Pulse&apos;s <span className="font-semibold text-amber-200">3-day free trial</span> for all primary citations, weighted sliders, exports, and 10 daily comparisons.
              </Dialog.Description>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <kbd className="hidden rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[10px] text-white/45 md:inline-block">
                ESC
              </kbd>
              <Dialog.Close
                aria-label="Close plan chooser"
                className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-white/70 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Dialog.Close>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-8 sm:pb-6">
            {/* Monthly / Annual preview switch */}
            <div className="pc-toggle mb-5 flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Billing preview cycle"
                className="relative inline-grid grid-cols-2 rounded-xl border border-white/10 bg-white/[0.04] p-1"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-y-1 w-[calc(50%-4px)] rounded-lg bg-gradient-to-r from-amber-400/25 to-orange-400/20 border border-amber-300/35 transition-transform duration-300 ease-out motion-reduce:transition-none",
                    billingCycle === "annual" ? "translate-x-[calc(100%+4px)]" : "translate-x-1",
                  )}
                />
                <button
                  type="button"
                  role="tab"
                  aria-selected={billingCycle === "monthly"}
                  onClick={() => setBillingCycle("monthly")}
                  className={cn(
                    "relative z-10 min-h-11 rounded-lg px-4 text-xs font-semibold transition-colors",
                    billingCycle === "monthly" ? "text-amber-100" : "text-white/55 hover:text-white/80",
                  )}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={billingCycle === "annual"}
                  onClick={() => setBillingCycle("annual")}
                  className={cn(
                    "relative z-10 flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors",
                    billingCycle === "annual" ? "text-amber-100" : "text-white/55 hover:text-white/80",
                  )}
                >
                  Annual
                  <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                    -20%
                  </span>
                </button>
              </div>
              <p className="text-[11px] text-white/50">
                {billingCycle === "annual"
                  ? "Preview estimate · Exact billing confirmed at SnapSolve checkout"
                  : "Flexible monthly · Cancel anytime in 2 clicks"}
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3 md:items-stretch">
              {PAID_PLAN_ORDER.map((planId) => {
                const plan = PLAN_ENTITLEMENTS[planId];
                const Icon = ICONS[planId];
                const isRecommended = Boolean(plan.recommended);
                const isActive = activePlan === planId;
                const displayPrice = priceFor(plan.priceMonthly);

                const card = (
                  <SpotlightCard
                    active={isActive}
                    spotlightColor={isRecommended ? "rgba(251, 191, 36, 0.22)" : "rgba(255, 255, 255, 0.1)"}
                    onMouseEnter={() => setHoveredPlan(planId)}
                    onMouseLeave={() => setHoveredPlan(null)}
                    className="pc-card flex h-full flex-col p-5 sm:p-6"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className={cn(
                          "grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition-colors duration-300",
                          isActive
                            ? "border-amber-300/40 bg-amber-400/15 text-amber-300"
                            : "border-white/10 bg-white/[0.04] text-white/75",
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      {plan.badge && (
                        <span
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.15em]",
                            isRecommended
                              ? "sb-badge-pulse border-amber-300/45 bg-amber-400/15 text-amber-200"
                              : "border-white/15 bg-white/[0.05] text-white/70",
                          )}
                        >
                          {plan.badge}
                        </span>
                      )}
                    </div>

                    <div className="mt-4">
                      <h3 className="font-serif text-2xl text-[#fffaf1]">{plan.name}</h3>
                      <div className="mt-1 flex items-baseline gap-1.5">
                        <span className="font-serif text-4xl tabular-nums text-[#fffaf1]">
                          $<AnimatedNumber value={displayPrice} format={formatPlanPrice} />
                        </span>
                        <span className="text-xs text-white/55">/ month</span>
                        {billingCycle === "annual" && (
                          <span className="ml-1 text-xs text-white/35 line-through tabular-nums">
                            ${formatPlanPrice(plan.priceMonthly)}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-white/60">{plan.tagline}</p>
                    </div>

                    <ul className="mt-5 flex-1 space-y-2.5 text-xs text-white/80">
                      {plan.highlights.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <span className="pc-check mt-0.5 inline-flex shrink-0">
                            <Check
                              className={cn("h-3.5 w-3.5", isRecommended ? "text-amber-300" : "text-emerald-400")}
                              aria-hidden="true"
                            />
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    <MagneticCtaButton
                      href={buildSnapSolveBillingUrl(planId)}
                      tone={isRecommended ? "gold" : "ghost"}
                      className="mt-6 min-h-12 w-full"
                    >
                      <span>{plan.trialDays > 0 ? `Start ${plan.trialDays}-day free trial` : `Choose ${plan.name}`}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </MagneticCtaButton>
                  </SpotlightCard>
                );

                return isRecommended ? (
                  <BorderBeam key={planId} duration={6} strength={0.95} className="rounded-2xl">
                    {card}
                  </BorderBeam>
                ) : (
                  <div key={planId} className="h-full">{card}</div>
                );
              })}
            </div>

            {/* Interactive comparison matrix */}
            <div className="mt-5 rounded-2xl border border-white/[0.08] bg-white/[0.02]">
              <button
                type="button"
                onClick={() => setMatrixOpen((prev) => !prev)}
                aria-expanded={matrixOpen}
                className="flex min-h-11 w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-white/75 transition-colors hover:text-white"
              >
                <span>Compare Flow vs Pulse vs Core vs Orbit limits</span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 transition-transform duration-300 motion-reduce:transition-none",
                    matrixOpen && "rotate-180",
                  )}
                />
              </button>
              {matrixOpen && (
                <div className="overflow-x-auto border-t border-white/[0.08] px-2 pb-3 pt-1">
                  <table className="w-full min-w-[460px] text-left text-xs tabular-nums">
                    <thead>
                      <tr className="text-[10px] uppercase tracking-[0.14em] text-white/45">
                        <th className="px-3 py-2 font-semibold">Feature</th>
                        <th className="px-3 py-2 font-semibold">Flow</th>
                        <th className="px-3 py-2 font-semibold text-amber-300">Pulse</th>
                        <th className="px-3 py-2 font-semibold">Core</th>
                        <th className="px-3 py-2 font-semibold">Orbit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {COMPARE_ROWS.map((row) => (
                        <tr key={row.label} className="transition-colors hover:bg-white/[0.03]">
                          <td className="px-3 py-2 text-white/75">{row.label}</td>
                          <td className="px-3 py-2 text-white/45">{row.flow}</td>
                          <td className="px-3 py-2 font-medium text-amber-200">{row.pulse}</td>
                          <td className="px-3 py-2 text-white/75">{row.core}</td>
                          <td className="px-3 py-2 text-white/75">{row.orbit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Visible pre-checkout No Refund Policy + Cancel handoff */}
            <div className="mt-5 space-y-3">
              <NoRefundPolicyBanner compact />
              <ManageCancelControl compact />
            </div>

            {/* Trust strip & subtle dismiss */}
            <div className="pc-trust mt-5 flex flex-col items-center gap-2 text-center">
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-white/50">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  SnapSolve · SideBy · Orizonte · Rallia
                </span>
                <span aria-hidden="true" className="hidden text-white/25 sm:inline">·</span>
                <span>Cancel anytime (email confirmation)</span>
                <span aria-hidden="true" className="hidden text-white/25 sm:inline">·</span>
                <span>Public /explore stays free</span>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                className="min-h-11 rounded-lg px-4 text-xs font-medium text-white/60 underline underline-offset-4 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                Continue with 1 free comparison/mo
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
