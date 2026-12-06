/**
 * Structural input types for the deterministic insights engine.
 *
 * They are deliberately looser than the UI `ComparisonData` and the API
 * `ComparisonResult` so both satisfy them without casts. Every number this
 * engine produces is derived from those cited records — the engine never
 * invents a value, a price, or a citation. Anything it cannot derive is
 * reported as unavailable rather than guessed.
 */
export type InsightEntityKey = "a" | "b";

export type InsightFact = {
  entity: string;
  label: string;
  value: string;
  source?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  confidence?: number;
  freshness?: string;
};

export type InsightCategory = {
  name: string;
  winner: string;
  verdict?: string;
  facts: InsightFact[];
};

export type InsightSource = {
  title: string;
  url: string;
  reliability?: string;
  sourceType?: string;
  fetchedAt?: string;
  confidence?: number;
  summary?: string;
};

export type InsightDimension = { subject: string; a: number; b: number; fullMark?: number };

export type InsightVerdict = {
  bestOverall?: string;
  bestValue?: string;
  summary?: string;
  [segment: string]: string | undefined;
};

export type InsightResult = {
  query?: string;
  entities: Record<InsightEntityKey, { name: string }>;
  categories: InsightCategory[];
  sources: InsightSource[];
  dimensions?: InsightDimension[];
  verdict?: InsightVerdict;
  contradictions?: string[];
  updatedAt?: string;
};

/** A citation attached to a derived insight so every claim stays traceable. */
export type Evidence = {
  entity: string;
  label: string;
  value: string;
  sourceUrl: string | null;
  sourceTitle: string | null;
  confidence: number | null;
};

export const ENTITY_KEYS: readonly InsightEntityKey[] = ["a", "b"] as const;

export const isEntityKey = (value: unknown): value is InsightEntityKey => value === "a" || value === "b";

export const otherEntity = (key: InsightEntityKey): InsightEntityKey => (key === "a" ? "b" : "a");

export const isRetrievableUrl = (url: string | null | undefined): url is string => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
};

export const toEvidence = (fact: InsightFact): Evidence => ({
  entity: fact.entity,
  label: fact.label,
  value: fact.value,
  sourceUrl: isRetrievableUrl(fact.sourceUrl) ? fact.sourceUrl : null,
  sourceTitle: fact.sourceTitle?.trim() || fact.source?.trim() || null,
  confidence: typeof fact.confidence === "number" && Number.isFinite(fact.confidence) ? fact.confidence : null,
});

/** Every fact in the record, flattened, with its category attached. */
export const allFacts = (result: Pick<InsightResult, "categories">): Array<InsightFact & { category: string }> =>
  (result.categories ?? []).flatMap((category) =>
    (category.facts ?? []).map((fact) => ({ ...fact, category: category.name })),
  );

export const normalizeLabel = (label: string): string =>
  label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9а-яёəğıöüşç]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export const round = (value: number, digits = 1): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};
