import { Sparkles } from "@/components/icons";
import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  Link2,
  Loader2,
  Plus,
  ShieldAlert,
  X,
} from "@/components/icons";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useComparisonValidation } from "@/hooks/useComparisonValidation";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { SvgBorderBeam } from "@/components/ui/svg-border-beam";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";
import { pwaUpdates } from "@/lib/pwa/register";
import { useDraftScope } from "@/hooks/useDraftScope";
import { KeyboardSpacer } from "@/components/KeyboardSpacer";
import { useI18n, formatDate, type MessageKey, type TFunction } from "@/i18n";
import { EntityCombobox } from "@/components/composer/EntityCombobox";
import { DepthSelector, ExampleIdeas, PriorityChips, RecentPairs, findPrevious, type PreviousComparison } from "@/components/composer/ComposerExtras";
import { suggestCorrection } from "@/lib/entities/catalog";
import { parseRequest } from "@/lib/entities/naturalQuery";
import { toResearchDepth, type ResearchDepth } from "@/lib/research";

interface ComparisonComposerProps {
  /** Resolve with `{ error }` to show the failure next to a retry button. */
  onStart: (query: string, options?: { depth: ResearchDepth }) => void | Promise<void | { error?: string }>;
  isCreating?: boolean;
  initialQuery?: string;
  className?: string;
  /** Earlier comparisons, for recents, names and "already researched". */
  recent?: PreviousComparison[];
  onOpenExisting?: (id: string) => void;
  /** Compares three or four options pairwise. */
  onStartMany?: (options: string[], context: string) => void | Promise<unknown>;
  /** Offer deep research (needs a signed-in account). */
  showDepth?: boolean;
}

const DEPTH_KEY = "sideby.research.depth";

function readDepth(): ResearchDepth {
  try {
    return toResearchDepth(window.localStorage.getItem(DEPTH_KEY));
  } catch {
    return "standard";
  }
}

// `context` is sent to the research engine, so it stays English; only the chip label is translated.
const COMPARISON_TEMPLATES: { label: MessageKey; context: string }[] = [
  { label: "composer.tpl.phones", context: "photography and daily use" },
  { label: "composer.tpl.cars", context: "daily commuting" },
  { label: "composer.tpl.ai", context: "an AI workflow" },
  { label: "composer.tpl.laptops", context: "software development" },
  { label: "composer.tpl.cities", context: "remote work" },
];

const POLICY_NOTE_TO_KEY: Record<string, MessageKey> = {
  "Food and drink": "validation.reason.food_drink",
  "Political subject": "validation.reason.political",
  "War or armed conflict": "validation.reason.war_conflict",
  "Personal attribute": "validation.reason.personal",
  "Religion comparison": "validation.reason.religion",
  "Protected-class comparison": "validation.reason.protected_class",
  "People comparison": "validation.reason.people",
  "Medical treatment": "validation.reason.medical",
  "Personalized finance": "validation.reason.personalized_finance",
  "Harmful technical request": "validation.reason.harmful_technical",
  "Betting or gambling": "validation.reason.gambling",
  "Duplicate entity": "validation.reason.same_entity",
};

const REASON_CODE_TO_KEY: Record<string, MessageKey> = {
  food_drink: "validation.reason.food_drink",
  political: "validation.reason.political",
  war_conflict: "validation.reason.war_conflict",
  personal: "validation.reason.personal",
  religion: "validation.reason.religion",
  protected_class: "validation.reason.protected_class",
  people: "validation.reason.people",
  medical: "validation.reason.medical",
  personalized_finance: "validation.reason.personalized_finance",
  harmful_technical: "validation.reason.harmful_technical",
  gambling: "validation.reason.gambling",
  same_entity: "validation.reason.same_entity",
  too_short: "validation.reason.too_short",
  too_many_options: "validation.reason.too_many_options",
  recommendation_request: "validation.reason.recommendation_request",
  ai_busy: "validation.reason.ai_busy",
  unverified_frame: "validation.reason.unverified_frame",
};

const CATEGORY_TO_KEY: Record<string, MessageKey> = {
  software: "validation.category.software",
  developer_tool: "validation.category.developer_tool",
  ai_tool: "validation.category.ai_tool",
  product: "validation.category.product",
  company_service: "validation.category.company_service",
  place: "validation.category.place",
  education: "validation.category.education",
  career: "validation.category.career",
  finance_info: "validation.category.finance_info",
  health_fitness: "validation.category.health_fitness",
  method_framework: "validation.category.method_framework",
  technical_standard: "validation.category.technical_standard",
  politics_policy: "validation.category.politics_policy",
  general_research: "validation.category.general_research",
  unsupported: "validation.category.unsupported",
  sensitive: "validation.category.sensitive",
};

function localizeCategoryLabel(t: TFunction, category: string | null | undefined, fallback?: string): string | undefined {
  if (category && category in CATEGORY_TO_KEY) {
    return t(CATEGORY_TO_KEY[category]);
  }
  if (fallback === "Sensitive or personal subject") {
    return t("validation.category.sensitive");
  }
  return fallback;
}

function localizeIntentMessage(
  t: TFunction,
  lang: string,
  intent: {
    message: string;
    policyNote?: string;
    category?: string | null;
    entityA?: string | null;
    entityB?: string | null;
    resolvedEntity?: string;
    reasonCode?: string;
  },
): string {
  const code = intent.reasonCode;
  if (code && code in REASON_CODE_TO_KEY) {
    return t(REASON_CODE_TO_KEY[code]);
  }
  if (code === "technical_mismatch_recovered" && intent.entityA && intent.entityB) {
    const catLabel = localizeCategoryLabel(t, intent.category) ?? "";
    return t("validation.reason.ready_with_context", {
      entityA: intent.entityA,
      entityB: intent.entityB,
      category: catLabel.toLowerCase(),
    });
  }
  if ((code === "unrelated" || code === "similar_only" || code === "unsafe") && lang !== "en") {
    // Prefer AI's localized explanation when non-ASCII; otherwise use our localized fallback.
    if (!/[^\u0020-\u007E\r\n\t]/.test(intent.message)) {
      return t(`validation.reason.${code}` as MessageKey);
    }
    return intent.message;
  }

  if (intent.policyNote && intent.policyNote in POLICY_NOTE_TO_KEY) {
    return t(POLICY_NOTE_TO_KEY[intent.policyNote]);
  }
  if (intent.resolvedEntity) {
    return t("validation.reason.same_entity");
  }

  const msg = intent.message;
  if (msg === "This is too short to compare confidently.") return t("validation.reason.too_short");
  if (msg === "Compare exactly two options at a time.") return t("validation.reason.too_many_options");
  if (msg === "This sounds like a recommendation request. Pick two concrete options first.") {
    return t("validation.reason.recommendation_request");
  }
  if (msg === "SideBy will try to extract comparable options from your query.") {
    return t("validation.reason.extract_options");
  }
  if (msg.startsWith("Ready to compare ") && msg.includes('Add "for ..."') && intent.entityA && intent.entityB) {
    return t("validation.reason.ready_general", { entityA: intent.entityA, entityB: intent.entityB });
  }
  if (msg.startsWith("Ready to compare ") && intent.entityA && intent.entityB) {
    const catLabel = localizeCategoryLabel(t, intent.category) ?? "";
    return t("validation.reason.ready_with_context", {
      entityA: intent.entityA,
      entityB: intent.entityB,
      category: catLabel.toLowerCase(),
    });
  }
  if (msg.startsWith("Ready as ") && intent.category) {
    const catLabel = localizeCategoryLabel(t, intent.category) ?? "";
    return t("validation.reason.ready_no_context", { category: catLabel.toLowerCase() });
  }
  return msg;
}

function localizeSuggestionLabel(t: TFunction, suggestion: string, reasonCode?: string): string {
  if (
    suggestion === "Try a source-backed product, software, place, education, career, finance concept, fitness concept, or method comparison." ||
    reasonCode === "people" ||
    reasonCode === "personal" ||
    /for a buying, work, study, or planning decision$/i.test(suggestion)
  ) {
    return t("validation.suggestion.default");
  }
  const match = suggestion.match(/^(.+) vs another option for your use case$/);
  if (match) {
    return t("validation.suggestion.withContext", { entityA: match[1] });
  }
  return suggestion;
}

export function ComparisonComposer({
  onStart,
  isCreating = false,
  initialQuery = "",
  className = "",
  recent = [],
  onOpenExisting,
  onStartMany,
  showDepth = false,
}: ComparisonComposerProps) {
  const { t, lang } = useI18n();
  const {
    entityA,
    setEntityA,
    entityB,
    setEntityB,
    context,
    setContext,
    serializedQuery,
    queryIntent,
    isValidating,
    isBlocked,
    isIncomplete,
    setFromFullQuery,
  } = useComparisonValidation({
    initialEntityA: initialQuery ? initialQuery.split(/\s+vs\.?\s+/i)[0]?.trim() : "",
    initialEntityB: initialQuery ? initialQuery.split(/\s+vs\.?\s+/i)[1]?.split(/\s+for\s+/i)[0]?.trim() : "",
    initialContext: initialQuery
      ? initialQuery
          .split(/\s+vs\.?\s+/i)[1]
          ?.split(/\s+for\s+/i)
          .slice(1)
          .join(" for ")
          .replace(/^for\s+/i, "")
          .trim() || ""
      : "",
  });

  const [showContextInput, setShowContextInput] = useState(Boolean(context));
  const [contextUrl, setContextUrl] = useState("");
  const [isImportingUrl, setIsImportingUrl] = useState(false);
  // Optional decision constraints: kept separate from the required entity
  // inputs so the initial screen stays light. They ride along in the brief
  // (submitted query context + accountable draft) and never gate submission.
  const [priorities, setPriorities] = useState("");
  const [nonNegotiables, setNonNegotiables] = useState("");

  const importUrlContext = async () => {
    if (!contextUrl.trim()) return;
    try {
      setIsImportingUrl(true);
      const response = await apiFetch(buildApiUrl("/api/comparison-context"), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: contextUrl.trim() }),
      });
      const data = await response.json() as { context?: string; source?: { title: string }; error?: string };
      if (!response.ok || !data.context) throw new Error(data.error || "Unable to import URL context.");
      setContext(data.context);
      setShowContextInput(true);
      toast.success(t("composer.importOk"), { description: t("composer.importGrounded", { title: data.source?.title || t("composer.importFallbackTitle") }) });
    } catch (error) {
      toast.error(t("composer.importFail"), { description: error instanceof Error ? error.message : t("composer.importTry") });
    } finally { setIsImportingUrl(false); }
  };

  const [localSubmitting, setLocalSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const { scope: draftScope, isReady: isDraftScopeReady } = useDraftScope();
  const restoreAttemptedForScope = useRef<string | null>(null);

  // Register dirty state and draft saver with PWA update store to guard against accidental loss on refresh
  useEffect(() => {
    const unregisterChecker = pwaUpdates.registerDirtyChecker(() => {
      return Boolean(entityA.trim() || entityB.trim() || priorities.trim() || nonNegotiables.trim());
    });
    const unregisterSaver = pwaUpdates.registerDraftSaver(() => {
      if (!entityA.trim() && !entityB.trim()) return null;
      if (!draftScope) return null;
      return {
        key: "composer",
        data: { entityA, entityB, context, priorities, nonNegotiables },
        scope: draftScope,
      };
    });
    return () => {
      unregisterChecker();
      unregisterSaver();
    };
  }, [entityA, entityB, context, priorities, nonNegotiables, draftScope]);

  // Restore a preserved draft only once identity and workspace resolution are
  // complete. Never treats transient loading as anonymous identity.
  useEffect(() => {
    if (!isDraftScopeReady || !draftScope) return;
    const scopeKey = JSON.stringify(draftScope);
    if (restoreAttemptedForScope.current === scopeKey) return;
    restoreAttemptedForScope.current = scopeKey;
    const draft = pwaUpdates.getPreservedDraft<{
      entityA?: string;
      entityB?: string;
      context?: string;
      priorities?: string;
      nonNegotiables?: string;
    }>("composer", draftScope);
    if (draft && (draft.entityA || draft.entityB)) {
      if (draft.entityA) setEntityA(draft.entityA);
      if (draft.entityB) setEntityB(draft.entityB);
      if (draft.context) {
        setContext(draft.context);
        setShowContextInput(true);
      }
      if (draft.priorities) {
        setPriorities(draft.priorities);
        setShowContextInput(true);
      }
      if (draft.nonNegotiables) {
        setNonNegotiables(draft.nonNegotiables);
        setShowContextInput(true);
      }
      pwaUpdates.clearPreservedDraft("composer");
      toast.info(t("composer.restored"));
    }
  }, [isDraftScopeReady, draftScope, setEntityA, setEntityB, setContext, t]);

  const [depth, setDepthState] = useState<ResearchDepth>(readDepth);
  const setDepth = (next: ResearchDepth) => {
    setDepthState(next);
    try {
      window.localStorage.setItem(DEPTH_KEY, next);
    } catch {
      // Storage blocked: the choice just isn't remembered.
    }
  };
  const [startError, setStartError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  const formRef = useRef<HTMLFormElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);
  const secondInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine !== false);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // A failure belongs to the entry that caused it.
  useEffect(() => setStartError(null), [serializedQuery]);

  const recentNames = useMemo(
    () => [...new Set(recent.flatMap((item) => [item.entityA, item.entityB]).filter((name): name is string => Boolean(name)))],
    [recent],
  );
  const previous = useMemo(() => findPrevious(recent, entityA, entityB), [recent, entityA, entityB]);
  const parsedRequest = useMemo(() => (entityB.trim() ? null : parseRequest(entityA)), [entityA, entityB]);
  const corrections = [
    { value: entityA, apply: setEntityA },
    { value: entityB, apply: setEntityB },
  ].flatMap(({ value, apply }) => {
    const match = parsedRequest ? null : suggestCorrection(value);
    return match ? [{ name: match.name, apply }] : [];
  });
  const hasBoth = Boolean(entityA.trim() && entityB.trim());

  const applyParsedRequest = () => {
    if (!parsedRequest) return;
    const [first, second] = parsedRequest.options;
    setEntityA(first);
    setEntityB(second);
    if (parsedRequest.context) {
      setContext(parsedRequest.context);
      setShowContextInput(true);
    }
    secondInputRef.current?.focus();
  };

  const clearAll = () => {
    setEntityA("");
    setEntityB("");
    setContext("");
    setPriorities("");
    setNonNegotiables("");
    setShowContextInput(false);
    firstInputRef.current?.focus();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target?.closest("input, textarea, select, [contenteditable='true']");
      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        firstInputRef.current?.focus();
        return;
      }
      if (!formRef.current?.contains(target)) return;
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        formRef.current.requestSubmit();
      } else if (event.altKey && event.code === "KeyS") {
        event.preventDefault();
        swapRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const swapRef = useRef<() => void>(() => undefined);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !serializedQuery.trim() ||
      isBlocked ||
      isValidating ||
      isCreating ||
      !isOnline ||
      localSubmitting ||
      isSubmittingRef.current
    ) {
      return;
    }

    isSubmittingRef.current = true;
    setLocalSubmitting(true);
    try {
      // Constraints stay inside the query's context segment so the brief the
      // server parses carries them verbatim.
      const constraints = [
        priorities.trim() ? `Priorities: ${priorities.trim()}` : "",
        nonNegotiables.trim() ? `Non-negotiables: ${nonNegotiables.trim()}` : "",
      ].filter(Boolean).join("; ");
      const finalQuery = constraints
        ? `${serializedQuery}${serializedQuery.includes(" for ") ? "; " : " for "}${constraints}`
        : serializedQuery;
      setStartError(null);
      const outcome = await onStart(finalQuery, { depth: showDepth ? depth : "standard" });
      if (outcome && outcome.error) setStartError(outcome.error);
    } finally {
      // Coalesce rapid double taps before releasing the lock
      setTimeout(() => {
        isSubmittingRef.current = false;
        setLocalSubmitting(false);
      }, 600);
    }
  };

  const handleSuggestionClick = (suggestion: string) => {
    setFromFullQuery(suggestion);
    setShowContextInput(suggestion.toLowerCase().includes(" for "));
  };

  const [swapRotation, setSwapRotation] = useState(0);

  const swapEntities = () => {
    setSwapRotation((prev) => prev + 180);
    const previousEntityA = entityA;
    setEntityA(entityB);
    setEntityB(previousEntityA);
  };

  swapRef.current = swapEntities;

  const canSubmit =
    serializedQuery.trim().length > 0 &&
    !isBlocked &&
    !isValidating &&
    entityA.trim().length > 0 &&
    entityB.trim().length > 0 &&
    isOnline &&
    !isCreating &&
    !localSubmitting;

  return (
    <div className={cn("relative w-full min-w-0 max-w-3xl rounded-[1.75rem] border border-white/[0.12] bg-[#0d0b0a]/92 p-4 shadow-[0_30px_100px_rgba(0,0,0,.55),0_0_80px_rgba(250,204,21,.08)] backdrop-blur-2xl sm:p-6", className)}>
      <SvgBorderBeam size={150} duration={12} colorFrom="#facc15" colorTo="#f59e0b" />
      {/* single warm accent only */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        <div className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-orange-500/[0.12] blur-[90px]" />
      </div>
      <div className="relative mb-5 flex items-center justify-between gap-4 px-1">
        <div className="min-w-0 text-left">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-orange-300">{t("composer.title")}</p>
          <p className="mt-1 text-xs text-white/65">{t("composer.subtitle")}</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-400/15 bg-emerald-400/[0.07] px-2.5 py-1.5 text-[8px] font-bold uppercase tracking-widest text-emerald-300 sm:px-3 sm:text-[9px]">
          <Sparkles className="h-3 w-3" /> {t("composer.sourceBacked")}
        </span>
      </div>

      <form ref={formRef} onSubmit={handleSubmit} className="relative space-y-4">
        <RecentPairs
          items={recent}
          onPick={(a, b) => {
            setEntityA(a);
            setEntityB(b);
          }}
        />

        {/* Entity Inputs Row: on mobile, two full-width balanced inputs with a centered swap divider; on desktop, 3 columns */}
        <div className="space-y-3 sm:space-y-0 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-end sm:gap-x-2">
          <EntityCombobox
            ref={firstInputRef}
            id="hero-comparison-input"
            label={t("composer.first")}
            ariaLabel={t("composer.firstAria")}
            clearLabel={t("composer.clearFirst")}
            placeholder={t("composer.firstPlaceholder")}
            value={entityA}
            onChange={setEntityA}
            other={entityB}
            recentNames={recentNames}
            enterKeyHint="next"
          />

          {/* Mobile centered swap divider */}
          <div className="relative -my-1 flex items-center justify-center sm:hidden">
            <div className="absolute inset-0 flex items-center" aria-hidden="true">
              <div className="w-full border-t border-white/[0.08]" />
            </div>
            <motion.button
              type="button"
              onClick={swapEntities}
              aria-label={t("composer.swapAria")}
              disabled={!entityA.trim() && !entityB.trim()}
              whileTap={{ scale: 0.93 }}
              className="relative inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#141210] px-3.5 py-1.5 text-[11px] font-semibold text-white/80 shadow-[0_4px_18px_rgba(0,0,0,.5)] backdrop-blur-md transition-all hover:border-orange-300/30 hover:bg-[#1a1714] hover:text-orange-300 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <motion.span
                animate={{ rotate: swapRotation }}
                transition={{ type: "spring", stiffness: 350, damping: 20 }}
                className="inline-grid place-items-center"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 rotate-90 text-orange-400" />
              </motion.span>
              <span>{t("composer.swap")}</span>
            </motion.button>
          </div>

          {/* Desktop swap button */}
          <motion.button
            type="button"
            onClick={swapEntities}
            aria-label={t("composer.swapAria")}
            disabled={!entityA.trim() && !entityB.trim()}
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            className="hidden sm:grid sm:mb-1 sm:h-10 sm:w-10 sm:place-items-center sm:rounded-full sm:border sm:border-white/[0.08] sm:bg-white/[0.035] sm:text-white/65 sm:transition-colors hover:sm:border-orange-300/25 hover:sm:text-orange-300 disabled:sm:cursor-not-allowed disabled:sm:opacity-25"
          >
            <motion.span
              animate={{ rotate: swapRotation }}
              transition={{ type: "spring", stiffness: 350, damping: 20 }}
              className="inline-grid place-items-center"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </motion.span>
          </motion.button>

          <EntityCombobox
            ref={secondInputRef}
            id="hero-comparison-input-b"
            label={t("composer.second")}
            ariaLabel={t("composer.secondAria")}
            clearLabel={t("composer.clearSecond")}
            placeholder={t("composer.secondPlaceholder")}
            value={entityB}
            onChange={setEntityB}
            other={entityA}
            recentNames={recentNames}
            enterKeyHint="go"
          />
        </div>

        {parsedRequest && (
          <div className="flex flex-col gap-3 rounded-2xl border border-sky-400/20 bg-sky-400/[0.05] p-3.5 animate-in fade-in slide-in-from-top-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-left">
              <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-sky-300">{t("exp.split.title")}</p>
              <p className="mt-1 truncate text-sm font-medium text-white">{parsedRequest.options.join("  ·  ")}</p>
              {parsedRequest.context && <p className="truncate text-xs text-white/55">{t("exp.split.context", { context: parsedRequest.context })}</p>}
              {parsedRequest.options.length > 2 && onStartMany && (
                <p className="mt-1 text-[11px] text-white/45">{t("exp.split.bracketNote", { count: (parsedRequest.options.length * (parsedRequest.options.length - 1)) / 2 })}</p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button type="button" onClick={applyParsedRequest} className="min-h-10 rounded-xl border border-sky-300/30 px-3.5 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-400/10">
                {t("exp.split.apply")}
              </button>
              {parsedRequest.options.length > 2 && onStartMany && (
                <button type="button" disabled={isCreating || !isOnline} onClick={() => void onStartMany(parsedRequest.options, parsedRequest.context)} className="min-h-10 rounded-xl bg-sky-300 px-3.5 text-xs font-semibold text-black transition-opacity disabled:opacity-40">
                  {t("exp.split.bracket", { count: parsedRequest.options.length })}
                </button>
              )}
            </div>
          </div>
        )}

        {corrections.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {corrections.map((correction) => (
              <button key={correction.name} type="button" onClick={() => correction.apply(correction.name)} className="min-h-9 rounded-full border border-amber-300/25 bg-amber-400/[0.07] px-3 text-xs font-medium text-amber-200 animate-in fade-in zoom-in-95">
                {t("exp.didYouMean", { name: correction.name })}
              </button>
            ))}
          </div>
        )}

        {previous && onOpenExisting && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] px-3.5 py-2.5 text-left animate-in fade-in">
            <p className="text-xs text-emerald-100/85">{t("exp.existing", { date: formatDate(previous.updatedAt, lang) })}</p>
            <button type="button" onClick={() => onOpenExisting(previous.id)} className="min-h-9 shrink-0 rounded-lg border border-emerald-300/30 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-400/10">
              {t("exp.existing.open")}
            </button>
          </div>
        )}

        {hasBoth && !isBlocked && (
          <div className="animate-in fade-in slide-in-from-top-1">
            <PriorityChips category={queryIntent.category} value={priorities} onChange={setPriorities} />
          </div>
        )}

        {/* Toggleable Context Field */}
        {showContextInput ? (
          <div className="space-y-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5 animate-in fade-in slide-in-from-top-1 duration-200 sm:p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-orange-300">{t("composer.context")}</p>
                <p className="mt-1 text-[11px] text-white/60">{t("composer.contextHint")}</p>
              </div>
              <button type="button" onClick={() => { setContext(""); setShowContextInput(false); }} aria-label={t("composer.contextRemove")} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white/40 transition-colors hover:bg-white/5 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <Input aria-label={t("composer.contextAria")} type="text" value={context} onChange={(e) => setContext(e.target.value)} placeholder={t("composer.contextPlaceholder")} className="h-12 rounded-xl border-white/[0.09] bg-black/50 text-base sm:text-sm text-white placeholder:text-white/25 focus-visible:ring-orange-500/25" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="composer-priorities" className="mb-1.5 block text-[9px] font-bold uppercase tracking-[0.18em] text-white/40">
                  {t("composer.priorities")} <span className="text-white/25">{t("composer.optional")}</span>
                </label>
                <Input id="composer-priorities" aria-label={t("composer.prioritiesAria")} type="text" value={priorities} onChange={(e) => setPriorities(e.target.value)} placeholder={t("composer.prioritiesPlaceholder")} className="h-11 rounded-xl border-white/[0.09] bg-black/50 text-base sm:text-xs text-white placeholder:text-white/25 focus-visible:ring-orange-500/25" />
              </div>
              <div>
                <label htmlFor="composer-nonnegotiables" className="mb-1.5 block text-[9px] font-bold uppercase tracking-[0.18em] text-white/40">
                  {t("composer.nonNegotiables")} <span className="text-white/25">{t("composer.optional")}</span>
                </label>
                <Input id="composer-nonnegotiables" aria-label={t("composer.nonNegotiablesAria")} type="text" value={nonNegotiables} onChange={(e) => setNonNegotiables(e.target.value)} placeholder={t("composer.nonNegotiablesPlaceholder")} className="h-11 rounded-xl border-white/[0.09] bg-black/50 text-base sm:text-xs text-white placeholder:text-white/25 focus-visible:ring-orange-500/25" />
              </div>
            </div>
            <p className="text-[9px] leading-4 text-[#fdfbf7]/35">{t("composer.constraintsNote")}</p>
            <div>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">{t("composer.templates")}</p>
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar sm:flex-wrap">
                {COMPARISON_TEMPLATES.map((template) => {
                  const isSelected = context.trim().toLowerCase() === template.context.toLowerCase();
                  return (
                    <button key={template.label} type="button" onClick={() => setContext(template.context)} className={cn("min-h-10 shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all active:scale-95", isSelected ? "border-orange-500/50 bg-orange-500/10 text-orange-300 shadow-[0_0_12px_rgba(250,204,21,.15)]" : "border-white/[0.08] bg-black/30 text-white/70 hover:border-orange-500/30 hover:text-orange-300")}>{t(template.label)}</button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row"><Input aria-label={t("composer.urlAria")} type="url" value={contextUrl} onChange={(event) => setContextUrl(event.target.value)} placeholder={t("composer.urlPlaceholder")} className="h-11 rounded-xl border-white/[0.09] bg-black/50 text-base sm:text-xs text-white placeholder:text-white/25" /><button type="button" onClick={() => void importUrlContext()} disabled={!contextUrl.trim() || isImportingUrl} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-orange-500/30 px-4 text-xs font-semibold text-orange-300 disabled:opacity-40 transition-colors hover:bg-orange-500/10"><Link2 className="h-3.5 w-3.5" />{isImportingUrl ? t("composer.importing") : t("composer.import")}</button></div>
            <p className="text-[9px] leading-4 text-[#fdfbf7]/35">{t("composer.urlNote")}</p>
          </div>
        ) : (
          <div className="flex justify-start">
            <button
              type="button"
              onClick={() => setShowContextInput(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-1 text-[10px] font-bold uppercase tracking-widest text-orange-300/80 transition-colors hover:text-orange-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
            >
              <Plus className="h-3 w-3" /> {t("composer.addContext")}
            </button>
          </div>
        )}

        {/* Validation / Preflight Feedback Banner */}
        {serializedQuery.trim().length > 0 && (
          <div aria-live="polite" className={cn(
            "rounded-lg border p-4 text-left text-xs leading-relaxed transition-all",
            isBlocked
              ? "border-red-500/20 bg-red-500/5 text-red-200/80"
              : isIncomplete
                ? "border-amber-500/20 bg-amber-500/5 text-amber-100/80"
              : queryIntent.canStart
                ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-200/80"
                : "border-amber-500/20 bg-amber-500/5 text-amber-100/80"
          )}>
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
              <span className="font-bold uppercase tracking-widest text-[9px] flex items-center gap-1.5">
                {isValidating ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin text-orange-500" />
                    {t("composer.checking")}
                  </>
                ) : isBlocked ? (
                  <>
                    <ShieldAlert className="h-3.5 w-3.5 text-red-500" />
                    {t("composer.blocked")}
                  </>
                ) : isIncomplete ? (
                  <>{t("composer.oneMore")}</>
                ) : (
                  <>
                    {t("composer.ready", { percent: Math.round(queryIntent.confidence * 100) })}
                  </>
                )}
              </span>

              {queryIntent.categoryLabel && !isValidating && !isIncomplete && (
                <Badge className="bg-[#1c1917] hover:bg-[#1c1917] border border-[#2e2a24] text-[#a8a29e] rounded-sm text-[9px] uppercase tracking-widest px-2 py-0.5 w-fit">
                  {localizeCategoryLabel(t, queryIntent.category, queryIntent.categoryLabel)}
                </Badge>
              )}
            </div>

            <p className="mt-2 text-[#fdfbf7]/75 font-sans leading-normal">
              {isValidating
                ? t("composer.validating")
                : isIncomplete
                  ? t("composer.enterBoth")
                  : localizeIntentMessage(t, lang, queryIntent)}
            </p>

            {isBlocked && queryIntent.resolvedEntity && !isValidating && !isIncomplete && (
              <p className="mt-3 inline-flex items-center rounded-md border border-orange-500/20 bg-orange-500/[0.06] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-orange-200">
                {t("composer.resolved", { name: queryIntent.resolvedEntity })}
              </p>
            )}

            {/* Blocked or Warning Suggesion chip */}
            {queryIntent.suggestion && !isValidating && !isIncomplete && (
              <button
                type="button"
                onClick={() => handleSuggestionClick(queryIntent.suggestion!)}
                className="mt-3 text-left text-xs font-medium leading-5 text-orange-300 underline decoration-orange-500/20 underline-offset-4 transition-colors hover:text-orange-200"
              >
                {queryIntent.policyNote === "Duplicate entity"
                  ? t("composer.distinct")
                  : t("composer.suggested")}
                {localizeSuggestionLabel(
                  t,
                  queryIntent.suggestion,
                  ("reasonCode" in queryIntent && typeof queryIntent.reasonCode === "string"
                    ? queryIntent.reasonCode
                    : undefined) || queryIntent.policyNote,
                )}
              </button>
            )}
          </div>
        )}

        {showDepth && hasBoth && !isBlocked && <DepthSelector value={depth} onChange={setDepth} />}

        {hasBoth && !isBlocked && (
          <div className="flex items-start justify-between gap-3 px-1 text-left">
            <p className="min-w-0 text-xs leading-5 text-white/55">
              <span className="text-white/35">{t("exp.preview")}</span>{" "}
              <strong className="font-semibold text-white">{entityA.trim()}</strong> {t("exp.preview.versus")}{" "}
              <strong className="font-semibold text-white">{entityB.trim()}</strong>
              {[context.trim(), priorities.trim()].filter(Boolean).length > 0 && (
                <> {t("exp.preview.for")} {[context.trim(), priorities.trim()].filter(Boolean).join(" · ")}</>
              )}
            </p>
            <button type="button" onClick={clearAll} className="min-h-8 shrink-0 text-[11px] font-semibold text-white/45 underline-offset-4 hover:text-white hover:underline">
              {t("exp.clearAll")}
            </button>
          </div>
        )}

        {!isOnline && (
          <p role="status" className="rounded-xl border border-amber-400/25 bg-amber-400/[0.07] px-3.5 py-2.5 text-left text-xs text-amber-100">
            {t("exp.offline")}
          </p>
        )}

        {startError && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-400/25 bg-red-500/[0.07] px-3.5 py-2.5 text-left">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-red-200">{t("exp.startFailed")}</p>
              <p className="mt-0.5 text-xs text-red-100/70">{startError}</p>
            </div>
            <button type="submit" disabled={!canSubmit} className="min-h-10 shrink-0 rounded-lg border border-red-300/30 px-3 text-xs font-semibold text-red-100 disabled:opacity-40">
              {t("exp.retry")}
            </button>
          </div>
        )}

        {/* Submit Action Button */}
        <div className="pt-1">
          <LiquidMetalButton
            type="submit"
            size="lg"
            tone="gold"
            fullWidth
            disabled={!canSubmit || isCreating || localSubmitting}
            contentClassName="text-xs font-bold uppercase tracking-widest"
          >
            {isCreating || localSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("composer.opening")}
              </>
            ) : (
              <>
                {t("composer.submit")}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </>
            )}
          </LiquidMetalButton>
        </div>
      </form>

      {/* Keyboard spacer: keeps the submit action reachable with the OS keyboard open */}
      <KeyboardSpacer />

      <div className="relative mt-5 border-t border-white/[0.07] pt-4 text-left">
        <ExampleIdeas onPick={handleSuggestionClick} />
        <p className="mt-3 hidden text-[10px] text-white/30 [@media(hover:hover)]:block">{t("exp.shortcuts")}</p>
      </div>
    </div>
  );
}
