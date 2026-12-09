/**
 * Product specification extraction and unit normalization.
 *
 * Reads the numeric part of cited fact values ("5,000 mAh", "120 Hz",
 * "1.2 kg"), converts each to a base unit, and decides which side is better
 * only when both sides were measured in the same physical dimension. A row
 * with a value on one side only is reported as unavailable for the other —
 * never filled in.
 */
import {
  allFacts,
  normalizeLabel,
  round,
  toEvidence,
  type Evidence,
  type InsightEntityKey,
  type InsightResult,
} from "./types.js";

export type SpecDirection = "higher" | "lower" | "neutral";

type UnitDef = { dimension: string; factor: number; base: string; direction: SpecDirection };

/** Aliases are matched case-insensitively against the token after the number. */
const UNITS: Record<string, UnitDef> = {
  kb: { dimension: "data", factor: 1 / 1_000_000, base: "GB", direction: "higher" },
  mb: { dimension: "data", factor: 1 / 1000, base: "GB", direction: "higher" },
  gb: { dimension: "data", factor: 1, base: "GB", direction: "higher" },
  tb: { dimension: "data", factor: 1000, base: "GB", direction: "higher" },
  mah: { dimension: "charge", factor: 1, base: "mAh", direction: "higher" },
  wh: { dimension: "energy", factor: 1, base: "Wh", direction: "higher" },
  hz: { dimension: "frequency", factor: 1, base: "Hz", direction: "higher" },
  khz: { dimension: "frequency", factor: 1e3, base: "Hz", direction: "higher" },
  mhz: { dimension: "frequency", factor: 1e6, base: "Hz", direction: "higher" },
  ghz: { dimension: "frequency", factor: 1e9, base: "Hz", direction: "higher" },
  mp: { dimension: "megapixels", factor: 1, base: "MP", direction: "higher" },
  megapixels: { dimension: "megapixels", factor: 1, base: "MP", direction: "higher" },
  inch: { dimension: "length-in", factor: 1, base: "in", direction: "neutral" },
  inches: { dimension: "length-in", factor: 1, base: "in", direction: "neutral" },
  '"': { dimension: "length-in", factor: 1, base: "in", direction: "neutral" },
  mm: { dimension: "length", factor: 1, base: "mm", direction: "neutral" },
  cm: { dimension: "length", factor: 10, base: "mm", direction: "neutral" },
  g: { dimension: "mass", factor: 1, base: "g", direction: "lower" },
  grams: { dimension: "mass", factor: 1, base: "g", direction: "lower" },
  kg: { dimension: "mass", factor: 1000, base: "g", direction: "lower" },
  lb: { dimension: "mass", factor: 453.592, base: "g", direction: "lower" },
  lbs: { dimension: "mass", factor: 453.592, base: "g", direction: "lower" },
  oz: { dimension: "mass", factor: 28.3495, base: "g", direction: "lower" },
  w: { dimension: "power", factor: 1, base: "W", direction: "neutral" },
  kw: { dimension: "power", factor: 1000, base: "W", direction: "neutral" },
  hp: { dimension: "power", factor: 745.7, base: "W", direction: "higher" },
  ms: { dimension: "duration", factor: 0.001, base: "s", direction: "lower" },
  s: { dimension: "duration", factor: 1, base: "s", direction: "neutral" },
  sec: { dimension: "duration", factor: 1, base: "s", direction: "neutral" },
  seconds: { dimension: "duration", factor: 1, base: "s", direction: "neutral" },
  min: { dimension: "duration", factor: 60, base: "s", direction: "neutral" },
  minutes: { dimension: "duration", factor: 60, base: "s", direction: "neutral" },
  h: { dimension: "duration", factor: 3600, base: "s", direction: "neutral" },
  hr: { dimension: "duration", factor: 3600, base: "s", direction: "neutral" },
  hrs: { dimension: "duration", factor: 3600, base: "s", direction: "neutral" },
  hours: { dimension: "duration", factor: 3600, base: "s", direction: "neutral" },
  days: { dimension: "duration", factor: 86400, base: "s", direction: "neutral" },
  years: { dimension: "duration", factor: 31_536_000, base: "s", direction: "neutral" },
  year: { dimension: "duration", factor: 31_536_000, base: "s", direction: "neutral" },
  kbps: { dimension: "bitrate", factor: 1 / 1000, base: "Mbps", direction: "higher" },
  mbps: { dimension: "bitrate", factor: 1, base: "Mbps", direction: "higher" },
  gbps: { dimension: "bitrate", factor: 1000, base: "Mbps", direction: "higher" },
  "mb/s": { dimension: "throughput", factor: 1, base: "MB/s", direction: "higher" },
  "gb/s": { dimension: "throughput", factor: 1000, base: "MB/s", direction: "higher" },
  km: { dimension: "distance", factor: 1, base: "km", direction: "neutral" },
  mi: { dimension: "distance", factor: 1.609_34, base: "km", direction: "neutral" },
  miles: { dimension: "distance", factor: 1.609_34, base: "km", direction: "neutral" },
  "km/h": { dimension: "speed", factor: 1, base: "km/h", direction: "higher" },
  mph: { dimension: "speed", factor: 1.609_34, base: "km/h", direction: "higher" },
  nits: { dimension: "luminance", factor: 1, base: "nits", direction: "higher" },
  "cd/m2": { dimension: "luminance", factor: 1, base: "nits", direction: "higher" },
  db: { dimension: "loudness", factor: 1, base: "dB", direction: "lower" },
  cores: { dimension: "cores", factor: 1, base: "cores", direction: "higher" },
  threads: { dimension: "threads", factor: 1, base: "threads", direction: "higher" },
  "%": { dimension: "percent", factor: 1, base: "%", direction: "neutral" },
  "mpg": { dimension: "fuel-economy", factor: 1, base: "mpg", direction: "higher" },
  "l/100km": { dimension: "fuel-consumption", factor: 1, base: "L/100km", direction: "lower" },
};

const UNIT_PATTERN = Object.keys(UNITS)
  .sort((a, b) => b.length - a.length)
  .map((unit) => unit.replace(/[.*+?^${}()|[\]\\/"]/g, "\\$&"))
  .join("|");

// number (with thousands separators / decimals), optional space, unit, then a non-letter boundary.
const MEASURE = new RegExp(
  `(\\d{1,3}(?:[,\\s]\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?)\\s?(${UNIT_PATTERN})(?![a-z])`,
  "gi",
);

/**
 * Single-letter and overloaded units are only trusted when the fact label
 * agrees, so "5G" (network) is never read as five grams.
 */
const AMBIGUOUS_UNIT_GUARDS: Record<string, RegExp> = {
  g: /weigh|mass/i,
  s: /time|latency|duration|second|charge|boot|accelerat|0-?100/i,
  sec: /time|latency|duration|second|charge|boot|accelerat/i,
  h: /hour|life|battery|runtime|time|duration|charg|endurance/i,
  hr: /hour|life|battery|runtime|time|duration|charg|endurance/i,
  hrs: /hour|life|battery|runtime|time|duration|charg|endurance/i,
  w: /power|watt|charg|output|consum|tdp|draw/i,
  '"': /display|screen|size|diagonal/i,
  mi: /range|distance|mile/i,
  min: /time|duration|minute|charg|runtime/i,
  db: /noise|loud|sound|db/i,
};

const LOWER_IS_BETTER = /\b(latency|delay|lag|response time|load time|boot|startup|charge time|charging time|weight|mass|thickness|noise|emission|consumption|fee|commission|error rate|churn|downtime|price|cost)\b/i;
const HIGHER_IS_BETTER = /\b(battery life|runtime|endurance|warranty|range|uptime|accuracy|brightness|charging power|fast charging|wattage|output|speed|bandwidth|throughput|storage|memory|ram|capacity|resolution|refresh|frequency|clock|cores|threads|score|rating)\b/i;

export type ParsedMeasure = {
  value: number;
  unit: string;
  normalized: number;
  baseUnit: string;
  dimension: string;
  defaultDirection: SpecDirection;
  approximate: boolean;
};

const parseNumber = (raw: string): number => {
  const compact = raw.replace(/\s/g, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(compact)) return Number(compact.replace(/,/g, ""));
  if (/^\d+,\d{1,2}$/.test(compact)) return Number(compact.replace(",", "."));
  return Number(compact.replace(/,/g, ""));
};

/**
 * Parse the first trustworthy measured quantity in a value, or null when it
 * has none. `label` disambiguates overloaded units.
 */
export const parseMeasure = (text: string, label = ""): ParsedMeasure | null => {
  if (!text) return null;
  // Currency amounts are prices, handled by the pricing module.
  const withoutMoney = text.replace(/(?:[$€£¥₹₼₽]|\b(?:usd|eur|gbp|azn|rub)\b)\s?\d[\d,.]*/gi, " ");
  const context = `${label} ${text}`;
  for (const match of withoutMoney.matchAll(MEASURE)) {
    const value = parseNumber(match[1]);
    const unitKey = match[2].toLowerCase();
    const def = UNITS[unitKey];
    if (!def || !Number.isFinite(value)) continue;
    // Network generations ("4G", "5G") are not masses.
    if (match[2] === "G" && !/\s/.test(match[0]) && value <= 6) continue;
    const guard = AMBIGUOUS_UNIT_GUARDS[unitKey];
    if (guard && !guard.test(context)) continue;
    const approximate = /\b(up to|approx|approximately|about|around|over|more than|less than|under)\b|[~≈]|\d\s?[-–]\s?\d/i.test(text);
    return {
      value,
      unit: match[2],
      normalized: value * def.factor,
      baseUnit: def.base,
      dimension: def.dimension,
      defaultDirection: def.direction,
      approximate,
    };
  }
  return null;
};

export const directionFor = (label: string, measure: ParsedMeasure): SpecDirection => {
  if (LOWER_IS_BETTER.test(label)) return "lower";
  if (HIGHER_IS_BETTER.test(label)) return "higher";
  return measure.defaultDirection;
};

export type SpecCell = {
  display: string;
  measure: ParsedMeasure | null;
  evidence: Evidence;
};

export type SpecRow = {
  key: string;
  label: string;
  category: string;
  dimension: string | null;
  baseUnit: string | null;
  direction: SpecDirection;
  cells: Record<InsightEntityKey, SpecCell | null>;
  /** null when not comparable (missing side, different units, or neutral direction). */
  winner: InsightEntityKey | "tie" | null;
  /** Relative advantage of the winner, in percent of the loser's value. */
  deltaPct: number | null;
  comparable: boolean;
  differs: boolean;
};

const formatDisplay = (value: string) => value.trim().replace(/\s+/g, " ");

/**
 * Build the spec sheet. Rows are keyed by normalized label so the same spec
 * reported under slightly different labels still lines up across entities.
 */
export const extractSpecs = (result: Pick<InsightResult, "categories">): SpecRow[] => {
  const rows = new Map<string, SpecRow>();
  for (const fact of allFacts(result)) {
    if (fact.entity !== "a" && fact.entity !== "b") continue;
    const key = normalizeLabel(fact.label);
    if (!key) continue;
    const measure = parseMeasure(fact.value, fact.label);
    const row =
      rows.get(key) ??
      ({
        key,
        label: fact.label.trim(),
        category: fact.category,
        dimension: null,
        baseUnit: null,
        direction: "neutral",
        cells: { a: null, b: null },
        winner: null,
        deltaPct: null,
        comparable: false,
        differs: false,
      } satisfies SpecRow);
    const existing = row.cells[fact.entity];
    // Keep the highest-confidence fact when a side reports a spec twice.
    if (!existing || (fact.confidence ?? 0) > (existing.evidence.confidence ?? 0)) {
      row.cells[fact.entity] = { display: formatDisplay(fact.value), measure, evidence: toEvidence(fact) };
    }
    rows.set(key, row);
  }

  for (const row of rows.values()) {
    const a = row.cells.a;
    const b = row.cells.b;
    const measureA = a?.measure;
    const measureB = b?.measure;
    row.differs = Boolean(a && b && normalizeLabel(a.display) !== normalizeLabel(b.display));
    if (measureA && measureB && measureA.dimension === measureB.dimension) {
      row.dimension = measureA.dimension;
      row.baseUnit = measureA.baseUnit;
      row.direction = directionFor(row.label, measureA);
      row.comparable = true;
      row.differs = measureA.normalized !== measureB.normalized;
      if (row.direction === "neutral") continue;
      const va = measureA.normalized;
      const vb = measureB.normalized;
      if (va === vb) {
        row.winner = "tie";
        row.deltaPct = 0;
        continue;
      }
      const aBetter = row.direction === "higher" ? va > vb : va < vb;
      row.winner = aBetter ? "a" : "b";
      const [best, worst] = aBetter ? [va, vb] : [vb, va];
      row.deltaPct = worst === 0 ? null : round((Math.abs(best - worst) / Math.abs(worst)) * 100, 1);
    } else if (measureA) {
      row.dimension = measureA.dimension;
      row.baseUnit = measureA.baseUnit;
      row.direction = directionFor(row.label, measureA);
    } else if (measureB) {
      row.dimension = measureB.dimension;
      row.baseUnit = measureB.baseUnit;
      row.direction = directionFor(row.label, measureB);
    }
  }

  return [...rows.values()].sort((x, y) => {
    const rank = (row: SpecRow) => (row.comparable ? 0 : row.cells.a && row.cells.b ? 1 : 2);
    return rank(x) - rank(y) || x.category.localeCompare(y.category) || x.label.localeCompare(y.label);
  });
};

export type SpecSummary = {
  total: number;
  comparable: number;
  wins: Record<InsightEntityKey, number>;
  ties: number;
  missing: Record<InsightEntityKey, number>;
};

export const summarizeSpecs = (rows: SpecRow[]): SpecSummary => ({
  total: rows.length,
  comparable: rows.filter((row) => row.comparable).length,
  wins: {
    a: rows.filter((row) => row.winner === "a").length,
    b: rows.filter((row) => row.winner === "b").length,
  },
  ties: rows.filter((row) => row.winner === "tie").length,
  missing: {
    a: rows.filter((row) => !row.cells.a && row.cells.b).length,
    b: rows.filter((row) => !row.cells.b && row.cells.a).length,
  },
});
