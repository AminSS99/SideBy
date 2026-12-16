import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/**
 * SideBy motion language. New animations take their easing and timing from
 * here so the product moves in one voice: quick to start, soft to land.
 * GSAP ease names for timelines; CSS curves for transitions.
 */
export const EASE = {
  /** Default entrance: fast start, soft landing. */
  out: "power3.out",
  /** Bars, panels and anything that should settle with weight. */
  settle: "expo.out",
  /** Small confirmations (stamps, badges). */
  pop: "back.out(1.7)",
  /** Movement that is neither entering nor leaving. */
  inOut: "power2.inOut",
} as const;

export const DURATION = {
  /** Hover and press feedback. */
  micro: 0.18,
  /** Small elements entering. */
  short: 0.4,
  /** Panels and cards. */
  medium: 0.6,
  /** A hero moment such as a reveal. */
  long: 1,
} as const;

/** CSS equivalent of EASE.settle, for transitions written in Tailwind. */
export const CSS_EASE_SETTLE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const MOTION_ALLOWED_QUERY = "(prefers-reduced-motion: no-preference)";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.(REDUCED_MOTION_QUERY).matches === true;
}

let scrollTriggerReady = false;

/** Register ScrollTrigger only in browser environments that implement matchMedia. */
export function ensureScrollTrigger(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  if (!scrollTriggerReady) {
    gsap.registerPlugin(ScrollTrigger);
    scrollTriggerReady = true;
  }
  return true;
}

/**
 * Run a GSAP animation setup inside `gsap.matchMedia()` when motion is
 * allowed, safely skipping in SSR/jsdom environments without `matchMedia`.
 */
export function runGsapMotion(setup: () => void | (() => void)): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  const mm = gsap.matchMedia();
  mm.add(MOTION_ALLOWED_QUERY, setup);
  return () => mm.revert();
}

/** Draw an editorial accent bar vertically (`scaleY: 0 -> 1`). */
export function animateAccentReveal(target: gsap.TweenTarget, delay = 0) {
  return gsap.fromTo(
    target,
    { scaleY: 0, transformOrigin: "top center" },
    { scaleY: 1, duration: DURATION.medium, delay, ease: EASE.settle, clearProps: "transform" },
  );
}

/** Smoothly tween a numeric text counter from `from` to `to`. */
export function animateCountUp(
  element: HTMLElement | null,
  from: number,
  to: number,
  format: (value: number) => string = (v) => String(Math.round(v)),
  duration = DURATION.medium,
) {
  if (!element) return;
  const counter = { value: from };
  return gsap.to(counter, {
    value: to,
    duration,
    ease: EASE.out,
    onUpdate: () => {
      element.textContent = format(counter.value);
    },
    onComplete: () => {
      element.textContent = format(to);
    },
  });
}

/** Scrub a fixed top progress rail from `scaleX: 0 -> 1` across document scroll. */
export function createScrollProgressRail(railEl: HTMLElement | null, triggerEl?: HTMLElement | null) {
  if (!railEl || !ensureScrollTrigger()) return;
  gsap.set(railEl, { scaleX: 0, transformOrigin: "left center" });
  gsap.to(railEl, {
    scaleX: 1,
    ease: "none",
    scrollTrigger: {
      trigger: triggerEl ?? document.documentElement,
      start: "top top",
      end: "bottom bottom",
      scrub: 0.25,
    },
  });
}
