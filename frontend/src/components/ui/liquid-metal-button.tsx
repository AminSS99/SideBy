import { liquidMetalFragmentShader, ShaderMount } from "@paper-design/shaders";
import { Sparkles } from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

type LiquidMetalSize = "sm" | "md" | "lg";
type LiquidMetalTone = "chrome" | "gold";

export interface LiquidMetalButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** Text label. Also used as the accessible name in icon mode. */
  label?: string;
  /** Custom content; overrides `label` in text mode. */
  children?: ReactNode;
  /** `icon` renders a round button with only an icon. */
  viewMode?: "text" | "icon";
  /** Icon for icon mode (defaults to Sparkles). */
  icon?: ReactNode;
  size?: LiquidMetalSize;
  /** `chrome` = silver/gray metal, `gold` = yellow-tinted metal. */
  tone?: LiquidMetalTone;
  /** Stretch to the parent's width. */
  fullWidth?: boolean;
  /** Render as a react-router link instead of a button. */
  to?: string;
  /** Classes for the inner content row (text + icons). */
  contentClassName?: string;
}

const SIZE: Record<LiquidMetalSize, { text: string; icon: string }> = {
  sm: { text: "h-10 px-4 text-[13px]", icon: "h-10 w-10" },
  md: { text: "h-[46px] px-6 text-sm", icon: "h-[46px] w-[46px]" },
  lg: { text: "h-14 px-7 text-[15px]", icon: "h-14 w-14" },
};

const SPEED = { idle: 0.6, hover: 1, burst: 2.4 } as const;

// RGBA 0-1. Tint is applied with color burn: white = untouched chrome.
const TINT: Record<LiquidMetalTone, [number, number, number, number]> = {
  chrome: [1, 1, 1, 1],
  gold: [1, 0.82, 0.28, 1],
};

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

type ShaderHandle = InstanceType<typeof ShaderMount>;

/**
 * Pill button with a WebGL liquid-metal rim (Paper shaders).
 *
 * Each instance owns a WebGL context, and browsers cap live contexts
 * (~16 in Chromium, fewer in Safari). Use it for primary calls to action,
 * a few per screen, not for every button. A CSS chrome gradient sits under
 * the canvas, so the button still looks right if WebGL is unavailable,
 * the context is dropped, or the user prefers reduced motion.
 */
export const LiquidMetalButton = forwardRef<HTMLButtonElement | HTMLAnchorElement, LiquidMetalButtonProps>(
  function LiquidMetalButton(
    {
      label = "Get Started",
      children,
      viewMode = "text",
      icon,
      size = "md",
      tone = "chrome",
      fullWidth = false,
      to,
      className,
      contentClassName,
      disabled,
      onClick,
      onPointerEnter,
      onPointerLeave,
      onPointerDown,
      onPointerUp,
      type = "button",
      ...rest
    },
    forwardedRef,
  ) {
    const [isPressed, setIsPressed] = useState(false);
    const [ripples, setRipples] = useState<Array<{ x: number; y: number; id: number }>>([]);
    const shaderRef = useRef<HTMLSpanElement>(null);
    const shaderMount = useRef<ShaderHandle | null>(null);
    const rootRef = useRef<HTMLButtonElement | HTMLAnchorElement | null>(null);
    const rippleId = useRef(0);
    const hovered = useRef(false);
    const burstTimer = useRef<number>();

    useImperativeHandle(forwardedRef, () => rootRef.current as HTMLButtonElement & HTMLAnchorElement);

    useEffect(() => {
      const host = shaderRef.current;
      if (!host || prefersReducedMotion()) return;
      try {
        shaderMount.current = new ShaderMount(
          host,
          liquidMetalFragmentShader,
          {
            u_colorBack: [0, 0, 0, 0],
            u_colorTint: TINT[tone],
            u_repetition: 4,
            u_softness: 0.5,
            u_shiftRed: 0.3,
            u_shiftBlue: 0.3,
            u_distortion: 0,
            u_contour: 0,
            u_angle: 45,
            u_scale: 8,
            u_shape: 1,
            u_offsetX: 0.1,
            u_offsetY: -0.1,
          },
          { premultipliedAlpha: false, preserveDrawingBuffer: false },
          disabled ? 0 : SPEED.idle,
          0,
          1,
          // A rim this small never needs more than ~0.5MP; keeps GPU cost low.
          600 * 200,
        );
      } catch {
        // No WebGL: the CSS gradient underneath carries the look.
        shaderMount.current = null;
      }
      return () => {
        window.clearTimeout(burstTimer.current);
        shaderMount.current?.dispose();
        shaderMount.current = null;
      };
      // Tone is fixed per instance; remounting the GL context on every prop change is wasteful.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      shaderMount.current?.setSpeed(disabled ? 0 : hovered.current ? SPEED.hover : SPEED.idle);
    }, [disabled]);

    const setSpeed = useCallback((speed: number) => {
      if (!disabled) shaderMount.current?.setSpeed(speed);
    }, [disabled]);

    const handleClick = (event: ReactMouseEvent<HTMLButtonElement & HTMLAnchorElement>) => {
      if (disabled) return;
      setSpeed(SPEED.burst);
      window.clearTimeout(burstTimer.current);
      burstTimer.current = window.setTimeout(() => setSpeed(hovered.current ? SPEED.hover : SPEED.idle), 300);

      const rect = rootRef.current?.getBoundingClientRect();
      if (rect && !prefersReducedMotion()) {
        // Keyboard activation reports 0,0 — start the ripple from the centre instead.
        const fromPointer = event.clientX !== 0 || event.clientY !== 0;
        const ripple = {
          x: fromPointer ? event.clientX - rect.left : rect.width / 2,
          y: fromPointer ? event.clientY - rect.top : rect.height / 2,
          id: rippleId.current++,
        };
        setRipples((prev) => [...prev, ripple]);
        window.setTimeout(() => setRipples((prev) => prev.filter((r) => r.id !== ripple.id)), 600);
      }
      onClick?.(event);
    };

    const isIcon = viewMode === "icon";
    const content = isIcon ? (icon ?? <Sparkles aria-hidden="true" />) : (children ?? label);

    const sharedProps = {
      className: cn(
        "liquid-metal group relative isolate inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full",
        "font-medium tracking-[0.01em] text-[#ecebe6] focus-visible:outline-none transition-[transform,box-shadow,opacity] duration-200 ease-out",
        "shadow-[0_0_0_1px_rgba(0,0,0,.35),0_20px_12px_rgba(0,0,0,.08),0_9px_9px_rgba(0,0,0,.14),0_2px_5px_rgba(0,0,0,.18)]",
        "hover:shadow-[0_0_0_1px_rgba(0,0,0,.45),0_8px_5px_rgba(0,0,0,.12),0_4px_4px_rgba(0,0,0,.16),0_1px_2px_rgba(0,0,0,.2)]",
        "focus-visible:ring-2 focus-visible:ring-yellow-300 focus-visible:ring-offset-2 focus-visible:ring-offset-black",
        "data-[pressed=true]:translate-y-px data-[pressed=true]:scale-[0.98]",
        "aria-disabled:cursor-not-allowed aria-disabled:opacity-45 disabled:cursor-not-allowed disabled:opacity-45",
        isIcon ? SIZE[size].icon : SIZE[size].text,
        fullWidth && !isIcon && "w-full",
        className,
      ),
      "data-pressed": isPressed,
      "data-tone": tone,
      onPointerEnter: (event: React.PointerEvent<HTMLButtonElement & HTMLAnchorElement>) => {
        hovered.current = true;
        setSpeed(SPEED.hover);
        onPointerEnter?.(event);
      },
      onPointerLeave: (event: React.PointerEvent<HTMLButtonElement & HTMLAnchorElement>) => {
        hovered.current = false;
        setIsPressed(false);
        setSpeed(SPEED.idle);
        onPointerLeave?.(event);
      },
      onPointerDown: (event: React.PointerEvent<HTMLButtonElement & HTMLAnchorElement>) => {
        if (!disabled) setIsPressed(true);
        onPointerDown?.(event);
      },
      onPointerUp: (event: React.PointerEvent<HTMLButtonElement & HTMLAnchorElement>) => {
        setIsPressed(false);
        onPointerUp?.(event);
      },
      onClick: handleClick,
    };

    const inner = (
      <>
        {/* Metal rim: CSS chrome fallback, WebGL canvas mounted on top */}
        <span aria-hidden="true" className="liquid-metal__rim absolute inset-0 -z-20 rounded-[inherit]">
          <span ref={shaderRef} className="liquid-metal__shader absolute inset-0 rounded-[inherit]" />
        </span>
        {/* Black core */}
        <span
          aria-hidden="true"
          className="absolute inset-[2px] -z-10 rounded-[inherit] bg-[linear-gradient(180deg,#232323_0%,#050505_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,.07)] transition-shadow duration-150 group-data-[pressed=true]:shadow-[inset_0_2px_4px_rgba(0,0,0,.5),inset_0_1px_2px_rgba(0,0,0,.35)]"
        />
        <span
          className={cn(
            "relative inline-flex items-center justify-center gap-2 whitespace-nowrap [text-shadow:0_1px_2px_rgba(0,0,0,.6)] [&_svg]:size-4 [&_svg]:shrink-0",
            tone === "gold" ? "[&_svg]:text-yellow-300" : "[&_svg]:text-[#c9c7c0]",
            contentClassName,
          )}
        >
          {content}
        </span>
        {ripples.map((ripple) => (
          <span
            key={ripple.id}
            aria-hidden="true"
            className="liquid-metal__ripple pointer-events-none absolute h-5 w-5 rounded-full"
            style={{ left: ripple.x, top: ripple.y }}
          />
        ))}
      </>
    );

    if (to) {
      return (
        <Link
          {...(rest as unknown as Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "children">)}
          {...sharedProps}
          to={to}
          ref={rootRef as React.Ref<HTMLAnchorElement>}
          aria-label={isIcon ? label : rest["aria-label"]}
          aria-disabled={disabled || undefined}
          tabIndex={disabled ? -1 : rest.tabIndex}
          onClick={(event) => {
            if (disabled) {
              event.preventDefault();
              return;
            }
            handleClick(event as ReactMouseEvent<HTMLButtonElement & HTMLAnchorElement>);
          }}
        >
          {inner}
        </Link>
      );
    }

    return (
      <button
        {...rest}
        {...sharedProps}
        ref={rootRef as React.Ref<HTMLButtonElement>}
        type={type}
        disabled={disabled}
        aria-label={isIcon ? label : rest["aria-label"]}
      >
        {inner}
      </button>
    );
  },
);
