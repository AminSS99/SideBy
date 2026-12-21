import { useEffect, useRef } from "react";
import { animateCountUp, prefersReducedMotion } from "@/lib/motion";

/**
 * Counts to a measured value: once when first seen, then on real changes. The
 * final value is in the DOM from the first render, so nothing waits on motion.
 */
export function AnimatedNumber({ value, format = (v: number) => String(Math.round(v)), className }: {
  value: number;
  format?: (value: number) => string;
  className?: string;
}) {
  const safeValue = Number.isFinite(value) ? value : 0;
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);
  const formatRef = useRef(format);
  formatRef.current = format;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const settle = () => {
      shown.current = safeValue;
      element.textContent = formatRef.current(safeValue);
    };
    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      settle();
      return;
    }
    let tween: ReturnType<typeof animateCountUp>;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      const from = shown.current !== null && Number.isFinite(shown.current) ? shown.current : 0;
      shown.current = safeValue;
      tween = animateCountUp(element, from, safeValue, formatRef.current);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      tween?.kill();
      // An interrupted count must never leave a number that was not measured.
      element.textContent = formatRef.current(safeValue);
    };
  }, [safeValue]);

  return (
    <span ref={ref} className={className}>
      {format(safeValue)}
    </span>
  );
}
