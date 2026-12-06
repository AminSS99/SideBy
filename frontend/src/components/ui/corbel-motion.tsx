/* eslint-disable react-refresh/only-export-components */
import React, { useSyncExternalStore } from "react";
import { motion, useReducedMotion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";

export const CORBEL_EASE = {
  expo: [0.16, 1, 0.3, 1] as const,
  inOut: [0.65, 0, 0.35, 1] as const,
  calm: [0.22, 1, 0.36, 1] as const,
  count: [0.33, 1, 0.68, 1] as const,
};

export const CORBEL_DUR = {
  landDesktop: 0.68,
  landMobile: 0.42,
  riseWord: 0.72,
  kpiTile: 0.56,
  row: 0.46,
  hoverLift: 0.38,
} as const;

function subscribeMediaQuery(query: string) {
  return (onStoreChange: () => void) => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return () => {};
    }
    const mql = window.matchMedia(query);
    mql.addEventListener("change", onStoreChange);
    return () => mql.removeEventListener("change", onStoreChange);
  };
}

function getMediaSnapshot(query: string) {
  return () => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia(query).matches;
  };
}

const subscribeReducedMotion = subscribeMediaQuery("(prefers-reduced-motion: reduce)");
const getReducedMotionSnapshot = getMediaSnapshot("(prefers-reduced-motion: reduce)");
const subscribeMobile = subscribeMediaQuery("(max-width: 639px)");
const getMobileSnapshot = getMediaSnapshot("(max-width: 639px)");
const subscribeFinePointer = subscribeMediaQuery("(hover: hover) and (pointer: fine)");
const getFinePointerSnapshot = getMediaSnapshot("(hover: hover) and (pointer: fine)");

export function useCorbelReducedMotion(): boolean {
  const framerReduced = useReducedMotion();
  const mediaReduced = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );
  return Boolean(framerReduced || mediaReduced);
}

export function getLandDelay(index: number, isMobile: boolean): number {
  const safeIndex = Math.max(0, index);
  return isMobile
    ? Math.min(safeIndex, 4) * 0.04
    : 0.04 + Math.min(safeIndex, 6) * 0.06;
}

export function getRiseWordDelay(wordIndex: number): number {
  return Math.min(Math.max(0, wordIndex), 7) * 0.045;
}

export function getCorbelRowDelay(index: number): number {
  return 0.08 + Math.min(Math.max(0, index), 8) * 0.035;
}

export interface LandProps {
  i?: number;
  variant?: "section" | "kpi";
  className?: string;
  children: React.ReactNode;
}

export function Land({
  i = 0,
  variant = "section",
  className,
  children,
}: LandProps) {
  const reducedMotion = useCorbelReducedMotion();
  const isMobile = useSyncExternalStore(subscribeMobile, getMobileSnapshot, () => false);
  const finePointer = useSyncExternalStore(
    subscribeFinePointer,
    getFinePointerSnapshot,
    () => false,
  );

  const delay = reducedMotion ? 0 : getLandDelay(i, isMobile);
  const duration = reducedMotion
    ? 0
    : isMobile
      ? CORBEL_DUR.landMobile
      : variant === "kpi"
        ? CORBEL_DUR.kpiTile
        : CORBEL_DUR.landDesktop;
  const ease = variant === "kpi" ? CORBEL_EASE.calm : CORBEL_EASE.expo;

  return (
    <motion.div
      data-corbel-land={String(i)}
      data-corbel-variant={variant}
      className={cn("min-w-0", className)}
      initial={
        reducedMotion
          ? false
          : {
              opacity: 0,
              y: isMobile ? 12 : 20,
              scale: isMobile ? 1 : 0.985,
            }
      }
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration, delay, ease }}
      whileHover={
        variant === "kpi" && finePointer && !reducedMotion
          ? {
              y: -3,
              transition: {
                duration: CORBEL_DUR.hoverLift,
                ease: CORBEL_EASE.calm,
              },
            }
          : undefined
      }
    >
      {children}
    </motion.div>
  );
}

export interface RiseTitleProps {
  as?: "h1" | "h2" | "h3";
  text: string;
  accent?: string;
  accentClassName?: string;
  className?: string;
  id?: string;
}

export function RiseTitle({
  as = "h1",
  text,
  accent,
  accentClassName = "text-orange-400",
  className,
  id,
}: RiseTitleProps) {
  const reducedMotion = useCorbelReducedMotion();
  const Tag = as;
  const fullLabel = `${text}${accent ?? ""}`.replace(/\s+/g, " ").trim();

  if (reducedMotion) {
    return (
      <Tag id={id} className={className} data-corbel-rise="plain">
        {text}
        {accent ? <span className={accentClassName}>{accent}</span> : null}
      </Tag>
    );
  }

  const baseWords = text.trim().split(/\s+/).filter(Boolean);
  const accentWords = accent ? accent.trim().split(/\s+/).filter(Boolean) : [];
  const tokens: Array<{ word: string; isAccent: boolean }> = [
    ...baseWords.map((word) => ({ word, isAccent: false })),
    ...accentWords.map((word) => ({ word, isAccent: true })),
  ];

  return (
    <Tag
      id={id}
      className={className}
      aria-label={fullLabel}
      data-corbel-rise="animated"
    >
      {tokens.map((token, wi) => (
        <React.Fragment key={`${wi}-${token.word}`}>
          <span
            className="inline-block overflow-hidden pb-[0.14em] -mb-[0.14em] align-top"
            aria-hidden="true"
          >
            <motion.span
              className={cn("inline-block", token.isAccent && accentClassName)}
              initial={{ y: "108%" }}
              animate={{ y: "0%" }}
              transition={{
                duration: CORBEL_DUR.riseWord,
                delay: getRiseWordDelay(wi),
                ease: CORBEL_EASE.expo,
              }}
            >
              {token.word}
            </motion.span>
          </span>
          {wi < tokens.length - 1 ? " " : null}
        </React.Fragment>
      ))}
    </Tag>
  );
}

export interface CorbelRowProps extends HTMLMotionProps<"div"> {
  i?: number;
  className?: string;
  children: React.ReactNode;
}

export function CorbelRow({
  i = 0,
  className,
  children,
  ...rest
}: CorbelRowProps) {
  const reducedMotion = useCorbelReducedMotion();
  return (
    <motion.div
      data-corbel-row={String(i)}
      className={cn("corbel-row min-w-0", className)}
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reducedMotion ? 0 : CORBEL_DUR.row,
        delay: reducedMotion ? 0 : getCorbelRowDelay(i),
        ease: CORBEL_EASE.calm,
      }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}
