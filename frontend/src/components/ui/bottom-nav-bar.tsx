"use client";

import { useState, type ComponentType } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Home, LineChart, CreditCard, MessageCircle, Trophy, User } from "@/components/icons";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

const MotionLink = motion.create(Link);

export type BottomNavItem = {
  label: string;
  icon: ComponentType<{ className?: string }>;
  to?: string;
  onClick?: () => void;
  ariaLabel?: string;
};

const navItems: BottomNavItem[] = [
  { label: "Home", icon: Home },
  { label: "Portfolio", icon: LineChart },
  { label: "Transactions", icon: CreditCard },
  { label: "Messages", icon: MessageCircle },
  { label: "Rewards", icon: Trophy },
  { label: "Profile", icon: User },
];

type BottomNavBarProps = {
  className?: string;
  defaultIndex?: number;
  activeIndex?: number;
  stickyBottom?: boolean;
  items?: BottomNavItem[];
  ariaLabel?: string;
};

export function BottomNavBar({ className, defaultIndex = 0, activeIndex: controlledIndex, stickyBottom = false, items = navItems, ariaLabel = "Bottom navigation" }: BottomNavBarProps) {
  const [selectedIndex, setSelectedIndex] = useState(defaultIndex);
  const reducedMotion = useReducedMotion();
  const activeIndex = controlledIndex ?? selectedIndex;

  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        "sideby-bottom-nav flex h-[60px] w-[calc(100%-1.5rem)] max-w-[430px] items-center gap-0.5 rounded-full border border-white/15 bg-[#100e0c]/95 p-1.5 text-white shadow-xl",
        stickyBottom && "fixed inset-x-0 bottom-[max(.75rem,env(safe-area-inset-bottom))] z-50 mx-auto",
        className,
      )}
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        const active = activeIndex === index;
        const classes = cn(
          "relative flex min-h-11 min-w-11 flex-1 items-center justify-center overflow-hidden rounded-full px-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300",
          active ? "bg-yellow-300/10 text-yellow-300" : "text-white/60 hover:bg-white/5 hover:text-white",
        );
        const content = <>
          <Icon className="h-[22px] w-[22px] shrink-0" aria-hidden="true" />
          <motion.span
            initial={false}
            animate={{ width: active ? 72 : 0, opacity: active ? 1 : 0, marginLeft: active ? 6 : 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-xs font-medium"
            aria-hidden="true"
          >{item.label}</motion.span>
        </>;
        const select = () => { setSelectedIndex(index); item.onClick?.(); };
        return item.to ? (
          <MotionLink key={item.label} to={item.to} className={classes} animate={{ flexGrow: active ? 2.6 : 1 }} transition={{ duration: reducedMotion ? 0 : 0.2 }} onClick={select} aria-label={item.ariaLabel ?? item.label} aria-current={active ? "page" : undefined}>{content}</MotionLink>
        ) : (
          <motion.button key={item.label} type="button" className={classes} animate={{ flexGrow: active ? 2.6 : 1 }} transition={{ duration: reducedMotion ? 0 : 0.2 }} onClick={select} aria-label={item.ariaLabel ?? item.label} aria-pressed={active}>{content}</motion.button>
        );
      })}
    </nav>
  );
}

export default BottomNavBar;
