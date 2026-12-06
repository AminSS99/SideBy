/**
 * Evidence-backed advantages and disadvantages.
 *
 * Every item points at cited facts. Two bases exist and are labeled:
 * - "measured_spec": both sides reported the same measurable spec and one is
 *   better by at least 5% (computed, not opinion);
 * - "category_outcome": the research pipeline judged the category for one
 *   side; the evidence is that side's cited facts in the category.
 */
import type { SpecRow } from "./specs.js";
import {
  isRetrievableUrl,
  otherEntity,
  toEvidence,
  type Evidence,
  type InsightEntityKey,
  type InsightResult,
} from "./types.js";

export type ProConItem = {
  id: string;
  title: string;
  detail: string | null;
  basis: "measured_spec" | "category_outcome";
  strength: number;
  deltaPct: number | null;
  evidence: Evidence[];
};

export type ProsCons = Record<InsightEntityKey, { pros: ProConItem[]; cons: ProConItem[] }>;

const MIN_SPEC_DELTA = 5;

export const buildProsCons = (
  result: Pick<InsightResult, "categories">,
  specs: SpecRow[],
  limit = 6,
): ProsCons => {
  const out: ProsCons = { a: { pros: [], cons: [] }, b: { pros: [], cons: [] } };

  for (const row of specs) {
    if (!row.comparable || (row.winner !== "a" && row.winner !== "b") || row.deltaPct === null || row.deltaPct < MIN_SPEC_DELTA) continue;
    const winner = row.winner;
    const loser = otherEntity(winner);
    const evidence = [row.cells[winner]!.evidence, row.cells[loser]!.evidence];
    const strength = Math.min(100, 40 + row.deltaPct);
    out[winner].pros.push({
      id: `spec:${row.key}`,
      title: row.label,
      detail: `${row.cells[winner]!.display} vs ${row.cells[loser]!.display}`,
      basis: "measured_spec",
      strength,
      deltaPct: row.deltaPct,
      evidence,
    });
    out[loser].cons.push({
      id: `spec:${row.key}`,
      title: row.label,
      detail: `${row.cells[loser]!.display} vs ${row.cells[winner]!.display}`,
      basis: "measured_spec",
      strength,
      deltaPct: row.deltaPct,
      evidence: [evidence[1], evidence[0]],
    });
  }

  for (const category of result.categories ?? []) {
    if (category.winner !== "a" && category.winner !== "b") continue;
    const winner = category.winner as InsightEntityKey;
    const loser = otherEntity(winner);
    const citedFor = (key: InsightEntityKey) =>
      (category.facts ?? [])
        .filter((fact) => fact.entity === key && isRetrievableUrl(fact.sourceUrl))
        .sort((x, y) => (y.confidence ?? 0) - (x.confidence ?? 0))
        .slice(0, 2)
        .map(toEvidence);
    const winnerEvidence = citedFor(winner);
    // A category outcome with no citation on the winning side is not "evidence-backed".
    if (winnerEvidence.length === 0) continue;
    const confidence = winnerEvidence.reduce((sum, item) => sum + (item.confidence ?? 0.5), 0) / winnerEvidence.length;
    const item = {
      id: `category:${category.name}`,
      title: category.name,
      detail: category.verdict?.trim() || null,
      basis: "category_outcome" as const,
      strength: Math.round(30 + confidence * 40),
      deltaPct: null,
    };
    out[winner].pros.push({ ...item, evidence: winnerEvidence });
    out[loser].cons.push({ ...item, evidence: [...citedFor(loser), ...winnerEvidence].slice(0, 3) });
  }

  for (const key of ["a", "b"] as const) {
    out[key].pros = out[key].pros.sort((x, y) => y.strength - x.strength).slice(0, limit);
    out[key].cons = out[key].cons.sort((x, y) => y.strength - x.strength).slice(0, limit);
  }
  return out;
};
