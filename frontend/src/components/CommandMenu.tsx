import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CreditCard,
  Settings,
  GitCompareArrows,
  MessageSquare,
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

interface SearchResult {
  id: string;
  query: string;
  sourceCount: number;
  owned: boolean;
}

const SEARCH_DEBOUNCE_MS = 300;

export function CommandMenu({ open, setOpen }: { open: boolean, setOpen: React.Dispatch<React.SetStateAction<boolean>> }) {
  const t = useT();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const trimmed = search.trim();

  // Library search: the palette used to only list pages, so typing a
  // comparison name found nothing. Debounced to keep embedding costs down.
  useEffect(() => {
    if (!open || trimmed.length < 2) {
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
  }, [open, trimmed]);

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
      <div className="bg-[#0c0b0a]/90 backdrop-blur-2xl border border-[#333] rounded-xl overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.5)]">
        <CommandInput
          value={search}
          onValueChange={setSearch}
          placeholder={t("cmd.placeholder")}
          className="h-14 border-b border-[#2a2a2a] text-[#fdfbf7] font-serif text-lg bg-transparent px-4"
        />
        <CommandList className="max-h-[400px] overflow-y-auto no-scrollbar p-2">
          <CommandEmpty className="py-10 text-center text-sm text-[#fdfbf7]/40 font-serif italic">
            {isSearching ? t("cmd.searching") : t("cmd.empty")}
          </CommandEmpty>

          {trimmed.length >= 2 && (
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
              onSelect={() => runCommand(() => navigate("/app/chat"))}
              className="text-[#fdfbf7]/60 aria-selected:bg-white/5 aria-selected:text-white cursor-pointer rounded-sm mb-1 group relative overflow-hidden"
            >
              <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-white opacity-0 group-aria-selected:opacity-100 transition-opacity" />
              <MessageSquare className="mr-3 h-4 w-4 text-white/30 group-aria-selected:text-white transition-colors" />
              <span>{t("app.nav.chat")}</span>
            </CommandItem>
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
