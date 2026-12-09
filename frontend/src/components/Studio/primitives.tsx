import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ExternalLink } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import { DURATION, EASE, ensureScrollTrigger, runGsapMotion } from "@/lib/motion";
import type { Evidence } from "@/lib/insights";

export const studioPanel =
  "rounded-2xl border border-white/[0.09] bg-[#0d0b0a]/90 shadow-[0_20px_70px_rgba(0,0,0,.24)] backdrop-blur-xl";

export function StudioPanel({
  kicker,
  title,
  description,
  icon: Icon,
  actions,
  children,
  className,
  id,
}: {
  kicker?: string;
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const headingId = useId();
  const rootRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      return runGsapMotion(() => {
        gsap.from(root, {
          y: 12,
          duration: DURATION.medium,
          ease: EASE.settle,
          clearProps: "transform",
        });
      });
    },
    { scope: rootRef },
  );

  return (
    <section ref={rootRef} id={id} aria-labelledby={headingId} className={cn(studioPanel, "p-5 sm:p-6", className)}>
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-yellow-400/20 bg-yellow-400/10 text-yellow-300">
              <Icon className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0">
            {kicker && <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-yellow-300/80">{kicker}</p>}
            <h2 id={headingId} className="font-serif text-2xl leading-tight text-[#fffaf1]">
              {title}
            </h2>
            {description && <p className="mt-1 max-w-2xl text-xs leading-5 text-white/60">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export type Basis = "verified" | "corroborated" | "ai" | "computed" | "unavailable" | "conflicting";

const BASIS_STYLE: Record<Basis, string> = {
  verified: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
  corroborated: "border-emerald-300/40 bg-emerald-300/15 text-emerald-200",
  ai: "border-sky-400/25 bg-sky-400/10 text-sky-300",
  computed: "border-yellow-400/25 bg-yellow-400/10 text-yellow-300",
  unavailable: "border-white/15 bg-white/[0.04] text-white/55",
  conflicting: "border-red-400/30 bg-red-400/10 text-red-300",
};

/** The transparency label used everywhere: what kind of statement is this? */
export function BasisBadge({ basis, className }: { basis: Basis; className?: string }) {
  const t = useT();
  const label = {
    verified: t("st.basis.verified"),
    corroborated: t("st.basis.corroborated"),
    ai: t("st.basis.ai"),
    computed: t("st.basis.computed"),
    unavailable: t("st.basis.unavailable"),
    conflicting: t("st.basis.conflicting"),
  }[basis];
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider", BASIS_STYLE[basis], className)}>
      {label}
    </span>
  );
}

export function EvidenceLink({ evidence, className }: { evidence: Pick<Evidence, "sourceUrl" | "sourceTitle">; className?: string }) {
  const t = useT();
  if (!evidence.sourceUrl) return <span className={cn("text-[11px] text-white/60", className)}>{t("st.noCitation")}</span>;
  let host = evidence.sourceUrl;
  try {
    host = new URL(evidence.sourceUrl).hostname.replace(/^www\./, "");
  } catch {
    /* keep raw */
  }
  return (
    <a
      href={evidence.sourceUrl}
      target="_blank"
      rel="noopener noreferrer nofollow"
      title={evidence.sourceTitle ?? evidence.sourceUrl}
      className={cn("inline-flex max-w-full items-center gap-1 truncate text-[11px] text-yellow-200/80 underline-offset-2 hover:text-yellow-200 hover:underline", className)}
    >
      <span className="truncate">{host}</span>
      <ExternalLink className="h-3 w-3 shrink-0" />
    </a>
  );
}

/** Horizontal bar that grows into place with GSAP (instant under reduced motion). */
export function AnimatedBar({ value, max = 100, tone = "yellow", label, delay = 0 }: { value: number; max?: number; tone?: "yellow" | "stone" | "emerald" | "sky"; label?: string; delay?: number }) {
  const barRef = useRef<HTMLDivElement>(null);
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const color = { yellow: "bg-gradient-to-r from-yellow-500 to-yellow-300", stone: "bg-gradient-to-r from-stone-500 to-stone-300", emerald: "bg-gradient-to-r from-emerald-600 to-emerald-300", sky: "bg-gradient-to-r from-sky-600 to-sky-300" }[tone];

  useGSAP(
    () => {
      const el = barRef.current;
      if (!el) return;
      return runGsapMotion(() => {
        const useScrollTrigger = ensureScrollTrigger();
        gsap.fromTo(
          el,
          { width: "0%" },
          {
            width: `${pct}%`,
            duration: DURATION.long,
            delay,
            ease: EASE.settle,
            ...(useScrollTrigger ? { scrollTrigger: { trigger: el, start: "top 95%", once: true } } : {}),
          },
        );
      });
    },
    { scope: barRef, dependencies: [pct, delay] },
  );

  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]" role={label ? "img" : undefined} aria-label={label}>
      <div
        ref={barRef}
        className={cn("h-full rounded-full", color)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Animated radial gauge (0-100) using GSAP stroke + score count-up. */
export function Gauge({ value, label, sublabel, size = 132 }: { value: number; label: string; sublabel?: string; size?: number }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const circleRef = useRef<SVGCircleElement>(null);
  const numberRef = useRef<HTMLSpanElement>(null);
  const gradientId = `studio-gauge-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const radius = (size - 14) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  const targetOffset = circumference * (1 - clamped / 100);
  const targetValue = Math.round(clamped);

  useGSAP(
    () => {
      const circle = circleRef.current;
      const num = numberRef.current;
      if (!circle || !num) return;
      return runGsapMotion(() => {
        gsap.fromTo(
          circle,
          { strokeDashoffset: circumference },
          { strokeDashoffset: targetOffset, duration: DURATION.long, ease: EASE.settle },
        );
        const counter = { v: 0 };
        gsap.to(counter, {
          v: targetValue,
          duration: DURATION.long,
          ease: EASE.settle,
          onUpdate: () => {
            num.textContent = String(Math.round(counter.v));
          },
          onComplete: () => {
            num.textContent = String(targetValue);
          },
        });
      });
    },
    { scope: rootRef, dependencies: [targetOffset, targetValue, circumference] },
  );

  return (
    <div ref={rootRef} className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${targetValue} / 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="rgba(255,255,255,0.07)" strokeWidth={10} fill="none" />
        <circle
          ref={circleRef}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={`url(#${gradientId})`}
          strokeWidth={10}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={targetOffset}
        />
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#fde68a" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span ref={numberRef} className="font-serif text-3xl tabular-nums text-[#fffaf1]">{targetValue}</span>
        {sublabel && <span className="text-[10px] font-bold uppercase tracking-widest text-yellow-300/80">{sublabel}</span>}
      </div>
    </div>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-5 text-center text-xs leading-5 text-white/55">{children}</p>;
}

export type StudioTab<T extends string> = { id: T; label: string; icon?: React.ComponentType<{ className?: string }> };

/** Scrollable, keyboard-navigable tab strip with GSAP active indicator animation. */
export function StudioTabs<T extends string>({ tabs, value, onChange, label, idPrefix }: { tabs: StudioTab<T>[]; value: T; onChange: (value: T) => void; label: string; idPrefix: string }) {
  const listRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const list = listRef.current;
      if (!list) return;
      const indicator = list.querySelector<HTMLElement>("[data-studio-tab-indicator='true']");
      if (!indicator) return;
      return runGsapMotion(() => {
        gsap.fromTo(
          indicator,
          { scale: 0.94 },
          { scale: 1, duration: DURATION.short, ease: EASE.pop, clearProps: "transform" },
        );
      });
    },
    { scope: listRef, dependencies: [value] },
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === value);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    onChange(tabs[next].id);
    listRef.current?.querySelector<HTMLButtonElement>(`#${idPrefix}-tab-${tabs[next].id}`)?.focus();
  };
  return (
    <div ref={listRef} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="no-scrollbar -mx-1 mb-5 flex gap-1 overflow-x-auto px-1 pb-1">
      {tabs.map((tab) => {
        const active = tab.id === value;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            id={`${idPrefix}-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400",
              active ? "text-black" : "text-white/65 hover:text-white",
            )}
          >
            {active && (
              <span
                data-studio-tab-indicator="true"
                className="absolute inset-0 rounded-xl bg-yellow-300"
              />
            )}
            {Icon && <Icon className="relative h-3.5 w-3.5" />}
            <span className="relative">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export const inputClass =
  "min-h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white placeholder:text-white/60 focus:border-yellow-400/50 focus:outline-none focus:ring-2 focus:ring-yellow-400/20";

export const ghostButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3.5 text-xs font-semibold text-white/75 transition-colors hover:border-yellow-400/30 hover:text-yellow-200 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400";

export const primaryButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-yellow-300 px-4 text-xs font-bold text-black transition hover:bg-yellow-200 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300";
