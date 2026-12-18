/** Ongoing, pinned and recent research inside the sidebar and the phone drawer. */
import { useState } from "react";
import { NavLink } from "react-router-dom";
import { toast } from "sonner";
import { Search, Star } from "@/components/icons";
import { useExpandableSidebar } from "@/components/ui/expandable-sidebar";
import { EntityMark } from "@/components/composer/EntityMark";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { refreshResearchFeed, researchTitle, useResearchFeed, type ResearchItem } from "@/lib/research-feed";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

const RECENT = 5;
const PINNED = 4;

/** The desktop rail: entries collapse to their marks until it opens. */
export function SidebarResearch() {
  const { expanded } = useExpandableSidebar();
  return <ResearchNav expanded={expanded} />;
}

/** Split so nothing is listed twice: running first, then pinned, then recent. */
export function groupResearch(items: readonly ResearchItem[], needle = "") {
  const query = needle.trim().toLowerCase();
  if (query) {
    const matches = items.filter((item) =>
      [item.query, item.entityA, item.entityB, item.folder, ...(item.tags ?? [])].filter(Boolean).join(" ").toLowerCase().includes(query),
    );
    return { running: [], pinned: [], recent: matches.slice(0, 8) };
  }
  const running = items.filter((item) => item.status === "running");
  const settled = items.filter((item) => item.status !== "running");
  return {
    running,
    pinned: settled.filter((item) => item.isFavorited).slice(0, PINNED),
    recent: settled.filter((item) => !item.isFavorited).slice(0, RECENT),
  };
}

const setPinned = async (item: ResearchItem, pinned: boolean) => {
  const response = await apiFetch(buildApiUrl(`/api/comparisons/${item.id}/manage`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "organize", isFavorited: pinned }),
  });
  if (!response.ok) throw new Error("pin failed");
  await refreshResearchFeed();
};

export function ResearchNav({ expanded }: { expanded: boolean }) {
  const t = useT();
  const items = useResearchFeed();
  const [filter, setFilter] = useState("");
  if (!items || items.length === 0) return null;
  const groups = groupResearch(items, expanded ? filter : "");

  const section = (label: string, list: ResearchItem[]) =>
    list.length === 0 ? null : (
      <div className="shrink-0">
        <p className={cn("flex h-7 items-end whitespace-nowrap px-3.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-white/60 transition-opacity", !expanded && "opacity-0")}>
          {label}
        </p>
        <ul>
          {list.map((item) => (
            <Entry key={item.id} item={item} expanded={expanded} />
          ))}
        </ul>
      </div>
    );

  return (
    <div className="mt-2 shrink-0 border-t border-white/10 pt-1">
      {expanded && items.length > RECENT && (
        <label className="relative mt-2 block">
          <span className="sr-only">{t("exp.nav.filter")}</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/60" />
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder={t("exp.nav.filter")}
            className="h-10 w-full rounded-lg border border-white/10 bg-black/30 pl-9 pr-2 text-base text-white outline-none placeholder:text-white/60 focus:border-orange-400/50 sm:text-xs"
          />
        </label>
      )}
      {section(t("exp.nav.ongoing"), groups.running)}
      {section(t("exp.nav.pinned"), groups.pinned)}
      {section(filter && expanded ? t("exp.nav.matches") : t("exp.nav.recent"), groups.recent)}
      {filter && expanded && groups.recent.length === 0 && <p className="px-3.5 py-2 text-xs text-white/60">{t("exp.nav.noMatch")}</p>}
    </div>
  );
}

function Entry({ item, expanded }: { item: ResearchItem; expanded: boolean }) {
  const t = useT();
  const title = researchTitle(item);
  const running = item.status === "running";
  const percent = Math.round(item.progress ?? 0);
  const note = running ? `${percent}%` : item.stopped ? t("exp.nav.stopped") : item.status === "failed" ? t("exp.nav.failed") : null;

  return (
    <li className="group relative">
      <NavLink
        to={`/app/comparisons/${item.id}`}
        title={expanded ? undefined : title}
        aria-label={note ? `${title} (${note})` : title}
        className={({ isActive }) =>
          cn(
            "flex min-h-11 items-center gap-3 rounded-xl px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400",
            isActive ? "bg-white/[0.07] text-white" : "text-white/65 hover:bg-white/[0.04] hover:text-white",
            expanded && !running && "pr-10",
          )
        }
      >
        <span className="relative grid h-7 w-7 shrink-0 place-items-center">
          <EntityMark name={item.entityA || item.query} other={item.entityB ?? undefined} className="h-6 w-6 text-[11px]" />
          {running && (
            <svg aria-hidden="true" viewBox="0 0 32 32" className="absolute -inset-0.5 h-8 w-8 -rotate-90">
              <circle cx="16" cy="16" r="14.5" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="2" />
              <circle cx="16" cy="16" r="14.5" fill="none" stroke="#fb923c" strokeWidth="2" strokeLinecap="round" pathLength="100" strokeDasharray={`${Math.max(4, percent)} 100`} className="transition-[stroke-dasharray] duration-700 motion-reduce:transition-none" />
            </svg>
          )}
          {!running && item.status === "failed" && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-400" />}
        </span>
        <span className={cn("min-w-0 flex-1 truncate transition-opacity", !expanded && "opacity-0")}>{title}</span>
        {note && expanded && <span className="shrink-0 text-[10px] tabular-nums text-white/60">{note}</span>}
      </NavLink>
      {expanded && !running && (
        <button
          type="button"
          onClick={() => void setPinned(item, !item.isFavorited).catch(() => toast.error(t("exp.nav.pinFail")))}
          aria-pressed={Boolean(item.isFavorited)}
          aria-label={t(item.isFavorited ? "exp.nav.unpin" : "exp.nav.pin", { title })}
          className={cn(
            "absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400",
            item.isFavorited ? "text-amber-300" : "text-white/60 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-visible:opacity-100 [@media(hover:hover)]:group-hover:opacity-100",
          )}
        >
          <Star weight={item.isFavorited ? "fill" : "regular"} className="h-3.5 w-3.5" />
        </button>
      )}
    </li>
  );
}
