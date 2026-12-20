import React, { useRef } from "react";
import { cn } from "@/lib/utils";

type CommonProps = {
  children: React.ReactNode;
  className?: string;
  magnetic?: boolean;
  shimmer?: boolean;
  tone?: "gold" | "ghost";
  strength?: number;
};

type ButtonProps = CommonProps &
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    href?: undefined;
  };

type AnchorProps = CommonProps &
  React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
  };

function isAnchorProps(props: ButtonProps | AnchorProps): props is AnchorProps {
  return typeof props.href === "string";
}

/**
 * Tactile magnetic CTA button (or anchor) with subtle pointer-tracking pull,
 * sweeping specular shimmer, and crisp press detent. Respects reduced motion
 * and automatically disables magnet physics on touch devices.
 */
export function MagneticCtaButton(props: ButtonProps | AnchorProps) {
  const {
    children,
    className,
    magnetic = true,
    shimmer = true,
    tone = "gold",
    strength = 0.14,
  } = props;
  const ref = useRef<HTMLElement>(null);

  const handleMove = (event: React.MouseEvent<HTMLElement>) => {
    if (!magnetic || !ref.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = (event.clientX - (rect.left + rect.width / 2)) * strength;
    const dy = (event.clientY - (rect.top + rect.height / 2)) * strength;
    ref.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  };

  const handleLeave = () => {
    if (ref.current) ref.current.style.transform = "";
  };

  const styles = cn(
    "relative inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-xs font-bold uppercase tracking-[0.14em] transition-[transform,filter,border-color,background-color,box-shadow] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50",
    tone === "gold"
      ? "bg-gradient-to-r from-amber-400 via-orange-400 to-amber-300 text-black shadow-[0_14px_38px_-14px_rgba(251,191,36,0.8)] hover:brightness-105 hover:shadow-[0_18px_44px_-12px_rgba(251,191,36,0.95)]"
      : "border border-white/15 bg-white/[0.06] text-white hover:border-white/30 hover:bg-white/[0.11]",
    shimmer && tone === "gold" && "sb-shimmer-btn",
    className,
  );

  if (isAnchorProps(props)) {
    const {
      magnetic: _m,
      shimmer: _s,
      tone: _t,
      strength: _str,
      onMouseMove,
      onMouseLeave,
      children: _c,
      className: _cl,
      ...anchorRest
    } = props;
    return (
      <a
        ref={ref as React.RefObject<HTMLAnchorElement>}
        className={styles}
        onMouseMove={(e) => {
          handleMove(e);
          onMouseMove?.(e);
        }}
        onMouseLeave={(e) => {
          handleLeave();
          onMouseLeave?.(e);
        }}
        {...anchorRest}
      >
        {children}
      </a>
    );
  }

  const {
    magnetic: _m,
    shimmer: _s,
    tone: _t,
    strength: _str,
    type = "button",
    onMouseMove,
    onMouseLeave,
    children: _c,
    className: _cl,
    ...buttonRest
  } = props;
  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type={type}
      className={styles}
      onMouseMove={(e) => {
        handleMove(e);
        onMouseMove?.(e);
      }}
      onMouseLeave={(e) => {
        handleLeave();
        onMouseLeave?.(e);
      }}
      {...buttonRest}
    >
      {children}
    </button>
  );
}
