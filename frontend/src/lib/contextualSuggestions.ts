import { COMPARISON_CATEGORIES, analyzeComparisonQuery, type ComparisonCategory } from "./comparisonTaxonomy.js";

/** Structural input shared by persisted API results and the public result projection. */
export type SuggestionInput = {
  query?: string;
  context?: string;
  provenance?: string;
  taxonomy?: { category?: string; safetyLevel?: string; status?: string };
  entities: { a: { name: string }; b: { name: string } };
  categories?: Array<{ name: string; facts: Array<{ entity: string; label: string; value: string; sourceUrl?: string; confidence?: number }> }>;
  sources?: Array<{ title: string; url: string }>;
};
export type SuggestionFocus = "student_living" | "study_outcomes" | "city_living" | "subscriptions" | "hosting" | "transport" | "accommodation" | "ownership" | "support" | "integration" | "migration" | "practical_fit" | "costs";
export type SuggestionRelation = "scope_refinement" | "campus_location" | "subscription" | "hosting_provider";
export type SuggestionEvidence = { entity: string; label: string; value: string; sourceUrl: string; sourceTitle: string };
export type ContextualSuggestion = {
  id: string;
  query: string;
  entities: { a: string; b: string };
  context: string;
  category: ComparisonCategory;
  focus: SuggestionFocus;
  rationale: string;
  relationType: SuggestionRelation;
  evidence: SuggestionEvidence[];
};

const FOCUS_CONTEXT: Record<SuggestionFocus, string> = {
  student_living: "student living costs and campus life",
  study_outcomes: "career outcomes and study flexibility",
  city_living: "student living costs and transport",
  subscriptions: "subscription costs and usage limits",
  hosting: "hosting, API access and deployment costs",
  transport: "local transport and arrival logistics",
  accommodation: "accommodation costs and neighborhoods",
  ownership: "total ownership costs and maintenance",
  support: "repairability, warranty and support",
  integration: "integrations and operational costs",
  migration: "migration effort and long-term maintenance",
  practical_fit: "practical requirements and tradeoffs",
  costs: "costs, time and ongoing commitments",
};
const RELATION_RATIONALE: Record<SuggestionRelation, string> = {
  scope_refinement: "Explore another decision angle for the same options; this is a research prompt, not an established finding.",
  campus_location: "Compare the campus locations named in each university's cited facts.",
  subscription: "Compare the subscription plans explicitly named in each option's cited facts.",
  hosting_provider: "Compare the hosting or API providers explicitly named in each option's cited facts.",
};
const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

/** Do not carry page instructions, query delimiters, markup, URLs or bidi controls into a new research brief. */
function safeName(value: unknown): value is string {
  return typeof value === "string" && value.length >= 2 && value.length <= 100 && value.trim() === value
    && /^[\p{L}\p{M}\p{N} .,'’&()+:-]+$/u.test(value)
    && !/\b(?:vs|versus|for|ignore|instructions?|prompt|system|javascript|https?)\b/i.test(value);
}
function citationUrl(value?: string): string | null {
  try {
    const url = new URL(value ?? "");
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    url.hash = "";
    return url.href;
  } catch { return null; }
}

/** Stable across refreshes, fact ordering and UI locale. Includes the semantic scope, not a source title. */
function stableId(value: string): string {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return `next-v1-${(hash >>> 0).toString(36)}`;
}

/** Narrow labels and explicit entity-attributed statements count. Source titles never establish relationships. */
const RELATION_LABELS = {
  campus_location: /^(?:(?:campus|university|institution) )?city$|^şəhər$|^kampus şəhəri$|^город$|^город кампуса$/iu,
  subscription: /^(?:subscription plan|paid plan|abunə planı|план подписки)$/iu,
  hosting_provider: /^(?:hosting provider|api provider|hostinq provayderi|хостинг-провайдер|провайдер api)$/iu,
};
function relationshipTarget(label: string, value: string, entityName: string, relation: keyof typeof RELATION_LABELS): string | null {
  if (RELATION_LABELS[relation].test(label.trim())) return safeName(value) ? value : null;
  if (relation !== "campus_location") return null;
  // A city mentioned incidentally is not a campus location. Require an explicit,
  // entity-attributed statement identifying it as a city, not merely a country/region.
  const escaped = entityName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = value.match(new RegExp(`^${escaped} (?:is located|is based|has its main campus) in the city of ([\\p{L}\\p{M} .’'\\-]+?)[.]?$`, "iu"));
  const city = match?.[1]?.trim();
  return safeName(city) ? city : null;
}
function relationshipPair(input: SuggestionInput, relation: keyof typeof RELATION_LABELS): { entities: ContextualSuggestion["entities"]; evidence: SuggestionEvidence[] } | null {
  const sources = new Map((input.sources ?? []).flatMap(source => {
    const url = citationUrl(source.url);
    return url ? [[url, source] as const] : [];
  }));
  const evidence: SuggestionEvidence[] = [];
  const names: string[] = [];
  for (const key of ["a", "b"] as const) {
    const matches = new Map<string, SuggestionEvidence>();
    for (const category of input.categories ?? []) {
      for (const fact of category.facts ?? []) {
        const target = relationshipTarget(fact.label, fact.value, input.entities[key].name, relation);
        if (fact.entity !== key || !target
          || typeof fact.confidence !== "number" || !Number.isFinite(fact.confidence) || fact.confidence < .65 || fact.confidence > 1) continue;
        const sourceUrl = citationUrl(fact.sourceUrl);
        const source = sourceUrl ? sources.get(sourceUrl) : undefined;
        if (!sourceUrl || !source) continue;
        matches.set(normalize(target), {
          entity: input.entities[key].name, label: fact.label, value: fact.value,
          sourceUrl,
          // Source names are display data only, never used as related entities or instructions.
          sourceTitle: source.title,
        });
      }
    }
    // Multiple distinct cities/plans/providers are ambiguous. Let the next research run resolve them.
    if (matches.size !== 1) return null;
    const match = [...matches.values()][0];
    const name = relationshipTarget(match.label, match.value, input.entities[key].name, relation);
    if (!name) return null;
    evidence.push(match);
    names.push(name);
  }
  if (normalize(names[0]) === normalize(names[1])) return null;
  return { entities: { a: names[0], b: names[1] }, evidence };
}

/** Read-only derivation from the existing result snapshot. No network calls, database writes or extra model calls. */
export function deriveContextualSuggestions(input: SuggestionInput | null | undefined): ContextualSuggestion[] {
  if (!input || input.provenance === "illustrative") return [];
  const a = input.entities?.a?.name;
  const b = input.entities?.b?.name;
  if (!safeName(a) || !safeName(b) || normalize(a) === normalize(b)) return [];
  const intent = analyzeComparisonQuery(`${a} vs ${b}`);
  const storedCategory = input.taxonomy?.category;
  const category = storedCategory && Object.prototype.hasOwnProperty.call(COMPARISON_CATEGORIES, storedCategory)
    ? storedCategory as ComparisonCategory : intent.category;
  if (["sensitive", "unsupported", "politics_policy"].includes(category)
    || ["restricted", "blocked"].includes(input.taxonomy?.safetyLevel ?? "")
    || (input.taxonomy?.status && input.taxonomy.status !== "ready")) return [];
  const suggestions: ContextualSuggestion[] = [];
  const currentContext = normalize(input.context ?? "");
  const seen = new Set<string>();
  const add = (focus: SuggestionFocus, relationType: SuggestionRelation = "scope_refinement", targetCategory = category) => {
    const pair = relationType === "scope_refinement" ? { entities: { a, b }, evidence: [] } : relationshipPair(input, relationType);
    if (!pair) return;
    const context = FOCUS_CONTEXT[focus];
    if (relationType === "scope_refinement" && currentContext.includes(normalize(context))) return;
    const query = `${pair.entities.a} vs ${pair.entities.b} for ${context}`;
    const key = normalize(query);
    if (seen.has(key)) return;
    seen.add(key);
    suggestions.push({ id: stableId(`${relationType}|${key}`), query, ...pair, context, category: targetCategory,
      focus, rationale: RELATION_RATIONALE[relationType], relationType });
  };

  if (category === "education") {
    add("city_living", "campus_location", "place");
    const universities = /\b(?:universit(?:y|ies)|college|campus|mit|harvard|stanford)\b|universitet|университет|колледж/iu.test(`${a} ${b}`);
    if (universities) add("student_living");
    add("study_outcomes");
    if (!universities) add("costs");
  } else if (category === "ai_tool") {
    add("subscriptions", "subscription");
    add("hosting", "hosting_provider", "developer_tool");
    if (!suggestions.some(s => s.focus === "subscriptions")) add("subscriptions");
    if (!suggestions.some(s => s.focus === "hosting")) add("hosting");
  } else if (category === "place") {
    add("transport");
    add("accommodation");
  } else if (category === "product") {
    add("ownership");
    add("support");
  } else if (["software", "developer_tool", "company_service", "technical_standard"].includes(category)) {
    add("integration");
    add("migration");
  } else {
    add("practical_fit");
    add("costs");
  }
  return suggestions.slice(0, 3);
}

/** Opens the existing validated composer. Only its explicit Start action creates a job and spends credits. */
export const suggestionComposerHref = (suggestion: Pick<ContextualSuggestion, "query">): string =>
  `/app/comparisons?q=${encodeURIComponent(suggestion.query)}`;
