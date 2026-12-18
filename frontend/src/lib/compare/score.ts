/**
 * The arithmetic behind the results board. Every number comes from the scores
 * stored with the research; a dimension without cited evidence on both sides is
 * shown but never counted.
 */
import { isMissingEvidenceStatement } from "@/lib/evidenceUtils";

export type Side = "a" | "b";

export interface BoardFact {
  entity: Side;
  label: string;
  value: string;
  sourceUrl: string;
  sourceTitle: string;
  confidence: number;
  changed?: boolean;
  previousValue?: string;
}

export interface BoardRow {
  name: string;
  /** Null when the research produced no score, or evidence is one-sided. */
  scores: { a: number; b: number } | null;
  facts: Record<Side, BoardFact[]>;
  missing: Side[];
  changed: boolean;
}

export type Weights = Record<string, number>;

/** Weights follow the decision panel: 0 ignores, 1 is normal, 2 matters most. */
export const NORMAL_WEIGHT = 1;
export const BOOSTED_WEIGHT = 2;
/** Scores closer than this are reported as even. */
export const ROW_MARGIN = 3;
export const OVERALL_MARGIN = 2;
export const REAL_DIFFERENCE = 8;

interface ResultShape {
  categories: ReadonlyArray<{ name: string; facts: ReadonlyArray<BoardFact> }>;
  dimensions?: ReadonlyArray<{ subject: string; a: number; b: number }>;
  taxonomy?: { comparisonMode?: string };
}

export function buildRows(result: ResultShape): BoardRow[] {
  // "Scope" comparisons describe two things rather than rank them.
  const ranked = result.taxonomy?.comparisonMode !== "scope";
  const scores = new Map((ranked ? result.dimensions ?? [] : []).map((d) => [d.subject, { a: d.a, b: d.b }]));

  return result.categories.map((category) => {
    const usable = category.facts.filter((fact) => !isMissingEvidenceStatement(fact.value));
    const facts = { a: usable.filter((f) => f.entity === "a"), b: usable.filter((f) => f.entity === "b") };
    const missing = (["a", "b"] as const).filter((side) => facts[side].length === 0);
    const score = scores.get(category.name);
    return {
      name: category.name,
      scores: score && missing.length === 0 && Number.isFinite(score.a) && Number.isFinite(score.b) ? score : null,
      facts,
      missing,
      changed: usable.some((fact) => fact.changed),
    };
  });
}

export const rowLeader = (row: BoardRow): Side | "even" | null => {
  if (!row.scores) return null;
  const gap = row.scores.a - row.scores.b;
  return Math.abs(gap) < ROW_MARGIN ? "even" : gap > 0 ? "a" : "b";
};

export function weightedTotals(rows: readonly BoardRow[], weights: Weights): { a: number; b: number; counted: number } | null {
  let a = 0;
  let b = 0;
  let total = 0;
  let counted = 0;
  for (const row of rows) {
    const weight = weights[row.name] ?? NORMAL_WEIGHT;
    if (!row.scores || weight <= 0) continue;
    a += row.scores.a * weight;
    b += row.scores.b * weight;
    total += weight;
    counted += 1;
  }
  return total > 0 ? { a: a / total, b: b / total, counted } : null;
}

export const overallLeader = (totals: { a: number; b: number }): Side | "even" =>
  Math.abs(totals.a - totals.b) < OVERALL_MARGIN ? "even" : totals.a > totals.b ? "a" : "b";

/** Dimensions that, if marked as mattering most, would change who leads. */
export function tippingPoints(rows: readonly BoardRow[], weights: Weights): Array<{ name: string; leader: Side }> {
  const current = weightedTotals(rows, weights);
  if (!current) return [];
  const now = overallLeader(current);
  const points: Array<{ name: string; leader: Side }> = [];
  for (const row of rows) {
    if (!row.scores || (weights[row.name] ?? NORMAL_WEIGHT) >= BOOSTED_WEIGHT) continue;
    const next = weightedTotals(rows, { ...weights, [row.name]: BOOSTED_WEIGHT });
    const leader = next ? overallLeader(next) : "even";
    if (leader !== "even" && leader !== now) points.push({ name: row.name, leader });
  }
  return points;
}

export type SortMode = "research" | "gap" | "priority";

const gapOf = (row: BoardRow) => (row.scores ? Math.abs(row.scores.a - row.scores.b) : -1);

export function arrangeRows(rows: readonly BoardRow[], options: { sort: SortMode; onlyDifferences: boolean; weights: Weights }): BoardRow[] {
  // Unscored rows stay visible when filtering: a gap in evidence is not "no difference".
  const kept = options.onlyDifferences ? rows.filter((row) => !row.scores || gapOf(row) >= REAL_DIFFERENCE) : [...rows];
  if (options.sort === "gap") return kept.sort((a, b) => gapOf(b) - gapOf(a));
  if (options.sort === "priority") {
    return kept.sort((a, b) => (options.weights[b.name] ?? NORMAL_WEIGHT) - (options.weights[a.name] ?? NORMAL_WEIGHT) || gapOf(b) - gapOf(a));
  }
  return kept;
}

export function strengths(rows: readonly BoardRow[], side: Side, limit = 3): Array<{ name: string; lead: number }> {
  return rows
    .filter((row) => rowLeader(row) === side)
    .map((row) => ({ name: row.name, lead: Math.round(Math.abs(row.scores!.a - row.scores!.b)) }))
    .sort((x, y) => y.lead - x.lead)
    .slice(0, limit);
}

/** Spreadsheets execute cells that start with these characters. */
const csvCell = (value: string | number) => {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function toCsv(rows: readonly BoardRow[], names: Record<Side, string>): string {
  const header = ["Dimension", "Option", "Score", "Fact", "Value", "Confidence", "Source"];
  const lines = rows.flatMap((row) =>
    (["a", "b"] as const).flatMap((side) =>
      (row.facts[side].length > 0 ? row.facts[side] : [null]).map((fact) => [
        row.name,
        names[side],
        row.scores ? Math.round(row.scores[side]) : "not scored",
        fact?.label ?? "No cited fact",
        fact?.value ?? "",
        fact ? fact.confidence : "",
        fact && fact.sourceUrl !== "#" ? fact.sourceUrl : "",
      ]),
    ),
  );
  return [header, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n");
}
