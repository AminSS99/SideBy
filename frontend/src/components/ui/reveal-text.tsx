import { useRef } from "react";
import { cn } from "@/lib/utils";

interface RevealTextProps {
  text: string;
  /** Fade the words in. When false, renders plain text. */
  animated?: boolean;
  className?: string;
}

const STEP_MS = 22;
const MAX_DELAY_MS = 1200;

/**
 * Fades text in word by word. Words that arrive later (streamed replies) show
 * immediately, so the animation never makes a live answer wait. Reduced motion
 * is handled in CSS (.reveal-word).
 */
export function RevealText({ text, animated = false, className }: RevealTextProps) {
  // Only the words present on first render get a staggered delay.
  const initialCount = useRef<number | null>(null);
  const parts = text.split(/(\s+)/);
  if (initialCount.current === null) initialCount.current = parts.length;

  if (!animated) return <span className={className}>{text}</span>;

  return (
    <span className={cn(className)}>
      {parts.map((part, i) =>
        /^\s+$/.test(part) || part === "" ? (
          part
        ) : (
          <span
            key={i}
            className="reveal-word"
            style={{ animationDelay: i < (initialCount.current ?? 0) ? `${Math.min((i / 2) * STEP_MS, MAX_DELAY_MS)}ms` : "0ms" }}
          >
            {part}
          </span>
        ),
      )}
    </span>
  );
}
