/**
 * Shared evidence and citation normalization utilities.
 *
 * Used across the API pipeline (job-engine, sideby, followup-engine, by-slug)
 * and frontend rendering layers to enforce:
 * 1. Strict HTTP(S) citation validation (never linking to "#" or cross-attributing
 *    an uncited claim to another option's source).
 * 2. Separation of missing-evidence statements ("No specific facts ... were found")
 *    from actual evidence claims so missing evidence never counts as support or
 *    helps an option win a criterion.
 */

export const NO_CITATION_LABEL = "No citation recorded";

export interface SourceCandidate {
  id?: string | null;
  url: string;
  title?: string | null;
  summary?: string | null;
  content?: string | null;
  entityName?: string | null;
}

export interface NormalizedSourceAttribution {
  sourceId: string | null;
  sourceUrl: string;
  sourceTitle: string;
  sourceLabel: string;
  hasCitation: boolean;
}

/**
 * Returns true only for valid absolute HTTP(S) URLs with a non-empty hostname.
 */
export function isValidHttpUrl(urlStr?: string | null): boolean {
  if (!urlStr || typeof urlStr !== "string") return false;
  const trimmed = urlStr.trim();
  if (!trimmed || trimmed === "#") return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0 &&
      parsed.hostname.includes(".")
    );
  } catch {
    return false;
  }
}

/**
 * Extracts the first HTTP(S) URL embedded inside an arbitrary string (e.g. markdown or LLM citation string).
 */
export function extractHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (isValidHttpUrl(trimmed)) return trimmed;
  const match = trimmed.match(/https?:\/\/[^\s)>\]"']+/i);
  if (match && isValidHttpUrl(match[0])) {
    return match[0].replace(/[.,;!?]+$/, "");
  }
  return null;
}

const MISSING_EVIDENCE_PATTERNS: RegExp[] = [
  /\bno\s+(?:specific\s+|concrete\s+|relevant\s+|direct\s+|verified\s+|documented\s+|sourced\s+|explicit\s+|clear\s+)?(?:facts?|evidence|information|data|details|claims|mentions|benchmarks?|metrics?|pricing|documentation|support|findings?)\b[\s\S]*?\b(?:found|available|provided|extracted|documented|recorded|mentioned|specified|stated|reported|included|present|located)\b/i,
  /\b(?:not\s+(?:specified|mentioned|documented|provided|available|stated|found|reported|addressed|covered)|none\s+(?:found|provided|specified|mentioned|available))\b[\s\S]*?\b(?:in\s+(?:the\s+)?(?:provided|retrieved|crawled|available)?\s*sources?|for\s+this\s+(?:category|dimension|criterion|entity|option))\b/i,
  /^(?:no\s+(?:specific\s+|concrete\s+)?(?:facts?|evidence|information|data|details|claims)|not\s+(?:specified|mentioned|documented|provided|available)|n\/a|none\s+found|insufficient\s+evidence|no\s+value\s+extracted)\.?$/i,
  /\bsources?\s+(?:do\s+not|don't|did\s+not|didn't)\s+(?:mention|specify|provide|contain|include|document|state)\s+(?:any\s+)?(?:specific\s+|concrete\s+)?(?:facts?|information|details|data|evidence)\b/i,
];

/**
 * Detects LLM placeholder statements indicating that no facts/evidence were found in the sources,
 * so they are never counted as supporting facts or used to award a category win.
 */
export function isMissingEvidenceStatement(value?: string | null): boolean {
  if (!value || typeof value !== "string") return true;
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized) return true;
  return MISSING_EVIDENCE_PATTERNS.some((pattern) => pattern.test(normalized));
}

function normalizeUrlForMatch(urlStr: string): string {
  try {
    const parsed = new URL(urlStr.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const path = parsed.pathname.replace(/\/+$/, "") || "/";
    return `${host}${path}${parsed.search}`;
  } catch {
    return urlStr.trim().toLowerCase().replace(/\/+$/, "");
  }
}

/**
 * Resolves a fact's citation against the comparison's crawled sources.
 *
 * Rules:
 * - Never falls back to `sources[0]` when `rawCitation` is empty or unmatched.
 * - Never attributes an entity's claim to a source that exclusively belongs to the opposing entity.
 * - If no recorded citation exists (`rawCitation` is empty, `"#"`, `"Web sources"`, `"Source"`, etc.),
 *   returns `hasCitation: false`, `sourceUrl: ""`, and `sourceLabel: "No citation recorded"`.
 */
export function resolveFactSourceAttribution(params: {
  rawCitation?: string | null;
  rawSourceUrl?: string | null;
  rawSourceTitle?: string | null;
  rawSourceLabel?: string | null;
  entityName?: string | null;
  otherEntityName?: string | null;
  sources?: readonly SourceCandidate[];
}): NormalizedSourceAttribution {
  const {
    rawCitation,
    rawSourceUrl,
    rawSourceTitle,
    rawSourceLabel,
    entityName,
    otherEntityName,
    sources = [],
  } = params;

  const validSources = sources.filter((s) => isValidHttpUrl(s.url));

  // Helper to check if a source belongs to the opposing entity
  const isOpposingEntitySource = (source: SourceCandidate): boolean => {
    if (!entityName || !otherEntityName) return false;
    const ownNeedle = entityName.trim().toLowerCase();
    const otherNeedle = otherEntityName.trim().toLowerCase();
    if (!ownNeedle || !otherNeedle || ownNeedle === otherNeedle) return false;

    if (source.entityName) {
      const srcEntity = source.entityName.trim().toLowerCase();
      if (srcEntity === otherNeedle && srcEntity !== ownNeedle) return true;
    }

    const haystack = `${source.url} ${source.title || ""}`.toLowerCase();
    const mentionsOther = haystack.includes(otherNeedle);
    const mentionsOwn = haystack.includes(ownNeedle);
    return mentionsOther && !mentionsOwn;
  };

  // 1. Check explicit HTTP(S) URL in rawCitation or rawSourceUrl
  const candidateUrl = extractHttpUrl(rawCitation) || extractHttpUrl(rawSourceUrl);
  if (candidateUrl) {
    const normCandidate = normalizeUrlForMatch(candidateUrl);
    const exactMatch =
      validSources.find((s) => normalizeUrlForMatch(s.url) === normCandidate) ||
      validSources.find(
        (s) =>
          candidateUrl.includes(s.url) ||
          s.url.includes(candidateUrl),
      );

    if (
      isOpposingEntitySource({
        url: exactMatch?.url || candidateUrl,
        title: exactMatch?.title || rawSourceTitle || rawSourceLabel,
        entityName: exactMatch?.entityName,
      })
    ) {
      return {
        sourceId: null,
        sourceUrl: "",
        sourceTitle: NO_CITATION_LABEL,
        sourceLabel: NO_CITATION_LABEL,
        hasCitation: false,
      };
    }

    if (exactMatch) {
      const cleanTitle =
        exactMatch.title?.trim() ||
        cleanSourceLabel(rawSourceTitle) ||
        cleanSourceLabel(rawSourceLabel) ||
        hostnameLabel(exactMatch.url);
      return {
        sourceId: exactMatch.id ?? null,
        sourceUrl: exactMatch.url.trim(),
        sourceTitle: cleanTitle,
        sourceLabel: cleanTitle,
        hasCitation: true,
      };
    }

    const fallbackTitle =
      cleanSourceLabel(rawSourceTitle) ||
      cleanSourceLabel(rawSourceLabel) ||
      hostnameLabel(candidateUrl);
    return {
      sourceId: null,
      sourceUrl: candidateUrl,
      sourceTitle: fallbackTitle,
      sourceLabel: fallbackTitle,
      hasCitation: true,
    };
  }

  // 2. If rawCitation or rawSourceLabel names a specific non-generic source title, try matching by title
  const citationText =
    cleanSourceLabel(rawCitation) ||
    cleanSourceLabel(rawSourceTitle) ||
    cleanSourceLabel(rawSourceLabel);

  if (citationText) {
    const lowerCitation = citationText.toLowerCase();
    const titleMatch = validSources.find((s) => {
      if (isOpposingEntitySource(s)) return false;
      const sTitle = (s.title || "").trim().toLowerCase();
      if (!sTitle) return false;
      return sTitle === lowerCitation || sTitle.includes(lowerCitation) || lowerCitation.includes(sTitle);
    });

    if (titleMatch) {
      const cleanTitle = titleMatch.title?.trim() || citationText;
      return {
        sourceId: titleMatch.id ?? null,
        sourceUrl: titleMatch.url.trim(),
        sourceTitle: cleanTitle,
        sourceLabel: cleanTitle,
        hasCitation: true,
      };
    }
  }

  // 3. No valid citation recorded
  return {
    sourceId: null,
    sourceUrl: "",
    sourceTitle: NO_CITATION_LABEL,
    sourceLabel: NO_CITATION_LABEL,
    hasCitation: false,
  };
}

const GENERIC_SOURCE_LABELS = new Set([
  "#",
  "web source",
  "web sources",
  "source",
  "sources",
  "cited source",
  "retrieved source",
  "attributed source record",
  "no citation recorded",
  "n/a",
  "none",
  "unknown",
]);

function cleanSourceLabel(label?: string | null): string | null {
  if (!label || typeof label !== "string") return null;
  const trimmed = label.trim();
  if (!trimmed) return null;
  if (GENERIC_SOURCE_LABELS.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

function hostnameLabel(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./, "");
  } catch {
    return "Cited source";
  }
}

export type CategoryEvidenceStatus = "sufficient" | "insufficient-a" | "insufficient-b" | "insufficient-both";

export function getCategoryEvidenceStatus(facts: ReadonlyArray<{ entity: "a" | "b"; value: string }>): {
  status: CategoryEvidenceStatus;
  validFactsA: number;
  validFactsB: number;
  isSufficient: boolean;
} {
  let validFactsA = 0;
  let validFactsB = 0;
  for (const fact of facts) {
    if (isMissingEvidenceStatement(fact.value)) continue;
    if (fact.entity === "a") validFactsA += 1;
    else if (fact.entity === "b") validFactsB += 1;
  }

  if (validFactsA === 0 && validFactsB === 0) {
    return { status: "insufficient-both", validFactsA, validFactsB, isSufficient: false };
  }
  if (validFactsA === 0) {
    return { status: "insufficient-a", validFactsA, validFactsB, isSufficient: false };
  }
  if (validFactsB === 0) {
    return { status: "insufficient-b", validFactsA, validFactsB, isSufficient: false };
  }
  return { status: "sufficient", validFactsA, validFactsB, isSufficient: true };
}

/**
 * Normalizes a ComparisonResult / ComparisonData payload on read or build:
 * - Removes placeholder "No specific facts ... were found" statements so they never count as facts.
 * - Normalizes each fact's citation (`source`, `sourceUrl`, `sourceTitle`) so missing citations
 *   have `sourceUrl: ""` and `source: "No citation recorded"` (never `"#"`).
 * - Prevents categories where either option has 0 valid facts from declaring an option the winner
 *   (`winner: "tie"`, with a clear insufficient-evidence note in `verdict`).
 */
export function normalizeComparisonResultData<
  T extends {
    entities?: { a?: { name?: string }; b?: { name?: string } };
    categories?: Array<{
      name: string;
      winner: "a" | "b" | "tie";
      verdict: string;
      facts: Array<{
        entity: "a" | "b";
        label: string;
        value: string;
        source: string;
        sourceUrl: string;
        sourceTitle: string;
        confidence: number;
        freshness: "Fresh" | "Monitor" | "Stable";
        changed?: boolean;
        previousValue?: string;
      }>;
    }>;
    sources?: Array<{
      title: string;
      url: string;
      summary?: string;
    }>;
  },
>(result: T): T {
  if (!result || typeof result !== "object" || !Array.isArray(result.categories)) {
    return result;
  }

  const nameA = result.entities?.a?.name || "Option A";
  const nameB = result.entities?.b?.name || "Option B";
  const sources: SourceCandidate[] = Array.isArray(result.sources) ? result.sources : [];

  const normalizedCategories = result.categories.map((category) => {
    const rawFacts = Array.isArray(category.facts) ? category.facts : [];

    // Filter out "no facts found" placeholder statements and normalize citations
    const validFacts = rawFacts
      .filter((fact) => !isMissingEvidenceStatement(fact.value))
      .map((fact) => {
        const isEntityA = fact.entity === "a";
        const attribution = resolveFactSourceAttribution({
          rawCitation: fact.sourceUrl,
          rawSourceUrl: fact.sourceUrl,
          rawSourceTitle: fact.sourceTitle,
          rawSourceLabel: fact.source,
          entityName: isEntityA ? nameA : nameB,
          otherEntityName: isEntityA ? nameB : nameA,
          sources,
        });

        return {
          ...fact,
          source: attribution.sourceLabel,
          sourceUrl: attribution.sourceUrl,
          sourceTitle: attribution.sourceTitle,
        };
      });

    const evidenceStatus = getCategoryEvidenceStatus(validFacts);
    if (!evidenceStatus.isSufficient) {
      const missingDetail =
        evidenceStatus.status === "insufficient-both"
          ? `Insufficient evidence: no source-backed claims were found for ${nameA} or ${nameB} in ${category.name}.`
          : evidenceStatus.status === "insufficient-a"
            ? `Insufficient evidence to rank reliably: ${nameA} has no source-backed claims in ${category.name} (${nameB} has ${evidenceStatus.validFactsB}).`
            : `Insufficient evidence to rank reliably: ${nameB} has no source-backed claims in ${category.name} (${nameA} has ${evidenceStatus.validFactsA}).`;

      return {
        ...category,
        winner: "tie" as const,
        verdict: missingDetail,
        facts: validFacts,
      };
    }

    return {
      ...category,
      facts: validFacts,
    };
  });

  return {
    ...result,
    categories: normalizedCategories,
  };
}
