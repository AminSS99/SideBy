import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Check, RotateCcw, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import "./fuse-button.css";

/**
 * React Bits FuseButton (TS port): a destructive action that lights a fuse.
 * While it burns, the whole pill is an Undo button (Escape works too).
 * With commitOn="fuseEnd" the action only runs once the fuse burns out.
 */
export type FusePhase = "idle" | "armed" | "settled";
export type FuseButtonProps = {
  label?: string;
  undoLabel?: string;
  doneLabel?: string;
  icon?: ReactNode;
  color?: string;
  background?: string;
  fuseColor?: string;
  size?: "sm" | "md" | "lg";
  radius?: number;
  undoWindow?: number;
  fuse?: "outline" | "bottom" | "top";
  fuseThickness?: number;
  crossfadeMs?: number;
  commitOn?: "press" | "fuseEnd";
  pauseOnHover?: boolean;
  settle?: "reset" | "stay";
  disabled?: boolean;
  onCommit?: (reason: "press" | "fuseEnd") => void;
  onUndo?: () => void;
  onFuseEnd?: () => void;
  onPhaseChange?: (phase: FusePhase) => void;
  type?: "button" | "submit" | "reset";
  className?: string;
};

const LINE: Keyframe[] = [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }];
const OUTLINE: Keyframe[] = [{ strokeDashoffset: 0 }, { strokeDashoffset: -1 }];
const SIZES = {
  sm: { height: 36, font: 13, icon: 14, px: 16 },
  md: { height: 44, font: 14, icon: 15, px: 20 },
  lg: { height: 52, font: 15, icon: 17, px: 24 },
};

// React 18 has no typed `inert`; an empty string attribute is what the DOM wants.
const inertWhen = (on: boolean) => (on ? ({ inert: "" } as Record<string, string>) : {});

export function FuseButton({
  label = "Archive",
  undoLabel = "Undo",
  doneLabel = "Archived",
  icon,
  color = "#f5f5f5",
  background = "#27272a",
  fuseColor = "#f5a524",
  size = "md",
  radius = 22,
  undoWindow = 4000,
  fuse = "outline",
  fuseThickness = 1.5,
  crossfadeMs = 200,
  commitOn = "press",
  pauseOnHover = true,
  settle = "reset",
  disabled = false,
  onCommit,
  onUndo,
  onFuseEnd,
  onPhaseChange,
  className,
  type = "button",
}: FuseButtonProps) {
  const [phase, setPhase] = useState<FusePhase>("idle");
  const [instant, setInstant] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const idleRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const lineRef = useRef<HTMLElement>(null);
  const rimRef = useRef<SVGRectElement>(null);
  const anim = useRef<Animation | null>(null);
  const pause = useRef({ hover: false, hidden: false, canHoverPause: false });
  const lastInput = useRef<"pointer" | "keyboard">("pointer");
  const windowRef = useRef(undoWindow);
  const latest = useRef({ onCommit, onUndo, onFuseEnd, onPhaseChange, commitOn, settle });
  latest.current = { onCommit, onUndo, onFuseEnd, onPhaseChange, commitOn, settle };
  const statusId = useId();
  const preset = SIZES[size] || SIZES.md;

  const go = (next: FusePhase) => {
    setInstant(lastInput.current === "keyboard");
    setPhase(next);
    latest.current.onPhaseChange?.(next);
  };

  const syncPlayState = () => {
    const a = anim.current;
    if (!a) return;
    const { hover, hidden } = pause.current;
    if (hover || hidden) {
      if (a.playState === "running") a.pause();
    } else if (a.playState === "paused") {
      a.play();
    }
  };

  const light = (from = 0) => {
    const el = fuse === "outline" ? rimRef.current : lineRef.current;
    if (!el) return;
    anim.current?.cancel();
    const a = el.animate(fuse === "outline" ? OUTLINE : LINE, {
      duration: windowRef.current,
      easing: "linear",
      fill: "forwards",
    });
    if (from) a.currentTime = from;
    a.onfinish = () => {
      const l = latest.current;
      l.onFuseEnd?.();
      if (l.commitOn === "fuseEnd") l.onCommit?.("fuseEnd");
      lastInput.current = "pointer";
      go(l.settle === "stay" ? "settled" : "idle");
    };
    anim.current = a;
    syncPlayState();
  };

  const arm = () => {
    if (disabled || phase !== "idle") return;
    windowRef.current = undoWindow;
    light();
    pause.current.canHoverPause = false;
    pause.current.hover = false;
    if (commitOn === "press") onCommit?.("press");
    go("armed");
  };

  const undo = () => {
    if (phase !== "armed") return;
    const a = anim.current;
    if (a) {
      a.onfinish = null;
      a.pause();
    }
    onUndo?.();
    go("idle");
  };

  useEffect(() => {
    const inside = rootRef.current?.contains(document.activeElement);
    if (phase === "armed") undoRef.current?.focus({ preventScroll: true });
    else if (inside) (phase === "idle" ? idleRef.current : rootRef.current)?.focus({ preventScroll: true });
  }, [phase]);

  useEffect(() => {
    const onVisibility = () => {
      pause.current.hidden = document.hidden;
      syncPlayState();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      // Unmounting mid-burn cancels silently: no commit, no fuse end.
      if (anim.current) anim.current.onfinish = null;
      anim.current?.cancel();
    };
     
  }, []);

  useEffect(() => {
    const a = anim.current;
    if (!a || phase !== "armed") return;
    light(Number(a.currentTime) || 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fuse]);

  useEffect(() => {
    if (pauseOnHover) return;
    pause.current.hover = false;
    syncPlayState();
     
  }, [pauseOnHover]);

  const handlePointerDown = (e: PointerEvent) => {
    lastInput.current = "pointer";
    const pressable = phase === "armed" || (phase === "idle" && !disabled);
    if (e.button === 0 && pressable && rootRef.current) rootRef.current.dataset.pressed = "";
  };
  const release = () => {
    if (rootRef.current) delete rootRef.current.dataset.pressed;
  };
  const handlePointerEnter = (e: PointerEvent) => {
    if (pauseOnHover && e.pointerType === "mouse" && pause.current.canHoverPause) {
      pause.current.hover = true;
      syncPlayState();
    }
  };
  const handlePointerLeave = (e: PointerEvent) => {
    release();
    if (e.pointerType !== "mouse") return;
    pause.current.canHoverPause = true;
    pause.current.hover = false;
    syncPlayState();
  };
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") lastInput.current = "keyboard";
    if (e.key === "Escape" && phase === "armed") {
      e.preventDefault();
      lastInput.current = "keyboard";
      undo();
    }
  };

  const iconBox = { width: preset.icon, height: preset.icon };
  const actionIcon = icon ?? <Trash2 style={iconBox} />;
  const line = <i ref={lineRef} className="fuse-button__fuse" aria-hidden="true" />;

  return (
    <span
      ref={rootRef}
      tabIndex={-1}
      className={cn("fuse-button", className)}
      data-phase={phase}
      data-fuse={fuse}
      data-instant={instant ? "" : undefined}
      aria-disabled={phase === "settled" || undefined}
      style={{
        "--fb-ink": color,
        "--fb-bg": background,
        "--fb-fuse": fuseColor,
        "--fb-fuse-h": `${fuseThickness}px`,
        "--fb-radius": `${radius}px`,
        "--fb-fade": `${crossfadeMs}ms`,
        "--fb-h": `${preset.height}px`,
        "--fb-fs": `${preset.font}px`,
        "--fb-icon": `${preset.icon}px`,
        "--fb-px": `${preset.px}px`,
      } as CSSProperties}
      onPointerDown={handlePointerDown}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onKeyDown={handleKeyDown}
    >
      <button
        ref={idleRef}
        type={type}
        className="fuse-button__face fuse-button__idle"
        disabled={disabled}
        {...inertWhen(phase !== "idle")}
        onClick={arm}
      >
        <span className="fuse-button__icon" aria-hidden="true">
          {actionIcon}
        </span>
        {label}
      </button>
      <button
        ref={undoRef}
        type="button"
        className="fuse-button__face fuse-button__undo"
        aria-describedby={statusId}
        aria-keyshortcuts="Escape"
        {...inertWhen(phase !== "armed")}
        onClick={undo}
      >
        <span className="fuse-button__icon fuse-button__icon--undo" aria-hidden="true">
          <RotateCcw style={iconBox} />
        </span>
        {undoLabel}
        {fuse !== "outline" ? line : null}
      </button>
      <span className="fuse-button__face fuse-button__settled" {...inertWhen(phase !== "settled")}>
        <span className="fuse-button__icon" aria-hidden="true">
          <Check style={iconBox} />
        </span>
        {doneLabel}
      </span>
      {fuse === "outline" ? (
        <svg className="fuse-button__rim" aria-hidden="true">
          <rect ref={rimRef} pathLength="1" />
        </svg>
      ) : null}
      <span className="fuse-button__status" id={statusId} role="status" aria-live="polite">
        {phase === "idle" ? "" : doneLabel}
      </span>
    </span>
  );
}

export default FuseButton;
