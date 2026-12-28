import {
  useEffect,
  useRef,
  type ComponentType,
  type ForwardRefExoticComponent,
  type HTMLAttributes,
  type ReactElement,
  type RefAttributes,
} from "react";
import { cn } from "@/lib/utils";
import type { SideByIconProps } from "./BespokeIcons";

export interface AnimateIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

export interface AnimateIconRawProps
  extends Omit<
    HTMLAttributes<HTMLDivElement>,
    | "color"
    | "onDrag"
    | "onDragStart"
    | "onDragEnd"
    | "onAnimationStart"
    | "onAnimationEnd"
    | "onAnimationIteration"
  > {
  size?: number;
  duration?: number;
  isAnimated?: boolean;
  color?: string;
}

export type RawAnimateIcon = ForwardRefExoticComponent<
  AnimateIconRawProps & RefAttributes<AnimateIconHandle>
>;

export type SideByIcon = (props: SideByIconProps) => ReactElement;
export type LucideIcon = SideByIcon;

function parseTailwindSize(className?: string): number | undefined {
  if (!className) return undefined;
  // Support standard Tailwind scale (h-3, h-3.5, h-4, h-5, h-6, h-7, h-8, etc.)
  const match = /\b(?:h|w|size)-(\d+(?:\.\d+)?)\b/.exec(className);
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0) return Math.round(val * 4);
  }
  const pxMatch = /\b(?:h|w|size)-\[(\d+)px\]/.exec(className);
  if (pxMatch) {
    const val = Number(pxMatch[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return undefined;
}

function prefersReducedMotionNow(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function toNumericSize(size?: number | string, className?: string): number {
  if (typeof size === "number" && Number.isFinite(size) && size > 0) return size;
  if (typeof size === "string") {
    const parsed = Number.parseFloat(size);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return parseTailwindSize(className) ?? 18;
}

/**
 * Wraps an `@animateicons/react/lucide` component so it seamlessly accepts
 * SideBy's existing `SideByIconProps` (`size`, `strokeWidth`, `weight`,
 * `className`, `aria-*`), preserves Tailwind sizing (`h-4 w-4`, etc.), and
 * automatically triggers its hand-crafted motion when hovering or focusing
 * either the icon itself or its parent interactive control (`button`, `a`, tab).
 */
export function wrapAnimateIcon(
  Icon: RawAnimateIcon,
  motionClass?: string,
  opts?: { duration?: number; defaultSize?: number },
): SideByIcon {
  const Component = Icon as ComponentType<
    AnimateIconRawProps & RefAttributes<AnimateIconHandle>
  >;

  return function SideByAnimatedIcon({
    size,
    strokeWidth: _strokeWidth,
    weight: _weight,
    className,
    color,
    style,
    onMouseEnter,
    onMouseLeave,
    ...rest
  }: SideByIconProps): ReactElement {
    const iconRef = useRef<AnimateIconHandle | null>(null);
    const hostRef = useRef<HTMLSpanElement | null>(null);
    const reduced = prefersReducedMotionNow();
    const numericSize = toNumericSize(size, className) || opts?.defaultSize || 18;

    useEffect(() => {
      if (reduced) return;
      const host = hostRef.current;
      if (!host) return;
      const trigger = host.closest(
        'button, a, [role="button"], [role="menuitem"], [role="tab"]',
      );
      if (!trigger) return;

      const handleEnter = () => iconRef.current?.startAnimation();
      const handleLeave = () => iconRef.current?.stopAnimation();

      trigger.addEventListener("pointerenter", handleEnter);
      trigger.addEventListener("pointerleave", handleLeave);
      trigger.addEventListener("focusin", handleEnter);
      trigger.addEventListener("focusout", handleLeave);

      return () => {
        trigger.removeEventListener("pointerenter", handleEnter);
        trigger.removeEventListener("pointerleave", handleLeave);
        trigger.removeEventListener("focusin", handleEnter);
        trigger.removeEventListener("focusout", handleLeave);
      };
    }, [reduced]);

    const ariaHidden = rest["aria-hidden"] ?? true;

    // Extract standard SVG-safe props without forwarding unsupported handlers
    const {
      "aria-label": ariaLabel,
      id,
      role,
    } = rest;

    return (
      <span
        ref={hostRef}
        id={id}
        role={role}
        aria-label={ariaLabel}
        aria-hidden={ariaLabel ? undefined : ariaHidden}
        onMouseEnter={(event) => {
          onMouseEnter?.(event as unknown as React.MouseEvent<SVGSVGElement>);
          if (!reduced) iconRef.current?.startAnimation();
        }}
        onMouseLeave={(event) => {
          onMouseLeave?.(event as unknown as React.MouseEvent<SVGSVGElement>);
          if (!reduced) iconRef.current?.stopAnimation();
        }}
        style={color ? { color, ...style } : style}
        className={cn(
          "sb-animate-icon inline-flex shrink-0 items-center justify-center leading-none",
          motionClass,
          className,
          // A plain `inline` would replace inline-flex above; an inline span
          // ignores width and height, so the SVG grows to fill its container.
          /(^|\s)inline(\s|$)/.test(className ?? "") && "inline-flex align-middle",
        )}
      >
        <Component
          ref={iconRef}
          size={numericSize}
          duration={opts?.duration ?? 0.9}
          isAnimated={!reduced}
          color="currentColor"
          className="h-full w-full items-center justify-center"
        />
      </span>
    );
  };
}
