import React, { useRef, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  spotlightColor?: string;
  active?: boolean;
  tilt?: boolean;
}

/**
 * ReactBits.dev-inspired SpotlightCard with GPU-composited radial spotlight glow,
 * bright border-edge follow highlight, and optional subtle 3D perspective tilt on
 * desktop fine-pointer devices. Respects `prefers-reduced-motion` and touch devices.
 */
export function SpotlightCard({
  className,
  children,
  spotlightColor = "rgba(251, 191, 36, 0.18)",
  active = false,
  tilt = true,
  onMouseMove,
  onMouseLeave,
  style,
  ...rest
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    onMouseMove?.(event);
    const el = cardRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const rect = el.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    el.style.setProperty("--spot-x", `${x}px`);
    el.style.setProperty("--spot-y", `${y}px`);

    if (tilt && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      const rx = ((y / rect.height) - 0.5) * -4.2;
      const ry = ((x / rect.width) - 0.5) * 4.2;
      el.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-2px)`;
    }
  };

  const handleMouseLeave = (event: React.MouseEvent<HTMLDivElement>) => {
    onMouseLeave?.(event);
    const el = cardRef.current;
    if (!el) return;
    el.style.transform = "";
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={
        {
          "--spot-color": spotlightColor,
          ...style,
        } as React.CSSProperties
      }
      className={cn(
        "group/spot relative overflow-hidden rounded-2xl border bg-[#0f0d0b]/95 transition-[transform,border-color,box-shadow] duration-300 ease-out will-change-transform motion-reduce:transform-none",
        active
          ? "border-amber-300/45 bg-gradient-to-br from-amber-500/[0.12] via-[#12100d] to-orange-500/[0.06] shadow-[0_24px_70px_-32px_rgba(251,191,36,0.55)]"
          : "border-white/[0.09] hover:border-white/[0.22] hover:shadow-[0_18px_50px_-28px_rgba(0,0,0,0.8)]",
        className,
      )}
      {...rest}
    >
      {/* Top specular hairline */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-px transition-opacity duration-300",
          active
            ? "bg-gradient-to-r from-transparent via-amber-300/75 to-transparent opacity-100"
            : "bg-gradient-to-r from-transparent via-white/30 to-transparent opacity-40 group-hover/spot:opacity-90",
        )}
      />
      {/* Radial mouse spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden opacity-0 transition-opacity duration-300 [@media(hover:hover)_and_(pointer:fine)]:block [@media(hover:hover)_and_(pointer:fine)]:group-hover/spot:opacity-100 motion-reduce:hidden"
        style={{
          background:
            "radial-gradient(360px circle at var(--spot-x, 50%) var(--spot-y, 0%), var(--spot-color), transparent 68%)",
        }}
      />
      {/* Tight crisp inner glow rim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden rounded-2xl opacity-0 transition-opacity duration-300 [@media(hover:hover)_and_(pointer:fine)]:block [@media(hover:hover)_and_(pointer:fine)]:group-hover/spot:opacity-100 motion-reduce:hidden"
        style={{
          background:
            "radial-gradient(180px circle at var(--spot-x, 50%) var(--spot-y, 0%), rgba(255,250,235,0.08), transparent 72%)",
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
