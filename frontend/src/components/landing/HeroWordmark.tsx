import { useId, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { cn } from "@/lib/utils";

const FONT = '"SideBy Wordmark", ui-serif, Georgia, serif';
const FONT_SIZE = 200;
/** Gap between each half and the seam, in SVG units. */
const GAP = 34;
/** Bodoni Moda italic leans roughly 12°; the seam leans with it. */
const LEAN = Math.tan((12 * Math.PI) / 180);
const DASH = 1800;

type Box = { x: number; y: number; w: number; h: number };

/**
 * The brand wordmark, split into "Side" and "By" by a yellow seam.
 * On load the halves are written with a pen stroke while they slide apart,
 * then fill with a brushed-metal gradient and catch one sweep of light.
 * Hover replays the light. Decorative: the page's h1 carries the meaning.
 */
export function HeroWordmark({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const rootRef = useRef<SVGSVGElement>(null);
  const sideRef = useRef<SVGTextElement>(null);
  const byRef = useRef<SVGTextElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [fontReady, setFontReady] = useState(false);

  // Wait for the subset font (2 KB, self-hosted) so the pen stroke traces the real glyphs.
  useLayoutEffect(() => {
    let cancelled = false;
    const done = () => !cancelled && setFontReady(true);
    if (!("fonts" in document)) return done();
    const timeout = window.setTimeout(done, 1500);
    document.fonts
      .load(`italic 500 ${FONT_SIZE}px "SideBy Wordmark"`, "SideBy")
      .then(done, done)
      .finally(() => window.clearTimeout(timeout));
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, []);

  // Fit the viewBox tightly around the rendered glyphs.
  useLayoutEffect(() => {
    if (!fontReady || !sideRef.current || !byRef.current) return;
    const a = sideRef.current.getBBox();
    const b = byRef.current.getBBox();
    const x = Math.min(a.x, b.x) - 12;
    const y = Math.min(a.y, b.y) - 8;
    const right = Math.max(a.x + a.width, b.x + b.width) + 24;
    const bottom = Math.max(a.y + a.height, b.y + b.height) + 8;
    setBox({ x, y, w: right - x, h: bottom - y });
  }, [fontReady]);

  useGSAP(
    () => {
      if (!box) return;
      const mm = gsap.matchMedia();
      mm.add(
        { motion: "(prefers-reduced-motion: no-preference)", fine: "(hover: hover) and (pointer: fine)" },
        (ctx) => {
          const { motion, fine } = ctx.conditions as { motion: boolean; fine: boolean };
          const letters = [sideRef.current, byRef.current];
          const shine = rootRef.current?.querySelector(".wm-shine");
          const sweep = () =>
            shine &&
            gsap.fromTo(shine, { x: box.x - box.w * 0.5 }, { x: box.x + box.w * 1.1, duration: 1.25, ease: "power2.inOut" });

          if (!motion) return;

          const tl = gsap.timeline({ delay: 0.15 });
          tl.from(".wm-seam", { scaleY: 0, transformOrigin: "50% 0%", duration: 0.75, ease: "power3.inOut" })
            .from(".wm-seam-glow", { opacity: 0, duration: 0.6 }, "<0.3")
            .fromTo(
              letters,
              { strokeDashoffset: DASH, fillOpacity: 0, strokeOpacity: 1 },
              { strokeDashoffset: 0, duration: 1.9, ease: "power1.inOut", stagger: 0.12 },
              0.35,
            )
            .from(sideRef.current, { x: GAP * 2.4, duration: 1.4, ease: "expo.out" }, 0.35)
            .from(byRef.current, { x: -GAP * 2.4, duration: 1.4, ease: "expo.out" }, 0.35)
            .to(letters, { fillOpacity: 1, strokeOpacity: 0.22, duration: 0.9, ease: "power2.out" }, 1.55)
            .add(() => {
              sweep();
            }, 2.05);

          if (!fine || !rootRef.current) return;
          const svg = rootRef.current;
          let last = 0;
          const onEnter = () => {
            const now = performance.now();
            if (now - last < 1400 || tl.isActive()) return;
            last = now;
            sweep();
          };
          svg.addEventListener("pointerenter", onEnter);
          return () => svg.removeEventListener("pointerenter", onEnter);
        },
      );
      return () => mm.revert();
    },
    { scope: rootRef, dependencies: [box] },
  );

  const seamTop = box ? box.y + 6 : -170;
  const seamBottom = box ? box.y + box.h - 4 : 50;
  // The seam passes through x=0 at the baseline and leans with the italics.
  const seamX1 = LEAN * -seamTop;
  const seamX2 = LEAN * -seamBottom;

  const textProps = {
    y: 0,
    fontFamily: FONT,
    fontStyle: "italic" as const,
    fontWeight: 500,
    fontSize: FONT_SIZE,
    fill: `url(#wm-metal-${uid})`,
    stroke: "#f4f1e6",
    strokeWidth: 1.4,
    strokeDasharray: DASH,
    strokeLinejoin: "round" as const,
    paintOrder: "stroke",
  };

  return (
    <svg
      ref={rootRef}
      aria-hidden="true"
      focusable="false"
      viewBox={box ? `${box.x} ${box.y} ${box.w} ${box.h}` : "-420 -170 700 220"}
      className={cn("block h-auto w-full overflow-visible transition-opacity duration-300", box ? "opacity-100" : "opacity-0", className)}
    >
      <defs>
        <linearGradient id={`wm-metal-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbfaf6" />
          <stop offset="0.46" stopColor="#d9d7d0" />
          <stop offset="0.52" stopColor="#8e8c86" />
          <stop offset="0.78" stopColor="#cfcdc6" />
          <stop offset="1" stopColor="#f3f2ed" />
        </linearGradient>
        <linearGradient id={`wm-shine-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff7c2" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff3a8" stopOpacity="0.95" />
          <stop offset="1" stopColor="#fff7c2" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`wm-seam-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#facc15" stopOpacity="0" />
          <stop offset="0.18" stopColor="#facc15" />
          <stop offset="0.82" stopColor="#fde047" />
          <stop offset="1" stopColor="#facc15" stopOpacity="0" />
        </linearGradient>
        <filter id={`wm-glow-${uid}`} x="-200%" y="-20%" width="500%" height="140%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <clipPath id={`wm-clip-${uid}`}>
          <text {...textProps} x={-GAP} textAnchor="end">Side</text>
          <text {...textProps} x={GAP} textAnchor="start">By</text>
        </clipPath>
      </defs>

      <g className="wm-seam-glow" opacity="0.55">
        <line
          x1={seamX1}
          y1={seamTop}
          x2={seamX2}
          y2={seamBottom}
          stroke={`url(#wm-seam-${uid})`}
          strokeWidth="10"
          filter={`url(#wm-glow-${uid})`}
        />
      </g>
      <line
        className="wm-seam"
        x1={seamX1}
        y1={seamTop}
        x2={seamX2}
        y2={seamBottom}
        stroke={`url(#wm-seam-${uid})`}
        strokeWidth="2.25"
        strokeLinecap="round"
      />

      <text ref={sideRef} {...textProps} x={-GAP} textAnchor="end">Side</text>
      <text ref={byRef} {...textProps} x={GAP} textAnchor="start">By</text>

      {box && (
        <g clipPath={`url(#wm-clip-${uid})`} style={{ mixBlendMode: "screen" }}>
          <g className="wm-shine" transform={`translate(${box.x - box.w} 0)`}>
            <rect
              x={0}
              y={box.y}
              width={box.w * 0.32}
              height={box.h}
              fill={`url(#wm-shine-${uid})`}
              transform="skewX(-12)"
            />
          </g>
        </g>
      )}
    </svg>
  );
}
