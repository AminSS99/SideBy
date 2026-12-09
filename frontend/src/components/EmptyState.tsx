import React from "react";
import { cn } from "@/lib/utils";
import { SideByIcon } from "@/components/icons";

interface EmptyStateProps {
  icon: SideByIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  glowColor?: "orange" | "emerald" | "blue" | "purple";
  className?: string;
}

const colorMap = {
  orange: "bg-orange-500",
  emerald: "bg-emerald-500",
  blue: "bg-blue-500",
  purple: "bg-purple-500",
};

const borderMap = {
  orange: "border-orange-500/20 text-orange-400",
  emerald: "border-emerald-500/20 text-emerald-400",
  blue: "border-blue-500/20 text-blue-400",
  purple: "border-purple-500/20 text-purple-400",
};

export const EmptyState = ({ 
  icon: Icon, 
  title, 
  description, 
  action, 
  glowColor = "orange", 
  className 
}: EmptyStateProps) => {
  return (
    <div className={cn("relative flex flex-col items-center justify-center rounded-sm border border-dashed border-[#333] bg-[#0c0b0a] p-12 py-20 text-center overflow-hidden", className)}>
      {/* Ambient background glow */}
      <div className={cn("absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 blur-[100px] opacity-[0.15] pointer-events-none rounded-full", colorMap[glowColor])} />
      
      <div
        className={cn("mb-6 flex h-16 w-16 items-center justify-center rounded-sm border bg-[#111] relative z-10 shadow-lg", borderMap[glowColor])}
      >
        <Icon className="h-8 w-8" />
      </div>
      
      <h3 className="font-serif text-2xl md:text-3xl text-[#fdfbf7] relative z-10 mb-4 tracking-tight">
        {title}
      </h3>
      
      <p className="text-sm text-[#fdfbf7]/70 max-w-md mx-auto leading-relaxed relative z-10 mb-8">
        {description}
      </p>
      
      {action && (
        <div className="relative z-10">
          {action}
        </div>
      )}
    </div>
  );
};