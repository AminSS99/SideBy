"use client";

import { Children, type ComponentPropsWithoutRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/** Keep rows readable throughout a brief, one-time reveal; never fade live research updates. */
export function AnimatedList({ children, className, delay = 30, ...props }:
  ComponentPropsWithoutRef<"div"> & { delay?: number }) {
  const reduced = useReducedMotion() !== false;
  return <div className={cn("flex flex-col gap-3", className)} {...props}>
    {Children.toArray(children).map((child, index) => (
      <motion.div key={typeof child === "object" && child !== null && "key" in child ? child.key ?? index : index}
        className="min-w-0" initial={false}
        whileInView={reduced ? { y: 0 } : { y: [4, 0] }}
        style={{ opacity: 1 }}
        viewport={{ once: true, amount: .1 }}
        transition={{ duration: reduced ? 0 : .22, delay: reduced ? 0 : Math.min(index * Math.max(0, delay) / 1000, .12), ease: [.22, 1, .36, 1] }}>
        {child}
      </motion.div>
    ))}
  </div>;
}
