import { useMemo, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ArrowLeft, Download, Loader2 } from "@/components/icons";
import { formatDateTime, useI18n } from "@/i18n";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { usePageTitle } from "@/hooks/usePageTitle";
import { apiJson } from "@/lib/studioApi";
import { analyzeComparison, formatCitation, formatMoney, type InsightResult } from "@/lib/insights";
import type { ComparisonData } from "@/components/Comparison/types";

type Job = { id: string; status: string; query: string; result: ComparisonData | null };

/**
 * Print-optimized decision report (Save as PDF from the browser's print
 * dialog — no server-side renderer, no extra service). Every section is
 * labelled by basis: cited fact, computed from cited facts, or AI-written.
 */
export default function ComparisonReportPage() {
  const { id = "" } = useParams<{ id: string }>();
  const { t, locale, lang } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  const job = useQuery({
    queryKey: ["app-comparison", id],
    queryFn: ({ signal }) => apiJson<Job>(`/api/comparisons/${id}`, { signal }),
  });
  const result = job.data?.result as InsightResult | null | undefined;
  const insights = useMemo(() => (result ? analyzeComparison(result) : null), [result]);
  const names = result ? { a: result.entities.a.name, b: result.entities.b.name } : null;
  usePageTitle(names ? `${names.a} vs ${names.b} — ${t("st.report.title")}` : t("st.report.title"));

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || !result || job.data?.status !== "completed") return;
      return runGsapMotion(() => {
        gsap.from(".report-sheet", { y: 14, duration: DURATION.medium, ease: EASE.settle, clearProps: "transform" });
      });
    },
    { scope: rootRef, dependencies: [result, job.data?.status] },
  );

  if (job.isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-yellow-300" />
      </div>
    );
  }
  if (!result || !insights || !names || job.data?.status !== "completed") {
    return <p className="py-24 text-center text-sm text-white/60">{t("st.report.unavailable")}</p>;
  }
  const generated = formatDateTime(new Date(), lang);
  const leader = insights.ranking.leader as "a" | "b" | null;

  return (
    <div ref={rootRef} className="report-root mx-auto max-w-4xl">
      <style>{`@media print {
        @page { margin: 16mm; }
        html, body { background: #fff !important; }
        body * { visibility: hidden; }
        .report-root, .report-root * { visibility: visible; }
        .report-root { position: absolute; inset: 0; max-width: none; }
        .report-noprint { display: none !important; }
        .report-sheet { background: #fff !important; color: #111 !important; border: 0 !important; box-shadow: none !important; padding: 0 !important; }
        .report-sheet * { color: #111 !important; border-color: #ccc !important; }
        .report-sheet a { text-decoration: underline; }
        .report-section { break-inside: avoid; }
      }`}</style>
      <div className="report-noprint mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link to={`/app/comparisons/${id}`} className="inline-flex min-h-10 items-center gap-2 text-xs text-white/60 hover:text-white">
          <ArrowLeft className="h-4 w-4" />
          {t("st.report.back")}
        </Link>
        <button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-yellow-300 px-4 text-xs font-bold text-black hover:bg-yellow-200">
          <Download className="h-4 w-4" />
          {t("st.report.print")}
        </button>
      </div>

      <article className="report-sheet space-y-8 rounded-2xl border border-white/10 bg-[#f7f4ee] p-6 text-[#161310] sm:p-10">
        <header className="border-b border-black/15 pb-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-black/50">{t("st.report.kicker")}</p>
          <h1 className="mt-2 font-serif text-3xl leading-tight sm:text-4xl">
            {names.a} <span className="text-black/40">vs</span> {names.b}
          </h1>
          <p className="mt-2 text-sm text-black/60">{job.data?.query}</p>
          <p className="mt-3 text-[11px] text-black/45">{t("st.report.meta", { date: generated, sources: result.sources?.length ?? 0 })}</p>
        </header>

        <section className="report-section">
          <h2 className="font-serif text-xl">{t("st.report.summary")}</h2>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-black/45">{t("st.basis.ai")}</p>
          {result.verdict?.summary ? <p className="mt-2 text-sm leading-6">{result.verdict.summary}</p> : <p className="mt-2 text-sm text-black/50">{t("st.basis.unavailable")}</p>}
        </section>

        <section className="report-section">
          <h2 className="font-serif text-xl">{t("st.report.scores")}</h2>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-black/45">{t("st.basis.computed")}</p>
          <table className="mt-3 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-black/20 text-left text-[11px] uppercase tracking-wider text-black/50">
                <th className="py-2 pr-2 font-semibold">{t("st.report.criterion")}</th>
                <th className="py-2 pr-2 text-right font-semibold">{names.a}</th>
                <th className="py-2 text-right font-semibold">{names.b}</th>
              </tr>
            </thead>
            <tbody>
              {insights.criteria.map((criterion) => (
                <tr key={criterion.name} className="border-b border-black/10">
                  <td className="py-1.5 pr-2">{criterion.name}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{criterion.scores.a ?? "—"}</td>
                  <td className="py-1.5 text-right tabular-nums">{criterion.scores.b ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-black/60">
            {leader ? t("st.report.leader", { name: names[leader] }) : t("st.fit.noClear")} · {t("st.report.confidence", { score: insights.confidence.score })}
          </p>
        </section>

        {(insights.pricing.byEntity.a.entry || insights.pricing.byEntity.b.entry) && (
          <section className="report-section">
            <h2 className="font-serif text-xl">{t("st.report.pricing")}</h2>
            <ul className="mt-2 space-y-1 text-sm">
              {(["a", "b"] as const).map((key) => {
                const entry = insights.pricing.byEntity[key].entry;
                return (
                  <li key={key}>
                    <strong>{names[key]}:</strong>{" "}
                    {entry ? (
                      <>
                        {formatMoney(entry.amount, entry.currency, locale)} ({entry.label}) — <a href={entry.evidence.sourceUrl ?? undefined}>{entry.evidence.sourceTitle ?? entry.evidence.sourceUrl ?? t("st.noCitation")}</a>
                      </>
                    ) : (
                      <span className="text-black/50">{t("st.value.noPrice")}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {insights.specs.some((row) => row.comparable) && (
          <section className="report-section">
            <h2 className="font-serif text-xl">{t("st.report.specs")}</h2>
            <table className="mt-3 w-full border-collapse text-sm">
              <tbody>
                {insights.specs
                  .filter((row) => row.comparable)
                  .slice(0, 25)
                  .map((row) => (
                    <tr key={row.key} className="border-b border-black/10 align-top">
                      <td className="py-1.5 pr-2 text-black/70">{row.label}</td>
                      <td className={`py-1.5 pr-2 ${row.winner === "a" ? "font-semibold" : ""}`}>{row.cells.a?.display ?? "—"}</td>
                      <td className={`py-1.5 ${row.winner === "b" ? "font-semibold" : ""}`}>{row.cells.b?.display ?? "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="report-section">
          <h2 className="font-serif text-xl">{t("st.report.proscons")}</h2>
          <div className="mt-3 grid gap-6 sm:grid-cols-2">
            {(["a", "b"] as const).map((key) => (
              <div key={key}>
                <h3 className="font-semibold">{names[key]}</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                  {insights.prosCons[key].pros.map((item) => (
                    <li key={item.id}>+ {item.title}</li>
                  ))}
                  {insights.prosCons[key].cons.map((item) => (
                    <li key={item.id} className="text-black/60">
                      − {item.title}
                    </li>
                  ))}
                  {insights.prosCons[key].pros.length + insights.prosCons[key].cons.length === 0 && <li className="list-none text-black/50">{t("st.pc.empty")}</li>}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="report-section">
          <h2 className="font-serif text-xl">{t("st.report.transparency")}</h2>
          <p className="mt-2 text-sm">
            {t("st.report.ledger", {
              corroborated: insights.transparency.corroborated,
              cited: insights.transparency.verified,
              ai: insights.transparency.aiGenerated,
              gaps: insights.transparency.unavailable.length,
            })}
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl">{t("st.report.sources")}</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs leading-5">
            {(result.sources ?? []).map((source, index) => (
              <li key={`${source.url}-${index}`} className="break-words">
                {formatCitation(source, "apa", index)}
              </li>
            ))}
          </ol>
        </section>
        <footer className="border-t border-black/15 pt-4 text-[10px] leading-4 text-black/45">{t("st.report.footer")}</footer>
      </article>
    </div>
  );
}
