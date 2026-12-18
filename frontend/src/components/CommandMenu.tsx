import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CreditCard,
  Settings,
  GitCompareArrows,
  Microscope,
  Database,
  Clock3,
  FolderKanban,
  Layers3,
  Users,
  Terminal,
  Activity,
} from "@/components/icons";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useT } from "@/i18n";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { researchTitle, useResearchFeed } from "@/lib/research-feed";
import { EntityMark } from "@/components/composer/EntityMark";

interface SearchResult {
  id: string;
  query: string;
  sourceCount: number;
  owned: boolean;
}

const SEARCH_DEBOUNCE_MS = 300;
const NAVIGATION_LABELS = [
  "app.nav.compare", "app.nav.history", "app.nav.sources", "app.nav.team", "app.nav.settings",
  "app.nav.research", "cmd.studio", "app.nav.analytics", "app.nav.billing",
  "app.nav.workspaces", "app.nav.projects",
] as const;

export function CommandMenu({ open, setOpen }: { open: boolean, setOpen: React.Dispatch<React.SetStateAction<boolean>> }) {
  const t = useT();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const trimmed = search.trim();
  const feed = useResearchFeed();
  // Jump back to work without typing: what is still running, then the latest.
  const recent = [...(feed ?? [])].sort((a, b) => Number(b.status === "running") - Number(a.status === "running")).slice(0, 4);
  const isNavigationQuery = NAVIGATION_LABELS.some(label => t(label).toLowerCase() === trimmed.toLowerCase());

  // Library search: the palette used to only list pages, so typing a
  // comparison name found nothing. Debounced to keep embedding costs down.
  useEffect(() => {
    if (!open || isNavigationQuery || trimmed.length < 2) {
      setResults([]);
      setIsSearching(false);
      return;
    }
    const controller = new AbortController();
    setIsSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await apiFetch(
          buildApiUrl(`/api/search?q=${encodeURIComponent(trimmed)}&limit=6`),
          { signal: controller.signal },
        );
        const data = (await response.json().catch(() => ({}))) as { results?: SearchResult[] };
        if (!controller.signal.aborted) setResults(response.ok ? data.results ?? [] : []);
      } catch {
        if (!controller.signal.aborted) setResults([]);
      } finally {
        if (!controller.signal.aborted) setIsSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, isNavigationQuery, trimmed]);

  useEffect(() => {
    if (!open) setSearch("");
  }, [open]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [setOpen]);

  const runCommand = (command: () => void) => {
    setOpen(false);
    command();
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <div className="flex min-h-0 flex-col overflow-hidden">
        <CommandInput
          value={search}
          onValueChange={setSearch}
          placeholder={t("cmd.placeholder")}
          className="h-14 pr-10 text-[#fdfbf7] text-base bg-transparent"
        />
        <CommandList className="max-h-[min(400px,calc(100dvh-9rem))] min-h-0 overflow-y-auto overscroll-contain p-2">
          <CommandEmpty className="py-10 text-center text-sm text-[#fdfbf7]/40 font-serif italic">
            {isSearching ? t("cmd.searching") : t("cmd.empty")}
          </CommandEmpty>

          {trimmed.length >= 2 && !isNavigationQuery && (
            <CommandGroup heading={t("cmd.results")} className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/30 px-2 py-3">
              {/* Values include the typed text so cmdk's local filter never hides server results. */}
              <CommandItem
                value={`compare ${trimmed}`}
                onSelect={() => runCommand(() => navigate(`/app/comparisons?q=${encodeURIComponent(trimmed)}`))}
                className="text-[#fdfbf7]/85 aria-selected:bg-orange-500/10 aria-selected:text-orange-300 cursor-pointer rounded-sm mb-1"
              >
                <GitCompareArrows className="mr-3 h-4 w-4 text-orange-400" />
                <span className="truncate normal-case tracking-normal">{t("cmd.compareThis", { query: trimmed })}</span>
              </CommandItem>
              {results.map((result) => (
                <CommandItem
                  key={result.id}
                  value={`${result.query} ${trimmed} ${result.id}`}
                  onSelect={() => runCommand(() => navigate(`/app/comparisons/${result.id}`))}
                  className="text-[#fdfbf7]/80 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1"
                >
                  <Clock3 className="mr-3 h-4 w-4 shrink-0 text-white/50" />
                  <span className="min-w-0 flex-1 truncate normal-case tracking-normal">{result.query}</span>
                  <span className="ml-3 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-white/40">
                    {result.owned ? t("cmd.sources", { count: result.sourceCount }) : t("cmd.public")}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {!trimmed && recent.length > 0 && (
            <CommandGroup heading={t("exp.nav.recent")} className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/30 px-2 py-3">
              {recent.map((item) => (
                <CommandItem
                  key={item.id}
                  value={`${researchTitle(item)} ${item.id}`}
                  onSelect={() => runCommand(() => navigate(`/app/comparisons/${item.id}`))}
                  className="text-[#fdfbf7]/80 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1"
                >
                  <EntityMark name={item.entityA || item.query} other={item.entityB ?? undefined} className="mr-3 h-5 w-5 text-[10px]" />
                  <span className="min-w-0 flex-1 truncate normal-case tracking-normal">{researchTitle(item)}</span>
                  {item.status === "running" && (
                    <span className="ml-3 shrink-0 text-[10px] font-semibold tabular-nums text-orange-300">{Math.round(item.progress ?? 0)}%</span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          <CommandGroup heading={t("cmd.suggestions")} className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/30 px-2 py-3">
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/comparisons"))}
              className="text-[#fdfbf7]/80 aria-selected:bg-orange-500/10 aria-selected:text-orange-400 cursor-pointer rounded-sm mb-1 transition-colors group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-orange-500 opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <GitCompareArrows className="mr-3 h-4 w-4" />
              <span>{t("cmd.new")}</span>
            </CommandItem>
          </CommandGroup>

          <CommandSeparator className="bg-[#2a2a2a] mx-2" />

          <CommandGroup heading={t("cmd.navigation")} className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/30 px-2 py-3">
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/comparisons"))}
              className="text-[#fdfbf7]/80 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <GitCompareArrows className="mr-3 h-4 w-4 text-orange-400 group-aria-selected:text-orange-400 transition-colors" />
              <span>{t("app.nav.compare")}</span>
            </CommandItem>
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app"))}
              className="text-[#fdfbf7]/80 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <Clock3 className="mr-3 h-4 w-4 text-white/50 group-aria-selected:text-white transition-colors" />
              <span>{t("app.nav.history")}</span>
            </CommandItem>
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/uploads"))}
              className="text-[#fdfbf7]/80 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <Database className="mr-3 h-4 w-4 text-white/50 group-aria-selected:text-white transition-colors" />
              <span>{t("app.nav.sources")}</span>
            </CommandItem>
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/team"))}
              className="text-[#fdfbf7]/80 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <Users className="mr-3 h-4 w-4 text-white/50 group-aria-selected:text-white transition-colors" />
              <span>{t("app.nav.team")}</span>
            </CommandItem>
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/settings"))}
              className="text-[#fdfbf7]/80 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <Settings className="mr-3 h-4 w-4 text-white/50 group-aria-selected:text-white transition-colors" />
              <span>{t("app.nav.settings")}</span>
            </CommandItem>
          </CommandGroup>

          <CommandSeparator className="bg-[#2a2a2a] mx-2" />

          <CommandGroup heading={t("app.nav.advanced")} className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/30 px-2 py-3">
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/research"))}
              className="text-[#fdfbf7]/60 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <Microscope className="mr-3 h-4 w-4 text-white/30 group-aria-selected:text-white transition-colors" />
              <span>{t("app.nav.research")}</span>
            </CommandItem>
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/prompts"))}
              className="text-[#fdfbf7]/60 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <Terminal className="mr-3 h-4 w-4 text-white/30 group-aria-selected:text-white transition-colors" />
              <span>{t("cmd.studio")}</span>
            </CommandItem>
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/analytics"))}
              className="text-[#fdfbf7]/60 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <Activity className="mr-3 h-4 w-4 text-white/30 group-aria-selected:text-white transition-colors" />
              <span>{t("app.nav.analytics")}</span>
            </CommandItem>
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/billing"))}
              className="text-[#fdfbf7]/60 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <CreditCard className="mr-3 h-4 w-4 text-white/30 group-aria-selected:text-white transition-colors" />
              <span>{t("app.nav.billing")}</span>
            </CommandItem>
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/workspaces"))}
              className="text-[#fdfbf7]/60 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <Layers3 className="mr-3 h-4 w-4 text-white/30 group-aria-selected:text-white transition-colors" />
              <span>{t("app.nav.workspaces")}</span>
            </CommandItem>
            <CommandItem
              onSelect={() => runCommand(() => navigate("/app/projects"))}
              className="text-[#fdfbf7]/60 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <FolderKanban className="mr-3 h-4 w-4 text-white/30 group-aria-selected:text-white transition-colors" />
              <span>{t("app.nav.projects")}</span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </div>
    </CommandDialog>
  );
}
