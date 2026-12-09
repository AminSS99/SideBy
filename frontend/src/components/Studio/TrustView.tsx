import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Download, Flag, ShieldCheck } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";
import {
  CITATION_STYLES,
  citationFileMeta,
  formatBibliography,
  isEntityKey,
  type CitationStyle,
  type ComparisonInsights,
  type InsightSource,
  type VerifiedFact,
} from "@/lib/insights";
import { apiJson, studioKeys, type FactFlag } from "@/lib/studioApi";
import { AnimatedBar, BasisBadge, EmptyNote, EvidenceLink, Gauge, ghostButton, inputClass, primaryButton } from "./primitives";

type Props = {
  comparisonId: string;
  insights: ComparisonInsights;
  sources: InsightSource[];
  /** Workspace members may flag facts; public viewers only read. */
  canFlag: boolean;
};

export function TrustView({ comparisonId, insights, sources, canFlag }: Props) {
  const t = useT();
  const { confidence, transparency, credibility, verification } = insights;
  const levelLabel = { high: t("st.trust.level.high"), medium: t("st.trust.level.medium"), low: t("st.trust.level.low") }[confidence.level];
  const factorLabel = {
    margin: t("st.trust.factor.margin"),
    corroboration: t("st.trust.factor.corroboration"),
    credibility: t("st.trust.factor.credibility"),
    coverage: t("st.trust.factor.coverage"),
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-[auto_1fr] md:items-center">
        <div className="flex justify-center">
          <Gauge value={confidence.score} label={t("st.trust.confidence")} sublabel={levelLabel} />
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-white/90">{t("st.trust.confidence")}</h3>
            <BasisBadge basis="computed" />
          </div>
          {confidence.factors.map((factor, index) => (
            <div key={factor.code} className="space-y-1">
              <div className="flex justify-between text-[11px] text-white/60">
                <span>{factorLabel[factor.code]}</span>
                <span className="tabular-nums">{Math.round(factor.value)}</span>
              </div>
              <AnimatedBar value={factor.value} tone="yellow" delay={index * 0.08} />
            </div>
          ))}
          <p className="text-[11px] leading-5 text-white/60">{t("st.trust.confidenceNote")}</p>
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-white/90">{t("st.trust.ledger")}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <LedgerCell value={transparency.corroborated} label={t("st.basis.corroborated")} tone="text-emerald-200" />
          <LedgerCell value={transparency.verified} label={t("st.trust.cited")} tone="text-emerald-300" />
          <LedgerCell value={transparency.aiGenerated} label={t("st.basis.ai")} tone="text-sky-300" />
          <LedgerCell value={transparency.unavailable.length} label={t("st.basis.unavailable")} tone="text-white/70" />
        </div>
        {transparency.contradictions > 0 && (
          <p className="mt-2 text-[11px] text-red-300">{t("st.trust.contradictions", { count: transparency.contradictions })}</p>
        )}
        {transparency.unavailable.length > 0 && (
          <details className="mt-2 text-[11px] text-white/55">
            <summary className="cursor-pointer select-none hover:text-white">{t("st.trust.gaps")}</summary>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {transparency.unavailable.slice(0, 30).map((gap, index) => (
                <li key={index} className="rounded-full border border-white/10 px-2 py-0.5">
                  {gap.entity.toUpperCase()} · {gap.category}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <SourceList credibility={credibility} />
      <VerificationList comparisonId={comparisonId} facts={verification.facts} canFlag={canFlag} />
      <CitationExport sources={sources} />
    </div>
  );
}

function LedgerCell({ value, label, tone }: { value: number; label: string; tone: string }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5">
      <p className={cn("font-serif text-2xl tabular-nums", tone)}>{value}</p>
      <p className="truncate text-[10px] uppercase tracking-wider text-white/60">{label}</p>
    </div>
  );
}

function SourceList({ credibility }: { credibility: ComparisonInsights["credibility"] }) {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  if (credibility.sources.length === 0) return <EmptyNote>{t("st.trust.noSources")}</EmptyNote>;
  const tierLabel = (tier: string) => t(`st.tier.${tier}` as Parameters<typeof t>[0]);
  const visible = showAll ? credibility.sources : credibility.sources.slice(0, 6);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-white/90">{t("st.trust.sources")}</h3>
        <p className="text-[11px] text-white/60">
          {t("st.trust.sourceStats", { domains: credibility.distinctDomains, average: credibility.average ?? "—" })}
        </p>
      </div>
      <ul className="space-y-2">
        {visible.map((source) => (
          <li key={source.url} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white/85">{source.title || source.domain || source.url}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <EvidenceLink evidence={{ sourceUrl: source.url, sourceTitle: source.title }} />
                  <span className="text-[10px] text-white/60">{tierLabel(source.tier)}</span>
                </div>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-lg px-2 py-1 text-xs font-bold tabular-nums",
                  source.band === "high" ? "bg-emerald-400/15 text-emerald-300" : source.band === "medium" ? "bg-yellow-300/15 text-yellow-200" : "bg-white/[0.06] text-white/60",
                )}
                title={t("st.trust.credibilityScore")}
              >
                {source.score}
              </span>
            </div>
          </li>
        ))}
      </ul>
      {credibility.sources.length > 6 && (
        <button type="button" className={cn(ghostButton, "mt-2 w-full")} onClick={() => setShowAll((value) => !value)}>
          {showAll ? t("st.showLess") : t("st.showAll", { count: credibility.sources.length })}
        </button>
      )}
      <p className="mt-2 text-[11px] leading-5 text-white/60">{t("st.trust.credibilityNote")}</p>
    </div>
  );
}

const STATUS_BASIS = { corroborated: "corroborated", conflicting: "conflicting", single_source: "verified", unsourced: "unavailable" } as const;

function VerificationList({ comparisonId, facts, canFlag }: { comparisonId: string; facts: VerifiedFact[]; canFlag: boolean }) {
  const t = useT();
  const [filter, setFilter] = useState<"all" | VerifiedFact["status"]>("all");
  const [flagging, setFlagging] = useState<VerifiedFact | null>(null);
  const flagsQuery = useQuery({
    queryKey: studioKeys.flags(comparisonId),
    enabled: canFlag,
    staleTime: 30_000,
    queryFn: ({ signal }) => apiJson<{ flags: FactFlag[] }>(`/api/comparisons/${comparisonId}/fact-flags`, { signal }).then((data) => data.flags),
  });
  const openFlags = useMemo(() => {
    const map = new Map<string, number>();
    for (const flag of flagsQuery.data ?? []) if (flag.status === "open") map.set(flag.factLabel.toLowerCase() + flag.entity, (map.get(flag.factLabel.toLowerCase() + flag.entity) ?? 0) + 1);
    return map;
  }, [flagsQuery.data]);
  const visible = facts.filter((fact) => filter === "all" || fact.status === filter).slice(0, 60);
  const statusLabel = {
    corroborated: t("st.basis.corroborated"),
    conflicting: t("st.basis.conflicting"),
    single_source: t("st.trust.singleSource"),
    unsourced: t("st.trust.unsourced"),
  };

  if (facts.length === 0) return null;
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white/90">{t("st.trust.verification")}</h3>
        <label className="text-[11px] text-white/55">
          <span className="sr-only">{t("st.trust.filterStatus")}</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} className={cn(inputClass, "min-h-9 w-auto py-1 text-xs")}>
            <option value="all">{t("st.all")}</option>
            {(Object.keys(statusLabel) as Array<VerifiedFact["status"]>).map((status) => (
              <option key={status} value={status}>
                {statusLabel[status]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="divide-y divide-white/[0.05] rounded-xl border border-white/[0.06]">
        {visible.map((fact) => {
          const flagCount = openFlags.get(fact.evidence.label.toLowerCase() + fact.evidence.entity) ?? 0;
          return (
            <li key={fact.id} className="flex items-start gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-white/85">
                  <span className="font-semibold">{fact.evidence.label}:</span> <span className="break-words">{fact.evidence.value}</span>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <BasisBadge basis={STATUS_BASIS[fact.status]} className="!normal-case !tracking-normal" />
                  {fact.status === "corroborated" && <span className="text-[10px] text-white/60">{t("st.trust.domains", { count: fact.supportingDomains.length })}</span>}
                  {fact.lowConfidence && <span className="text-[10px] text-yellow-300/80">{t("st.trust.lowConfidence")}</span>}
                  <EvidenceLink evidence={fact.evidence} />
                  {flagCount > 0 && <span className="text-[10px] font-semibold text-red-300">{t("st.flag.openCount", { count: flagCount })}</span>}
                </div>
              </div>
              {canFlag && isEntityKey(fact.evidence.entity) && (
                <button type="button" onClick={() => setFlagging(fact)} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/[0.05] hover:text-yellow-200" aria-label={t("st.flag.action", { label: fact.evidence.label })}>
                  <Flag className="h-4 w-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {flagging && <FlagDialog comparisonId={comparisonId} fact={flagging} onClose={() => setFlagging(null)} />}
    </div>
  );
}

function FlagDialog({ comparisonId, fact, onClose }: { comparisonId: string; fact: VerifiedFact; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState<FactFlag["reason"]>("outdated");
  const [note, setNote] = useState("");
  const mutation = useMutation({
    mutationFn: () =>
      apiJson(`/api/comparisons/${comparisonId}/fact-flags`, {
        method: "POST",
        body: { entity: fact.evidence.entity, factLabel: fact.evidence.label, reason, note: note.trim() || null },
      }),
    onSuccess: () => {
      toast.success(t("st.flag.saved"));
      void queryClient.invalidateQueries({ queryKey: studioKeys.flags(comparisonId) });
      void queryClient.invalidateQueries({ queryKey: studioKeys.activity(comparisonId) });
      onClose();
    },
    onError: (error) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error")),
  });
  const reasons: Array<[FactFlag["reason"], string]> = [
    ["outdated", t("st.flag.reason.outdated")],
    ["incorrect", t("st.flag.reason.incorrect")],
    ["unsupported", t("st.flag.reason.unsupported")],
    ["other", t("st.flag.reason.other")],
  ];
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center" role="presentation" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="flag-dialog-title"
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0d0b0a] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.key === "Escape" && onClose()}
      >
        <h2 id="flag-dialog-title" className="font-serif text-xl text-[#fffaf1]">
          {t("st.flag.title")}
        </h2>
        <p className="mt-1 text-xs leading-5 text-white/60">
          <span className="font-semibold text-white/80">{fact.evidence.label}:</span> {fact.evidence.value}
        </p>
        <fieldset className="mt-4 grid grid-cols-2 gap-2">
          <legend className="sr-only">{t("st.flag.reason")}</legend>
          {reasons.map(([value, label]) => (
            <label key={value} className={cn("flex min-h-10 cursor-pointer items-center justify-center rounded-xl border px-2 text-xs font-semibold", reason === value ? "border-yellow-300/60 bg-yellow-300/15 text-yellow-200" : "border-white/10 text-white/65")}>
              <input type="radio" name="flag-reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="sr-only" />
              {label}
            </label>
          ))}
        </fieldset>
        <label className="mt-3 block text-[11px] text-white/60">
          {t("st.flag.note")}
          <textarea value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} rows={3} className={cn(inputClass, "mt-1 py-2")} autoFocus />
        </label>
        <p className="mt-2 text-[10px] leading-4 text-white/60">{t("st.flag.help")}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={ghostButton} onClick={onClose}>
            {t("st.cancel")}
          </button>
          <button type="button" className={primaryButton} disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            {t("st.flag.submit")}
          </button>
        </div>
      </div>
    </div>
  );
}

function CitationExport({ sources }: { sources: InsightSource[] }) {
  const t = useT();
  const [style, setStyle] = useState<CitationStyle>("apa");
  const text = useMemo(() => formatBibliography(sources, style), [sources, style]);
  if (!sources.length) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("st.cite.copied"));
    } catch {
      toast.error(t("st.error"));
    }
  };
  const download = () => {
    const meta = citationFileMeta(style);
    const url = URL.createObjectURL(new Blob([text], { type: meta.mime }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `sideby-sources.${meta.extension}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-white/90">
          <ShieldCheck className="h-4 w-4 text-yellow-300" />
          {t("st.cite.title")}
        </h3>
        <div className="flex flex-wrap gap-2">
          <label>
            <span className="sr-only">{t("st.cite.style")}</span>
            <select value={style} onChange={(event) => setStyle(event.target.value as CitationStyle)} className={cn(inputClass, "min-h-10 w-auto text-xs")}>
              {CITATION_STYLES.map((option) => (
                <option key={option} value={option}>
                  {option === "bibtex" ? "BibTeX" : option === "ris" ? "RIS" : option === "markdown" ? "Markdown" : option.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className={ghostButton} onClick={copy}>
            <Copy className="h-3.5 w-3.5" />
            {t("st.cite.copy")}
          </button>
          <button type="button" className={ghostButton} onClick={download}>
            <Download className="h-3.5 w-3.5" />
            {t("st.cite.download")}
          </button>
        </div>
      </div>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3 font-mono text-[11px] leading-5 text-white/70">{text}</pre>
    </div>
  );
}
