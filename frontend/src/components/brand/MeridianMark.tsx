import { useId } from "react";
import { useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

// Meridian, SideBy's assistant mark: the same mark as Orizonte's Meridian
// (italic M inside a tilted orbit with a satellite) in SideBy's colour.
// - the M writes itself in (outline, then fill) when it appears,
// - a light pen keeps tracing the letter,
// - a comet and the satellite circle the orbit, passing behind the M on the
//   far side and in front of it on the near side,
// - the whole mark floats.
// With reduced motion it renders the finished, still logo. The animation CSS
// ships inside the SVG, so the component needs no global styles.

const M_PATH =
  "M145 856L268 528C300 440 360 397 430 397L600 397L574 443L646 610C650 622 660 622 668 613L828 442C860 410 895 397 935 397L1113 397L940 856L787 856L903 545L668 795C625 830 572 820 550 780L438 552L315 856Z";
// Orbit centerline, starting at the satellite (top right) and running
// clockwise, so 0% and 100% of the loop both sit where the artwork has it.
const ORBIT_PATH =
  "M1111 343 1130 349 1147 356 1161 365 1174 374 1184 385 1191 396 1197 409 1200 422 1200 436 1198 451 1194 467 1187 483 1178 500 1167 517 1153 535 1138 553 1120 572 1100 590 1078 609 1054 628 1028 646 1001 665 972 683 942 701 910 719 877 736 844 753 809 769 774 785 738 799 701 813 665 827 628 839 591 850 554 860 518 870 483 878 448 885 413 891 380 895 348 899 317 901 288 902 260 902 233 901 209 898 186 894 165 889 146 883 129 876 115 867 102 858 92 847 85 836 79 823 76 810 76 796 78 781 82 765 89 749 98 732 109 715 123 697 138 679 156 660 176 642 198 623 222 604 248 586 275 567 304 549 334 531 366 513 399 496 432 479 467 463 502 447 538 433 575 419 611 405 648 393 685 382 722 372 758 362 793 354 828 347 863 341 896 337 928 333 959 331 988 330 1016 330 1043 331 1067 334 1090 338Z";
// Near (lower) half of the orbit, which passes in front of the M.
const ORBIT_FRONT_PATH =
  "M1197 409 1200 422 1200 436 1198 451 1194 467 1187 483 1178 500 1167 517 1153 535 1138 553 1120 572 1100 590 1078 609 1054 628 1028 646 1001 665 972 683 942 701 910 719 877 736 844 753 809 769 774 785 738 799 701 813 665 827 628 839 591 850 554 860 518 870 483 878 448 885 413 891 380 895 348 899 317 901 288 902 260 902 233 901 209 898 186 894 165 889 146 883 129 876 115 867 102 858 92 847 85 836";
// Everything below the orbit's long axis: where the satellite is in front.
const FRONT_HALF_PATH = "M-50 876L1300 366L1300 1300L-50 1300Z";

const ORBIT_SECONDS = 3.6;
export const MERIDIAN_COLOR = "#f4ad3f";
const MERIDIAN_LIGHT = "#fff1d6";

const MOTION_CSS = `
.sbm-float { animation: sbm-float 4.8s ease-in-out infinite; }
.sbm-letter { animation: sbm-fill 1.6s ease-out both; }
.sbm-ink { stroke-dasharray: 1; animation: sbm-write 1.6s cubic-bezier(0.65, 0, 0.35, 1) both; }
.sbm-pen { stroke-dasharray: 0.12 0.88; animation: sbm-pen 3.2s linear 1.6s infinite backwards; }
@keyframes sbm-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-22px); } }
@keyframes sbm-fill { 0%, 55% { fill-opacity: 0; } 100% { fill-opacity: 1; } }
@keyframes sbm-write { 0% { stroke-dashoffset: 1; } 65%, 100% { stroke-dashoffset: 0; } }
@keyframes sbm-pen { 0% { stroke-dashoffset: 0; opacity: 0; } 10%, 85% { opacity: 0.55; } 100% { stroke-dashoffset: -1; opacity: 0; } }
`;

interface MeridianMarkProps {
  className?: string;
  glow?: boolean;
  /** Set false for a still mark (for example in dense lists). */
  animated?: boolean;
  title?: string;
}

export function MeridianMark({ className = "h-6 w-6", glow = true, animated = true, title }: MeridianMarkProps) {
  const reduceMotion = useReducedMotion();
  const moving = animated && !reduceMotion;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gapId = `sbm-gap-${uid}`;
  const letterId = `sbm-letter-${uid}`;
  const frontId = `sbm-front-${uid}`;
  const loop = `${ORBIT_SECONDS}s`;

  return (
    <svg
      viewBox="60 300 1160 630"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      data-meridian-mark=""
      data-animated={moving ? "true" : "false"}
      className={cn("shrink-0 overflow-visible", glow && "drop-shadow-[0_0_8px_rgba(244,173,63,0.45)]", className)}
      style={{ color: MERIDIAN_COLOR }}
    >
      {moving && <style>{MOTION_CSS}</style>}
      <defs>
        {/* Cuts the M where the near half of the orbit crosses it. */}
        <mask id={gapId} maskUnits="userSpaceOnUse" x="0" y="0" width="1300" height="1300">
          <rect width="1300" height="1300" fill="#fff" />
          <path d={ORBIT_FRONT_PATH} fill="none" stroke="#000" strokeWidth="78" strokeLinecap="round" />
        </mask>
        <clipPath id={letterId}>
          <path d={M_PATH} />
        </clipPath>
        <clipPath id={frontId}>
          <path d={FRONT_HALF_PATH} />
        </clipPath>
      </defs>

      <g className={moving ? "sbm-float" : undefined}>
        {/* Orbit: thin on the far side, heavier on the near side for depth. */}
        <path d={ORBIT_PATH} fill="none" stroke="currentColor" strokeOpacity="0.8" strokeWidth="26" />
        <path d={ORBIT_FRONT_PATH} fill="none" stroke="currentColor" strokeWidth="40" strokeLinecap="round" />

        {moving && (
          <path
            d={ORBIT_PATH}
            pathLength={1}
            fill="none"
            stroke={MERIDIAN_LIGHT}
            strokeWidth="40"
            strokeLinecap="round"
            strokeDasharray="0.14 0.86"
          >
            <animate attributeName="stroke-dashoffset" values="0.14;-0.86" dur={loop} repeatCount="indefinite" />
          </path>
        )}

        {/* Satellite on the far side: drawn under the M so the letter hides it. */}
        <circle r="46" fill="currentColor" {...(moving ? {} : { cx: 1111, cy: 343 })}>
          {moving && <animateMotion dur={loop} repeatCount="indefinite" path={ORBIT_PATH} />}
        </circle>

        <g mask={`url(#${gapId})`}>
          <path className={moving ? "sbm-letter" : undefined} d={M_PATH} fill="currentColor" />
          {moving && (
            <>
              <path
                className="sbm-ink"
                d={M_PATH}
                pathLength={1}
                fill="none"
                stroke="currentColor"
                strokeWidth="18"
                strokeLinejoin="round"
              />
              <path
                className="sbm-pen"
                d={M_PATH}
                pathLength={1}
                fill="none"
                stroke={MERIDIAN_LIGHT}
                strokeWidth="44"
                strokeLinecap="round"
                strokeLinejoin="round"
                clipPath={`url(#${letterId})`}
              />
            </>
          )}
        </g>

        {/* The same satellite again, shown only on the near half, over the M. */}
        <g clipPath={`url(#${frontId})`}>
          <circle r="46" fill="currentColor" {...(moving ? {} : { cx: 1111, cy: 343 })}>
            {moving && <animateMotion dur={loop} repeatCount="indefinite" path={ORBIT_PATH} />}
          </circle>
        </g>
      </g>
    </svg>
  );
}

export default MeridianMark;
