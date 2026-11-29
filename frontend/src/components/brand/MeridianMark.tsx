import { useId } from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

// SideBy's Meridian: the assistant mark. The two SideBy columns stand inside a
// tilted orbit with the comparison diamond between them, the same family as
// Orizonte's Meridian. When it appears the columns write themselves in and the
// diamond drops into place; after that the diamond weighs gently from side to
// side, a light pen runs round the columns, and a comet and a satellite circle
// the orbit (behind the columns on the far side, in front on the near side).
// With reduced motion it renders the finished, still mark.

const LEFT_PILLAR = "M77 20a18 18 0 0 1 18 18v44a18 18 0 0 1-18 18a18 18 0 0 1-18-18V38a18 18 0 0 1 18-18Z";
const RIGHT_PILLAR = "M123 20a18 18 0 0 1 18 18v44a18 18 0 0 1-18 18a18 18 0 0 1-18-18V38a18 18 0 0 1 18-18Z";
// Diamond drawn around the origin, so it can scale and rock about its centre.
const DIAMOND = "M0-21L21 0L0 21L-21 0Z";
const CENTER = "100 60";

// Orbit centreline, starting at the satellite (upper right, far side) and
// running clockwise.
const ORBIT_PATH =
  "M137.1 26.2 144.2 25.6 151.0 25.4 157.4 25.3 163.4 25.6 168.9 26.1 173.9 26.8 178.3 27.8 182.1 29.1 185.3 30.6 187.9 32.3 189.7 34.2 190.9 36.4 191.4 38.7 191.2 41.1 190.3 43.7 188.8 46.5 186.5 49.3 183.6 52.2 180.1 55.2 175.9 58.2 171.2 61.2 165.9 64.3 160.1 67.2 153.9 70.2 147.2 73.0 140.2 75.8 132.9 78.4 125.4 80.9 117.6 83.2 109.7 85.4 101.7 87.4 93.8 89.1 85.8 90.6 78.0 91.9 70.4 93.0 62.9 93.8 55.8 94.4 49.0 94.6 42.6 94.7 36.6 94.4 31.1 93.9 26.1 93.2 21.7 92.2 17.9 90.9 14.7 89.4 12.1 87.7 10.3 85.8 9.1 83.6 8.6 81.3 8.8 78.9 9.7 76.3 11.2 73.5 13.5 70.7 16.4 67.8 19.9 64.8 24.1 61.8 28.8 58.8 34.1 55.7 39.9 52.8 46.1 49.8 52.8 47.0 59.8 44.2 67.1 41.6 74.6 39.1 82.4 36.8 90.3 34.6 98.3 32.6 106.2 30.9 114.2 29.4 122.0 28.1 129.6 27.0Z";
// Near half of the orbit, which passes in front of the columns.
const ORBIT_FRONT_PATH =
  "M191.2 37.3 191.4 40.1 190.6 43.2 188.8 46.5 186.0 49.9 182.3 53.4 177.6 57.0 172.2 60.6 165.9 64.3 158.9 67.8 151.3 71.3 143.1 74.7 134.4 77.9 125.4 80.9 116.0 83.7 106.5 86.2 97.0 88.4 87.4 90.4 78.0 91.9 68.9 93.2 60.1 94.1 51.7 94.6 43.8 94.7 36.6 94.4 30.1 93.8 24.3 92.8 19.3 91.4 15.3 89.7 12.1 87.7 10.0 85.4 8.8 82.7";
// Everything below the orbit's long axis: where the satellite is in front.
const FRONT_HALF_PATH = "M-82.4 105.5L282.4 14.5L282.4 200L-82.4 200Z";

const ORBIT_SECONDS = 3.6;
const ORANGE = "#fb923c";
const CREAM = "#fdfbf7";
const LIGHT = "#ffedd5";

interface MeridianMarkProps {
  className?: string;
  glow?: boolean;
  /** Set false for a still mark (for example in dense lists). */
  animated?: boolean;
  title?: string;
}

export const MeridianMark = ({ className = "h-6 w-6", glow = true, animated = true, title }: MeridianMarkProps) => {
  const reduceMotion = useReducedMotion();
  const moving = animated && !reduceMotion;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gapId = `sbm-gap-${uid}`;
  const frontId = `sbm-front-${uid}`;
  const fillId = `sbm-fill-${uid}`;
  const loop = `${ORBIT_SECONDS}s`;
  const spline = { calcMode: "spline", keyTimes: "0;0.5;1", keySplines: "0.45 0 0.55 1;0.45 0 0.55 1" } as const;

  const pillar = (d: string, delay: number) => (
    <>
      <path
        d={d}
        pathLength={1}
        fill="none"
        stroke={CREAM}
        strokeOpacity="0.92"
        strokeWidth="8"
        strokeDasharray={moving ? "1" : undefined}
        strokeDashoffset={moving ? 1 : undefined}
      >
        {moving && (
          <animate
            attributeName="stroke-dashoffset"
            from="1"
            to="0"
            begin={`${delay}s`}
            dur="1.1s"
            fill="freeze"
            calcMode="spline"
            keyTimes="0;1"
            keySplines="0.65 0 0.35 1"
          />
        )}
      </path>
      {moving && (
        <path
          d={d}
          pathLength={1}
          fill="none"
          stroke={LIGHT}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray="0.14 0.86"
          opacity="0"
        >
          <animate attributeName="stroke-dashoffset" values="0;-1" begin={`${delay + 1.3}s`} dur="3.2s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0;0.6;0.6;0" keyTimes="0;0.1;0.85;1" begin={`${delay + 1.3}s`} dur="3.2s" repeatCount="indefinite" />
        </path>
      )}
    </>
  );

  return (
    <svg
      viewBox="0 8 200 102"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      data-meridian-mark=""
      data-animated={moving ? "true" : "false"}
      className={cn("shrink-0 overflow-visible", glow && "drop-shadow-[0_0_6px_rgba(249,115,22,0.45)]", className)}
    >
      <defs>
        <mask id={gapId} maskUnits="userSpaceOnUse" x="-20" y="-20" width="240" height="160">
          <rect x="-20" y="-20" width="240" height="160" fill="#fff" />
          <path d={ORBIT_FRONT_PATH} fill="none" stroke="#000" strokeWidth="15" strokeLinecap="round" />
        </mask>
        <clipPath id={frontId}>
          <path d={FRONT_HALF_PATH} />
        </clipPath>
        <linearGradient id={fillId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f97316" />
          <stop offset="100%" stopColor="#e11d48" />
        </linearGradient>
      </defs>

      <g>
        {moving && (
          <animateTransform
            attributeName="transform"
            type="translate"
            values="0 0;0 -3;0 0"
            dur="4.8s"
            repeatCount="indefinite"
            {...spline}
          />
        )}

        {/* Orbit: thin on the far side, heavier on the near side for depth. */}
        <path d={ORBIT_PATH} fill="none" stroke={ORANGE} strokeOpacity="0.75" strokeWidth="4" />
        <path d={ORBIT_FRONT_PATH} fill="none" stroke={ORANGE} strokeWidth="6" strokeLinecap="round" />

        {moving && (
          <path
            d={ORBIT_PATH}
            pathLength={1}
            fill="none"
            stroke={LIGHT}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray="0.14 0.86"
          >
            <animate attributeName="stroke-dashoffset" values="0.14;-0.86" dur={loop} repeatCount="indefinite" />
          </path>
        )}

        {/* Satellite on the far side: drawn under the columns so they hide it. */}
        <circle r="7" fill={ORANGE} {...(moving ? {} : { cx: 137.1, cy: 26.2 })}>
          {moving && <animateMotion dur={loop} repeatCount="indefinite" path={ORBIT_PATH} />}
        </circle>

        <g mask={`url(#${gapId})`}>
          {pillar(LEFT_PILLAR, 0)}
          {pillar(RIGHT_PILLAR, 0.25)}

          {/* The diamond between the columns: drops in, then weighs side to side. */}
          <g transform={`translate(${CENTER})`}>
            <g>
              {moving && (
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  values="-7;7;-7"
                  begin="1.5s"
                  dur="3.4s"
                  repeatCount="indefinite"
                  {...spline}
                />
              )}
              <path
                d={DIAMOND}
                transform={moving ? "scale(0)" : undefined}
                fill={`url(#${fillId})`}
                stroke="#0c0b0a"
                strokeWidth="4"
                strokeLinejoin="round"
              >
                {moving && (
                  <animateTransform
                    attributeName="transform"
                    type="scale"
                    values="0;1.18;1"
                    keyTimes="0;0.7;1"
                    begin="0.9s"
                    dur="0.55s"
                    fill="freeze"
                  />
                )}
              </path>
            </g>
          </g>
        </g>

        {/* The same satellite again, shown only on the near half, over the columns. */}
        <g clipPath={`url(#${frontId})`}>
          <circle r="7" fill={ORANGE} {...(moving ? {} : { cx: 137.1, cy: 26.2 })}>
            {moving && <animateMotion dur={loop} repeatCount="indefinite" path={ORBIT_PATH} />}
          </circle>
        </g>
      </g>
    </svg>
  );
};

export default MeridianMark;
