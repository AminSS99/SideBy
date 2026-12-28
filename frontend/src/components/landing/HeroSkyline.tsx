import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const GAP = 9; // px between bar centres
const BAR = 3; // bar width in px
const GRAY: [number, number, number] = [150, 148, 140];
const YELLOW: [number, number, number] = [250, 204, 21];

type Bar = { base: number; lift: number; heat: number; delay: number };

/** Deterministic pseudo-noise so the skyline looks the same on every visit. */
function heightAt(i: number) {
  const n = Math.sin(i * 0.21) * 0.5 + Math.sin(i * 0.057 + 1.3) * 0.35 + Math.sin(i * 0.91 + 0.4) * 0.15;
  return 0.12 + ((n + 1) / 2) * 0.3;
}

/**
 * A field of thin score bars along the bottom of the hero, like a long
 * comparison chart seen from far away. Bars grow out from the centre on
 * load; with a mouse, bars near the cursor rise and warm to yellow.
 * Canvas 2D, draws only while something is moving.
 */
export function HeroSkyline({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let bars: Bar[] = [];
    let width = 0;
    let height = 0;
    let raf = 0;
    let start = 0;
    let pointerX = -9999;
    let pointerY = -9999;
    let inView = true;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.ceil(width / GAP) + 1;
      const centre = count / 2;
      bars = Array.from({ length: count }, (_, i) => ({
        base: heightAt(i - Math.floor(centre)),
        lift: bars[i]?.lift ?? 0,
        heat: bars[i]?.heat ?? 0,
        delay: (Math.abs(i - centre) / centre) * 900,
      }));
      schedule();
    };

    // Cache unit vertical gradients quantized by heat bucket (0..64) to avoid
    // allocating ~160 CanvasGradient objects per animation frame.
    const gradientCache = new Map<number, CanvasGradient>();
    const getUnitGradient = (bucket: number, r: number, g: number, b: number, alpha: number) => {
      let grad = gradientCache.get(bucket);
      if (!grad) {
        grad = ctx.createLinearGradient(0, 0, 0, 1);
        grad.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        gradientCache.set(bucket, grad);
      }
      return grad;
    };

    const draw = (now: number) => {
      raf = 0;
      if (!start) start = now;
      const elapsed = reduced ? Infinity : now - start;
      let moving = false;
      ctx.clearRect(0, 0, width, height);

      const offset = (width - (bars.length - 1) * GAP) / 2;
      for (let i = 0; i < bars.length; i++) {
        const bar = bars[i];
        const x = offset + i * GAP;
        const intro = Math.min(1, Math.max(0, (elapsed - bar.delay) / 900));
        const grow = 1 - Math.pow(1 - intro, 3);
        if (intro < 1) moving = true;

        // Proximity to the cursor, 0..1
        const dx = (x - pointerX) / 150;
        const dy = Math.max(0, (height * 0.25 - pointerY) / height);
        const near = finePointer && !reduced ? Math.exp(-dx * dx) * Math.max(0, 1 - dy) : 0;
        const nextLift = bar.lift + (near * 0.22 - bar.lift) * 0.12;
        const nextHeat = bar.heat + (near - bar.heat) * 0.1;
        if (Math.abs(nextLift - bar.lift) > 0.0005 || Math.abs(nextHeat - bar.heat) > 0.002) moving = true;
        bar.lift = nextLift;
        bar.heat = nextHeat;

        const h = (bar.base + bar.lift) * height * grow;
        if (h < 1) continue;
        const bucket = Math.round(bar.heat * 64);
        const qHeat = bucket / 64;
        const r = Math.round(GRAY[0] + (YELLOW[0] - GRAY[0]) * qHeat);
        const g = Math.round(GRAY[1] + (YELLOW[1] - GRAY[1]) * qHeat);
        const b = Math.round(GRAY[2] + (YELLOW[2] - GRAY[2]) * qHeat);
        const alpha = 0.16 + qHeat * 0.5;
        ctx.save();
        ctx.translate(x - BAR / 2, height - h);
        ctx.scale(1, h);
        ctx.fillStyle = getUnitGradient(bucket, r, g, b, alpha);
        ctx.fillRect(0, 0, BAR, 1);
        ctx.restore();
        // a bright cap on each bar, like the end of a score bar
        ctx.fillStyle = `rgba(${r},${g},${b},${Math.min(1, alpha * 1.9)})`;
        ctx.fillRect(x - BAR / 2, height - h, BAR, 1.5);
      }
      if (moving) schedule();
    };

    const schedule = () => {
      if (!raf && inView && !document.hidden) raf = requestAnimationFrame(draw);
    };

    const onPointer = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerX = event.clientX - rect.left;
      pointerY = event.clientY - rect.top;
      schedule();
    };
    const onLeave = () => {
      pointerX = -9999;
      pointerY = -9999;
      schedule();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      schedule();
    });
    intersection.observe(canvas);
    document.addEventListener("visibilitychange", schedule);
    if (finePointer && !reduced) {
      window.addEventListener("pointermove", onPointer, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);
    }
    resize();

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none block [mask-image:linear-gradient(to_top,transparent,black_18%,black_70%,transparent)]",
        className,
      )}
    />
  );
}
