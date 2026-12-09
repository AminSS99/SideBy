import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * SideBy's mark as crisp inline SVG: two columns (the options, side by side)
 * with an ember-lit diamond between them (the verdict). Scales to any size,
 * so no cropped raster tile and no background-colour seams.
 */
export function SideByMark({ className, title }: { className?: string; title?: string }) {
  const uid = useId().replace(/:/g, "");
  const face = `sbm-face-${uid}`;
  const rim = `sbm-rim-${uid}`;
  const glow = `sbm-glow-${uid}`;
  return (
    <svg
      viewBox="0 0 64 64"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      className={cn("block shrink-0", className)}
    >
      <defs>
        <linearGradient id={face} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a3a3f" />
          <stop offset="1" stopColor="#0c0c0e" />
        </linearGradient>
        <linearGradient id={rim} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fb923c" />
          <stop offset="0.3" stopColor="#8a8a92" />
          <stop offset="0.7" stopColor="#6b6b73" />
          <stop offset="1" stopColor="#fb923c" />
        </linearGradient>
        <radialGradient id={glow} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#f97316" stopOpacity="0.5" />
          <stop offset="1" stopColor="#f97316" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="1" y="1" width="62" height="62" rx="16" fill="#0a0a0b" />
      <rect x="1.5" y="1.5" width="61" height="61" rx="15.5" fill="none" stroke="#ffffff" strokeOpacity="0.14" />
      <rect x="11" y="10" width="14" height="44" rx="5" fill="none" stroke="#a1a1aa" strokeOpacity="0.85" strokeWidth="1.3" />
      <rect x="39" y="10" width="14" height="44" rx="5" fill="none" stroke="#a1a1aa" strokeOpacity="0.85" strokeWidth="1.3" />
      <circle cx="32" cy="32" r="21" fill={`url(#${glow})`} />
      <path d="M32 17.5 46.5 32 32 46.5 17.5 32Z" fill={`url(#${face})`} stroke={`url(#${rim})`} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export default SideByMark;
