import type { ReactNode } from "react";

/** Header used by the research-workspace pages, matching the app's page typography. */
export function StudioPageHeader({ kicker, title, subtitle, actions }: { kicker: string; title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-widest text-yellow-300">{kicker}</p>
        <h1 className="mt-3 font-serif text-3xl tracking-tight text-[#fdfbf7] sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#fdfbf7]/60">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
