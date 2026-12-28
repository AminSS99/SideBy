"use client";

import { useId, useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

/**
 * WebKit-safe border highlight beam using SVG strokeDashoffset.
 * Avoids CSS maskComposite/maskClip/offsetPath which can crash WebKit during
 * style/accessibility tree evaluation.
 */
export function SvgBorderBeam({
  size = 80,
  duration = 9,
  colorFrom = "#f87171",
  colorTo = "#fbbf24",
  delay = 0,
  reverse = false,
}: {
  size?: number;
  duration?: number;
  colorFrom?: string;
  colorTo?: string;
  delay?: number;
  reverse?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { margin: "40px" });
  const reduced = useReducedMotion();
  const gradientId = useId();

  if (reduced) return null;

  const dashLength = Math.max(12, Math.min(35, Math.round(size / 5)));

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
    >
      {visible && (
        <svg
          className="h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={colorFrom} stopOpacity="0" />
              <stop offset="50%" stopColor={colorFrom} stopOpacity="0.85" />
              <stop offset="100%" stopColor={colorTo} stopOpacity="0" />
            </linearGradient>
          </defs>
          <motion.rect
            x="0.5"
            y="0.5"
            width="99"
            height="99"
            rx="6"
            ry="6"
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
            pathLength={100}
            strokeDasharray={`${dashLength} ${100 - dashLength}`}
            initial={{ strokeDashoffset: reverse ? -100 : 100 }}
            animate={{ strokeDashoffset: reverse ? 0 : 0 }}
            transition={{ duration, delay, repeat: Infinity, ease: "linear" }}
          />
        </svg>
      )}
    </div>
  );
}
