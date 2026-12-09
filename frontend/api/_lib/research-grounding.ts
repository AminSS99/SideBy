/** Structural grounding checks. A matching URL establishes provenance, not semantic entailment. */
const normalizeName = (value?: string) => typeof value === "string" ? value.trim().toLowerCase() : "";

export function citationKey(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    return url.href;
  } catch { return null; }
}

type Fact = { entity: string; dimension: string; value: string; citation?: string; confidence: number };
export function groundFacts<T extends Partial<Fact>>(facts: T[], entities: string[], dimensions: string[], sourceUrls: string[]): Array<T & Fact> {
  const entityMap = new Map(entities.map(name => [normalizeName(name), name]));
  const dimensionMap = new Map(dimensions.map(name => [normalizeName(name), name]));
  const sources = new Map(sourceUrls.flatMap(url => { const key = citationKey(url); return key ? [[key, url] as const] : []; }));
  return facts.flatMap(fact => {
    const entity = entityMap.get(normalizeName(fact.entity));
    const dimension = dimensionMap.get(normalizeName(fact.dimension));
    const key = citationKey(fact.citation);
    const citation = key ? sources.get(key) : undefined;
    return entity && dimension && citation && typeof fact.value === "string" && fact.value.trim()
      && typeof fact.confidence === "number" && Number.isFinite(fact.confidence) && fact.confidence >= 0 && fact.confidence <= 1
      ? [{ ...fact, entity, dimension, citation, value: fact.value, confidence: fact.confidence }] : [];
  });
}

const FALLBACK_STOPWORDS = new Set([
  "and",
  "the",
  "for",
  "with",
  "from",
  "that",
  "this",
  "into",
  "over",
  "under",
  "per",
  "vs",
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function fallbackEvidence(markdown: string, dimension: string): string | null {
  const words = dimension
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter((word) => word.length >= 3 && !FALLBACK_STOPWORDS.has(word));
  if (words.length === 0) return null;

  const patterns = words.map((word) => new RegExp(`\\b${escapeRegex(word)}\\b`, "i"));
  return (
    markdown
      .replace(/\s+/g, " ")
      .split(/(?<=[.!?])\s+/)
      .map((sentence) => sentence.trim())
      .find(
        (sentence) =>
          sentence.length > 40 && patterns.some((pattern) => pattern.test(sentence)),
      )
      ?.slice(0, 420) || null
  );
}

export function validateScores<T extends { entity?: string; dimension?: string }>(scores: T[], entities: string[], dimensions: string[], facts: Array<Partial<Fact>>): Array<T & { entity: string; dimension: string }> {
  const entityMap = new Map(entities.map(name => [normalizeName(name), name]));
  const dimensionMap = new Map(dimensions.map(name => [normalizeName(name), name]));
  const seen = new Set<string>();
  const validated = scores.map(score => {
    const entity = entityMap.get(normalizeName(score.entity));
    const dimension = dimensionMap.get(normalizeName(score.dimension));
    const key = JSON.stringify([entity, dimension]);
    if (!entity || !dimension || seen.has(key) || !facts.some(fact => fact.entity === entity && fact.dimension === dimension)) {
      throw new Error('Scoring returned an unknown, duplicate, or unsupported entity/dimension pair.');
    }
    seen.add(key);
    return { ...score, entity, dimension };
  });
  for (const fact of facts) {
    if (entityMap.has(normalizeName(fact.entity)) && dimensionMap.has(normalizeName(fact.dimension)) &&
        !seen.has(JSON.stringify([entityMap.get(normalizeName(fact.entity)), dimensionMap.get(normalizeName(fact.dimension))]))) {
      throw new Error("Scoring omitted an entity/dimension pair supported by evidence.");
    }
  }
  return validated;
}

/** Legacy shared knowledge has no tenant provenance. Reuse only text that the
 * current run can independently find in its own extracted source page. */
export function corroborateReusableFacts<T extends Partial<Fact>>(facts: T[], sources: Array<{ url: string; markdown: string }>): T[] {
  const normalize = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
  const pages = new Map(sources.map(source => [citationKey(source.url), normalize(source.markdown)]));
  return facts.filter(fact => {
    if (typeof fact.value !== "string" || !fact.value.trim()) return false;
    const key = citationKey(fact.citation);
    const page = key ? pages.get(key) : undefined;
    return Boolean(page?.includes(normalize(fact.value)));
  });
}


export function comparableDimensions<T extends { name?: string }>(dimensions: T[], entities: string[], scores: Array<{ entity?: string; dimension?: string }>): T[] {
  return dimensions.filter(dimension => entities.every(entity => scores.some(score => score.entity === entity && score.dimension === dimension.name)));
}
