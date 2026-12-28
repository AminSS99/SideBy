/* eslint-disable react-refresh/only-export-components */
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { ShaderMount as PaperShaderMount } from "@paper-design/shaders";
import { cn } from "@/lib/utils";
import { useCorbelReducedMotion } from "@/components/ui/corbel-motion";
import {
  acquireWebGLSlot,
  releaseWebGLSlot,
  subscribeWebGLSlots,
} from "@/components/ui/liquid-metal-registry";

export type LiquidMetalTint = "cockpit" | "orizonte" | "rallia" | "sideby";
export type LiquidMetalMode = "webgl" | "css" | "auto";
export type LiquidMetalViewMode = "text" | "icon";
export type LiquidMetalSize = "sm" | "md" | "lg";
export type LiquidMetalTone = "chrome" | "gold";

export interface LiquidMetalTintPreset {
  rimTint: string;
  focusRingColor: string;
  focusRingOffset: string;
  focusRingClass: string;
  shiftRed: number;
  shiftBlue: number;
  colorBack: string;
}

export const LIQUID_METAL_TINTS: Record<LiquidMetalTint, LiquidMetalTintPreset> = {
  cockpit: {
    rimTint: "rgba(248, 113, 113, 0.55)",
    focusRingColor: "#f87171",
    focusRingOffset: "#090910",
    focusRingClass:
      "focus-visible:ring-[#f87171] focus-visible:ring-offset-[#090910]",
    shiftRed: 0.48,
    shiftBlue: -0.25,
    colorBack: "#180a0b",
  },
  orizonte: {
    rimTint: "rgba(96, 165, 250, 0.55)",
    focusRingColor: "#60a5fa",
    focusRingOffset: "#05070e",
    focusRingClass:
      "focus-visible:ring-[#60a5fa] focus-visible:ring-offset-[#05070e]",
    shiftRed: -0.2,
    shiftBlue: 0.45,
    colorBack: "#091024",
  },
  rallia: {
    rimTint: "rgba(192, 132, 252, 0.55)",
    focusRingColor: "#c084fc",
    focusRingOffset: "#070709",
    focusRingClass:
      "focus-visible:ring-[#c084fc] focus-visible:ring-offset-[#070709]",
    shiftRed: 0.3,
    shiftBlue: 0.4,
    colorBack: "#130b20",
  },
  sideby: {
    rimTint: "rgba(250, 204, 21, 0.62)",
    focusRingColor: "#facc15",
    focusRingOffset: "#070605",
    focusRingClass:
      "focus-visible:ring-[#facc15] focus-visible:ring-offset-[#070605]",
    shiftRed: 0.42,
    shiftBlue: -0.3,
    colorBack: "#181305",
  },
};

const IDLE_SPEED = 0.08;
const HOVER_SPEED = 0.14;
const RIPPLE_DURATION_MS = 500;
const CLICK_PULSE_DURATION_MS = 220;

interface RippleState {
  id: number;
  x: number;
  y: number;
}

function prefersSaveData(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  return Boolean(conn?.saveData);
}

const SIZE_CLASSES: Record<LiquidMetalSize, string> = {
  sm: "min-h-11 px-4 py-2 text-xs sm:px-5",
  md: "min-h-11 px-4 py-2.5 text-xs sm:px-5 sm:text-sm",
  lg: "min-h-[52px] px-6 py-3 text-sm sm:px-7",
};

export interface LiquidMetalButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  mode?: LiquidMetalMode;
  tint?: LiquidMetalTint;
  viewMode?: LiquidMetalViewMode;
  size?: LiquidMetalSize;
  /** Backwards-compatible tone alias; `gold` aligns with SideBy amber accents. */
  tone?: LiquidMetalTone;
  label?: string;
  contentClassName?: string;
  icon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  loading?: boolean;
  fullWidth?: boolean;
  /** When provided, renders a semantic react-router-dom Link instead of a button. */
  to?: string;
  children?: React.ReactNode;
}

export const LiquidMetalButton = React.forwardRef<
  HTMLElement,
  LiquidMetalButtonProps
>(function LiquidMetalButton(
  {
    mode = "css",
    tint,
    tone,
    size = "md",
    label,
    contentClassName,
    viewMode = "text",
    icon,
    trailingIcon,
    loading = false,
    fullWidth = false,
    disabled = false,
    type = "button",
    to,
    className,
    style,
    onClick,
    onPointerDown,
    onPointerUp,
    onPointerCancel,
    onPointerEnter,
    onPointerLeave,
    onKeyDown,
    onKeyUp,
    children,
    ...rest
  },
  forwardedRef,
) {
  const resolvedTint: LiquidMetalTint = tint ?? "sideby";
  const slotId = useId();
  const reducedMotion = useCorbelReducedMotion();
  const preset = LIQUID_METAL_TINTS[resolvedTint];
  const isDisabled = disabled || loading;

  const elementRef = useRef<HTMLElement | null>(null);
  const shaderHostRef = useRef<HTMLDivElement | null>(null);
  const shaderMountRef = useRef<PaperShaderMount | null>(null);
  const hoveredRef = useRef(false);
  const clickPulseTimerRef = useRef<number | null>(null);
  const rippleTimersRef = useRef<Set<number>>(new Set());
  const rippleIdRef = useRef(0);

  const [isPressed, setIsPressed] = useState(false);
  const [ripples, setRipples] = useState<RippleState[]>([]);
  const [isInView, setIsInView] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const [hasWebGLSlot, setHasWebGLSlot] = useState(false);

  const setMergedRef = useCallback(
    (node: HTMLElement | null) => {
      elementRef.current = node;
      if (typeof forwardedRef === "function") {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef],
  );

  const wantsWebGL =
    (mode === "webgl" || mode === "auto") &&
    !reducedMotion &&
    !prefersSaveData() &&
    !webglFailed;

  // Observe viewport visibility so off-screen buttons pause and release WebGL slots.
  useEffect(() => {
    if (!wantsWebGL) {
      setIsInView(false);
      return;
    }

    const node = elementRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setIsInView(true);
      return;
    }

    setIsInView(true);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting);
        }
      },
      { rootMargin: "80px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [wantsWebGL]);

  // Ref-counted WebGL budget slot acquisition and automatic retry when another button releases.
  useEffect(() => {
    if (!wantsWebGL || !isInView) {
      releaseWebGLSlot(slotId);
      setHasWebGLSlot(false);
      return;
    }

    const tryAcquire = () => {
      const acquired = acquireWebGLSlot(slotId);
      setHasWebGLSlot(acquired);
    };

    tryAcquire();
    const unsubscribe = subscribeWebGLSlots(() => {
      tryAcquire();
    });

    return () => {
      unsubscribe();
      releaseWebGLSlot(slotId);
      setHasWebGLSlot(false);
    };
  }, [wantsWebGL, isInView, slotId]);

  // Mount / dispose Paper ShaderMount when a WebGL slot is held.
  useEffect(() => {
    if (!wantsWebGL || !hasWebGLSlot) {
      if (shaderMountRef.current) {
        shaderMountRef.current.dispose();
        shaderMountRef.current = null;
      }
      return;
    }

    const host = shaderHostRef.current;
    if (!host) return;

    let disposed = false;
    let canvas: HTMLCanvasElement | null = null;

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      if (disposed) return;
      shaderMountRef.current?.dispose();
      shaderMountRef.current = null;
      releaseWebGLSlot(slotId);
      setHasWebGLSlot(false);
      setWebglFailed(true);
    };

    const handleVisibility = () => {
      const mount = shaderMountRef.current;
      if (!mount) return;
      if (document.visibilityState === "hidden") {
        mount.setSpeed(0);
      } else {
        mount.setSpeed(hoveredRef.current ? HOVER_SPEED : IDLE_SPEED);
      }
    };

    void import("@paper-design/shaders")
      .then(
        ({
          LiquidMetalShapes,
          ShaderFitOptions,
          ShaderMount,
          getShaderColorFromString,
          liquidMetalFragmentShader,
        }) => {
          if (disposed) return;
          const mount = new ShaderMount(
            host,
            liquidMetalFragmentShader,
            {
              u_colorBack: getShaderColorFromString(preset.colorBack),
              u_colorTint: getShaderColorFromString("#ffffff"),
              u_image: undefined,
              u_repetition: 2,
              u_softness: 0.22,
              u_shiftRed: preset.shiftRed,
              u_shiftBlue: preset.shiftBlue,
              u_distortion: 0.1,
              u_contour: 0.4,
              u_angle: 45,
              u_shape: LiquidMetalShapes.none,
              u_isImage: false,
              u_fit: ShaderFitOptions.none,
              u_scale: 1,
              u_rotation: 0,
              u_offsetX: 0,
              u_offsetY: 0,
              u_originX: 0.5,
              u_originY: 0.5,
              u_worldWidth: 0,
              u_worldHeight: 0,
            },
            { alpha: false, antialias: false, powerPreference: "low-power" },
            document.visibilityState === "hidden"
              ? 0
              : hoveredRef.current
                ? HOVER_SPEED
                : IDLE_SPEED,
            0,
            1,
            480000,
          );

          shaderMountRef.current = mount;
          canvas = mount.canvasElement;
          canvas.setAttribute("aria-hidden", "true");
          canvas.setAttribute("data-liquid-metal-canvas", "true");
          canvas.addEventListener("webglcontextlost", handleContextLost);
          document.addEventListener("visibilitychange", handleVisibility);
        },
      )
      .catch(() => {
        if (disposed) return;
        releaseWebGLSlot(slotId);
        setHasWebGLSlot(false);
        setWebglFailed(true);
      });

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (canvas) {
        canvas.removeEventListener("webglcontextlost", handleContextLost);
      }
      if (shaderMountRef.current) {
        shaderMountRef.current.dispose();
        shaderMountRef.current = null;
      }
    };
  }, [wantsWebGL, hasWebGLSlot, preset.colorBack, preset.shiftRed, preset.shiftBlue, slotId]);

  useEffect(() => {
    const timers = rippleTimersRef.current;
    return () => {
      if (clickPulseTimerRef.current !== null) {
        window.clearTimeout(clickPulseTimerRef.current);
      }
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const triggerPulseAndRipple = useCallback(
    (clientX?: number, clientY?: number) => {
      if (reducedMotion || isDisabled) return;

      const mount = shaderMountRef.current;
      if (mount) {
        if (clickPulseTimerRef.current !== null) {
          window.clearTimeout(clickPulseTimerRef.current);
        }
        mount.setSpeed(0.28);
        clickPulseTimerRef.current = window.setTimeout(() => {
          clickPulseTimerRef.current = null;
          if (shaderMountRef.current) {
            shaderMountRef.current.setSpeed(
              hoveredRef.current ? HOVER_SPEED : IDLE_SPEED,
            );
          }
        }, CLICK_PULSE_DURATION_MS);
      }

      const el = elementRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x =
        clientX !== undefined && clientX > 0 ? clientX - rect.left : rect.width / 2;
      const y =
        clientY !== undefined && clientY > 0 ? clientY - rect.top : rect.height / 2;

      const id = ++rippleIdRef.current;
      setRipples((prev) => [...prev.slice(-3), { id, x, y }]);
      const timer = window.setTimeout(() => {
        rippleTimersRef.current.delete(timer);
        setRipples((prev) => prev.filter((item) => item.id !== id));
      }, RIPPLE_DURATION_MS);
      rippleTimersRef.current.add(timer);
    },
    [reducedMotion, isDisabled],
  );

  const handlePointerEnter = (event: React.PointerEvent<HTMLElement>) => {
    hoveredRef.current = true;
    if (!reducedMotion && shaderMountRef.current) {
      shaderMountRef.current.setSpeed(HOVER_SPEED);
    }
    onPointerEnter?.(event as React.PointerEvent<HTMLButtonElement>);
  };

  const handlePointerLeave = (event: React.PointerEvent<HTMLElement>) => {
    hoveredRef.current = false;
    setIsPressed(false);
    if (shaderMountRef.current) {
      shaderMountRef.current.setSpeed(IDLE_SPEED);
    }
    onPointerLeave?.(event as React.PointerEvent<HTMLButtonElement>);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (!isDisabled) setIsPressed(true);
    onPointerDown?.(event as React.PointerEvent<HTMLButtonElement>);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    setIsPressed(false);
    onPointerUp?.(event as React.PointerEvent<HTMLButtonElement>);
  };

  const handlePointerCancel = (event: React.PointerEvent<HTMLElement>) => {
    setIsPressed(false);
    onPointerCancel?.(event as React.PointerEvent<HTMLButtonElement>);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if ((event.key === "Enter" || event.key === " ") && !isDisabled) {
      setIsPressed(true);
      if (event.key === "Enter") {
        triggerPulseAndRipple();
      }
    }
    onKeyDown?.(event as React.KeyboardEvent<HTMLButtonElement>);
  };

  const handleKeyUp = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === " " && !isDisabled) {
      setIsPressed(false);
      triggerPulseAndRipple();
    } else if (event.key === "Enter") {
      setIsPressed(false);
    }
    onKeyUp?.(event as React.KeyboardEvent<HTMLButtonElement>);
  };

  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    if (isDisabled) {
      event.preventDefault();
      return;
    }
    triggerPulseAndRipple(event.clientX, event.clientY);
    onClick?.(event as React.MouseEvent<HTMLButtonElement>);
  };

  const activeEngine = wantsWebGL && hasWebGLSlot ? "webgl" : "css";

  const sharedStyle = {
    "--lm-rim-tint": preset.rimTint,
    "--lm-focus-ring": preset.focusRingColor,
    "--lm-focus-offset": preset.focusRingOffset,
    ...style,
  } as React.CSSProperties;

  const sharedClassName = cn(
    "lm-btn group/lm relative inline-flex max-w-full touch-manipulation select-none items-center justify-center gap-2 overflow-hidden rounded-full font-semibold text-[#f3f4f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55 disabled:text-[#a1a1aa]",
    preset.focusRingClass,
    viewMode === "icon"
      ? "h-11 w-11 shrink-0 p-0"
      : SIZE_CLASSES[size],
    tone === "gold" && "text-amber-100",
    fullWidth && "w-full",
    className,
  );

  const visibleText = children ?? label;
  const resolvedAriaLabel =
    rest["aria-label"] ?? (viewMode === "icon" ? label : undefined);

  const innerContent = (
    <>
      <span
        className={cn(
          "lm-btn__rim pointer-events-none absolute inset-0 overflow-hidden rounded-full",
          activeEngine === "css" && "lm-btn__rim--css",
        )}
        aria-hidden="true"
      >
        {activeEngine === "webgl" && (
          <span
            ref={shaderHostRef}
            className="pointer-events-none absolute inset-0 block h-full w-full overflow-hidden rounded-full"
            aria-hidden="true"
          />
        )}
      </span>

      <span
        className="lm-btn__core pointer-events-none absolute inset-[2px] rounded-full bg-gradient-to-b from-[#1c1c20] to-[#050507] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
        aria-hidden="true"
      />

      {!reducedMotion &&
        ripples.map((ripple) => (
          <span
            key={ripple.id}
            className="lm-btn__ripple pointer-events-none absolute z-10 rounded-full"
            style={{ left: ripple.x, top: ripple.y }}
            aria-hidden="true"
          />
        ))}

      <span className={cn("relative z-20 inline-flex min-w-0 items-center justify-center gap-2 leading-snug", contentClassName)}>
        {loading ? (
          <span
            className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-white/25 border-t-[#f3f4f6]"
            aria-hidden="true"
          />
        ) : icon ? (
          <span
            className="inline-flex shrink-0 items-center justify-center [&>svg]:h-4 [&>svg]:w-4"
            aria-hidden="true"
          >
            {icon}
          </span>
        ) : null}
        {viewMode === "text" && visibleText ? (
          <span className="inline-flex min-w-0 items-center justify-center gap-1.5 text-center">
            {visibleText}
          </span>
        ) : null}
        {viewMode === "text" && trailingIcon ? (
          <span
            className="inline-flex shrink-0 items-center justify-center [&>svg]:h-3.5 [&>svg]:w-3.5"
            aria-hidden="true"
          >
            {trailingIcon}
          </span>
        ) : null}
      </span>
    </>
  );

  if (to) {
    return (
      <Link
        ref={setMergedRef as React.Ref<HTMLAnchorElement>}
        to={to}
        aria-disabled={isDisabled || undefined}
        aria-busy={loading || undefined}
        data-liquid-metal-button=""
        data-lm-mode={mode}
        data-lm-engine={activeEngine}
        data-lm-tint={resolvedTint}
        data-pressed={isPressed ? "true" : undefined}
        onClick={handleClick}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        style={sharedStyle}
        className={sharedClassName}
        title={rest.title}
        aria-label={resolvedAriaLabel}
      >
        {innerContent}
      </Link>
    );
  }

  return (
    <button
      ref={setMergedRef as React.Ref<HTMLButtonElement>}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      data-liquid-metal-button=""
      data-lm-mode={mode}
      data-lm-engine={activeEngine}
      data-lm-tint={resolvedTint}
      data-pressed={isPressed ? "true" : undefined}
      onClick={handleClick}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      style={sharedStyle}
      className={sharedClassName}
      aria-label={resolvedAriaLabel}
      {...rest}
    >
      {innerContent}
    </button>
  );
});
