import { createHash } from "node:crypto";
/**
 * Tavily Search Adapter with Redis caching and source deduplication.
 */
import { JobBudgetExceededError } from "./job-limits.js";
import { redisGet, redisSet } from "./redis.js";
import { logger } from "./log.js";
import { scrubProviderError } from "./sanitize.js";
import { transliterate } from "../../src/lib/text.js";
import {
  extractDomain,
  getComparisonCategoryDefinition,
  type ComparisonCategory,
} from "../../src/lib/comparisonTaxonomy.js";
import { RESEARCH_DEPTH, type ResearchDepth } from "../../src/lib/research.js";

export interface SearchResult {
  title: string;
  url: string;
  content: string;
  score: number;
  rawContent?: string;
}

export interface SearchParams {
  query: string;
  maxResults?: number;
  searchDepth?: "basic" | "advanced";
  includeRawContent?: boolean;
  /** Reserve one actual network attempt, including provider fallback. */
  beforeRequest?: () => void | Promise<void>;
}

const OFFICIAL_DOMAIN_HINTS: Record<string, string[]> = {
  paddle: ["paddle.com", "developer.paddle.com"],
  stripe: ["stripe.com", "docs.stripe.com"],
  supabase: ["supabase.com"],
  firebase: ["firebase.google.com", "cloud.google.com"],
  react: ["react.dev"],
  vue: ["vuejs.org"],
  cursor: ["cursor.com", "docs.cursor.com"],
  windsurf: ["windsurf.com", "docs.windsurf.com"],
  vercel: ["vercel.com"],
  render: ["render.com"],
  chatgpt: ["openai.com", "help.openai.com"],
  openai: ["openai.com", "platform.openai.com"],
  claude: ["anthropic.com", "support.anthropic.com"],
};

function cacheKey(query: string, maxResults: number, depth: string, includeRawContent: boolean): string {
  const identity = JSON.stringify([query.trim().toLowerCase(), maxResults, depth, includeRawContent]);
  return `search:v2:${createHash("sha256").update(identity).digest("hex")}`;
}

async function fetchTavily(params: SearchParams): Promise<SearchResult[]> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("TAVILY_API_KEY not configured.");
  }
  const apiUrl = process.env.TAVILY_API_URL || "https://api.tavily.com/search";

  const maxResults = params.maxResults || 6;
  const depth = params.searchDepth || "basic";

  await params.beforeRequest?.();
  const response = await fetch(apiUrl, {
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query: params.query,
      search_depth: depth,
      max_results: maxResults,
      include_answer: false,
      include_raw_content: params.includeRawContent === true,
      include_images: false,
    }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Tavily search error ${response.status}: ${scrubProviderError(text)}`);
  }

  const data = (await response.json()) as {
    results?: Array<{
      title: string;
      url: string;
      content: string;
      raw_content?: string;
      score: number;
    }>;
  };

  const results: SearchResult[] = (data.results || []).map((r) => ({
    title: r.title,
    url: normalizeUrl(r.url),
    content: r.content.slice(0, 800),
    score: r.score,
    ...(params.includeRawContent === true && r.raw_content
      ? { rawContent: r.raw_content.slice(0, 4000) }
      : {}),
  }));

  return results;
}

const PROVIDER_TIMEOUT_MS = 12_000;

/** Backup provider: Keenable search. Its snippets are excerpts of the page text. Only used when KEENABLE_API_KEY is set. */
async function fetchKeenable(params: SearchParams): Promise<SearchResult[]> {
  const key = process.env.KEENABLE_API_KEY;
  if (!key) throw new Error("KEENABLE_API_KEY not configured.");
  await params.beforeRequest?.();
  const response = await fetch("https://api.keenable.ai/v1/search", {
    method: "POST",
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    headers: { "Content-Type": "application/json", "X-API-Key": key },
    body: JSON.stringify({
      query: params.query,
      max_results: params.maxResults || 6,
      mode: "pro",
      snippet_max_length: params.includeRawContent === true ? 4000 : 800,
    }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Keenable search error ${response.status}: ${text.slice(0, 200)}`);
  }
  const data = (await response.json()) as {
    results?: Array<{ title?: string; url: string; snippet?: string }>;
  };
  return (data.results || []).map((r, index) => {
    const text = r.snippet || "";
    return {
      title: r.title || r.url,
      url: normalizeUrl(r.url),
      content: text.slice(0, 800),
      score: Math.max(0.1, 1 - index * 0.1),
      rawContent: params.includeRawContent === true ? text.slice(0, 4000) : undefined,
    };
  });
}

/** Backup provider: Exa neural search with page text. */
async function fetchExa(params: SearchParams): Promise<SearchResult[]> {
  const key = process.env.EXA_API_KEY;
  if (!key) throw new Error("EXA_API_KEY not configured.");
  await params.beforeRequest?.();
  const response = await fetch("https://api.exa.ai/search", {
    method: "POST",
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    headers: { "Content-Type": "application/json", "x-api-key": key },
    body: JSON.stringify({
      query: params.query,
      numResults: params.maxResults || 6,
      type: "auto",
      contents: { text: { maxCharacters: params.includeRawContent === true ? 4000 : 800 } },
    }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Exa search error ${response.status}: ${text.slice(0, 200)}`);
  }
  const data = (await response.json()) as {
    results?: Array<{ title?: string; url: string; text?: string; score?: number }>;
  };
  return (data.results || []).map((r, index) => ({
    title: r.title || r.url,
    url: normalizeUrl(r.url),
    content: (r.text || "").slice(0, 800),
    score: typeof r.score === "number" ? r.score : Math.max(0.1, 1 - index * 0.1),
    rawContent: params.includeRawContent === true ? (r.text || "").slice(0, 4000) : undefined,
  }));
}

/** Backup provider: TinyFish search (snippets only; no page text). */
async function fetchTinyFish(params: SearchParams): Promise<SearchResult[]> {
  const key = process.env.TINYFISH_API_KEY;
  if (!key) throw new Error("TINYFISH_API_KEY not configured.");
  const url = new URL("https://api.search.tinyfish.ai");
  url.searchParams.set("query", params.query);
  await params.beforeRequest?.();
  const response = await fetch(url, {
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    headers: { "X-API-Key": key },
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`TinyFish search error ${response.status}: ${text.slice(0, 200)}`);
  }
  const data = (await response.json()) as {
    results?: Array<{ title?: string; url: string; snippet?: string; position?: number }>;
  };
  return (data.results || []).slice(0, params.maxResults || 6).map((r, index) => ({
    title: r.title || r.url,
    url: normalizeUrl(r.url),
    content: (r.snippet || "").slice(0, 800),
    score: Math.max(0.1, 1 - (r.position ? r.position - 1 : index) * 0.1),
  }));
}

/** Backup provider: Parallel Search (LLM-ready excerpts). Only used when PARALLEL_API_KEY is set. */
async function fetchParallel(params: SearchParams): Promise<SearchResult[]> {
  const key = process.env.PARALLEL_API_KEY;
  if (!key) throw new Error("PARALLEL_API_KEY not configured.");
  await params.beforeRequest?.();
  const response = await fetch("https://api.parallel.ai/v1/search", {
    method: "POST",
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    headers: { "Content-Type": "application/json", "x-api-key": key },
    body: JSON.stringify({
      objective: params.query,
      search_queries: [params.query],
      max_results: params.maxResults || 6,
    }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Parallel search error ${response.status}: ${text.slice(0, 200)}`);
  }
  const data = (await response.json()) as {
    results?: Array<{ title?: string; url: string; excerpts?: string[] }>;
  };
  return (data.results || []).slice(0, params.maxResults || 6).map((r, index) => {
    const text = (r.excerpts || []).join("\n\n");
    return {
      title: r.title || r.url,
      url: normalizeUrl(r.url),
      content: text.slice(0, 800),
      score: Math.max(0.1, 1 - index * 0.1),
      rawContent: params.includeRawContent === true ? text.slice(0, 4000) : undefined,
    };
  });
}

const PROVIDERS: Array<{ name: string; run: (params: SearchParams) => Promise<SearchResult[]> }> = [
  { name: "tavily", run: fetchTavily },
  { name: "keenable", run: fetchKeenable },
  { name: "exa", run: fetchExa },
  { name: "parallel", run: fetchParallel },
  { name: "tinyfish", run: fetchTinyFish },
];

// After a provider fails, skip it briefly so an outage or exhausted quota does
// not add its timeout to every search in the fan-out.
const PROVIDER_COOLDOWN_MS = 60_000;
const providerCooldownUntil = new Map<string, number>();

/**
 * Searches Tavily first, then Keenable, Exa, Parallel and TinyFish (each if keyed). A provider is only used when
 * the previous one errors, times out, or returns nothing. Results are cached
 * regardless of which provider answered.
 */
export async function searchTavily(params: SearchParams): Promise<SearchResult[]> {
  const maxResults = params.maxResults || 6;
  const depth = params.searchDepth || "basic";
  const cache = cacheKey(params.query, maxResults, depth, params.includeRawContent === true);

  const cached = await redisGet<SearchResult[]>(cache);
  if (cached) {
    logger.debug("Search cache hit", { query: params.query });
    return cached;
  }

  const failures: string[] = [];
  let transient: (typeof PROVIDERS)[number] | null = null;

  const attempt = async (provider: (typeof PROVIDERS)[number]): Promise<SearchResult[] | null> => {
    try {
      const results = (await provider.run(params)).filter((r) => /^https?:\/\//i.test(r.url));
      if (results.length === 0) {
        failures.push(`${provider.name}: no results`);
        return null;
      }
      providerCooldownUntil.delete(provider.name);
      await redisSet(cache, results, 3600);
      if (failures.length > 0) {
        logger.warn("Search served by fallback provider", { provider: provider.name, failures });
      }
      logger.info("Search completed", { provider: provider.name, query: params.query, results: results.length });
      return results;
    } catch (error) {
      if (error instanceof JobBudgetExceededError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${provider.name}: ${message}`);
      if (!/not configured/.test(message)) {
        providerCooldownUntil.set(provider.name, Date.now() + PROVIDER_COOLDOWN_MS);
        if (isTransientSearchError(error)) transient ??= provider;
      }
      return null;
    }
  };

  // Cooling providers go last instead of being skipped, so a single configured
  // provider is still tried after one bad response.
  const cooling = (name: string) => Number((providerCooldownUntil.get(name) || 0) > Date.now());
  for (const provider of [...PROVIDERS].sort((a, b) => cooling(a.name) - cooling(b.name))) {
    const results = await attempt(provider);
    if (results) return results;
  }

  if (transient) {
    await new Promise((resolve) => setTimeout(resolve, SEARCH_RETRY_DELAY_MS));
    const results = await attempt(transient);
    if (results) return results;
  }

  throw new Error(`All search providers failed. ${failures.join(" | ").slice(0, 300)}`);
}

const SEARCH_RETRY_DELAY_MS = 600;

/** Timeouts, dropped connections, throttling and 5xx are worth one more try. */
function isTransientSearchError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "TimeoutError" || error.name === "AbortError") return true;
  return /\b(429|5\d\d)\b|fetch failed|ECONNRESET|ETIMEDOUT|socket hang up/i.test(error.message);
}

export async function searchEntitySources(
  entityName: string,
  context?: string,
  category: ComparisonCategory = "general_research",
  beforeRequest?: () => void | Promise<void>,
  options: {
    depth?: ResearchDepth;
    /** Receives every result the searches returned, before any filtering. */
    onResults?: (results: readonly SearchResult[]) => void;
  } = {},
): Promise<SearchResult[]> {
  const domain = extractDomain(entityName);
  const profile = RESEARCH_DEPTH[options.depth ?? "standard"];
  const queries = buildEntitySearchQueries(entityName, context, category, options.depth);

  const allResults: SearchResult[] = [];
  const seenUrls = new Set<string>();

  const batches = await Promise.all(queries.map(async (q) => {
    try {
      return await searchTavily({ query: q, maxResults: profile.resultsPerQuery, searchDepth: "basic", beforeRequest });
    } catch (e) {
      if (e instanceof JobBudgetExceededError) throw e;
      logger.warn("Search query failed", {
        query: q,
        error: e instanceof Error ? e.message : "unknown",
      });
      return [];
    }
  }));
  // Merge in query order, not completion order: the same research then builds
  // the same prompt, which lets a retry resume where it stopped.
  options.onResults?.(batches.flat());
  for (const r of batches.flat()) {
    if (!seenUrls.has(r.url)) {
      seenUrls.add(r.url);
      allResults.push(r);
    }
  }

  // Brand-new websites are often not indexed yet: still read the homepage.
  if (domain && !allResults.some((result) => hostMatches(result.url, domain))) {
    allResults.push({ title: domain, url: `https://${domain}/`, content: `Homepage of ${domain}.`, score: 0.5 });
  }

  const ranked = allResults.sort((a, b) => sourcePriority(entityName, b, category) - sourcePriority(entityName, a, category));
  const keep = profile.sourcesPerEntity;
  if (category !== "ai_tool") return ranked.slice(0, keep);
  // Reserve coverage for each evaluator and product documentation. One large
  // leaderboard domain must not consume every extraction slot.
  const selected: SearchResult[] = [];
  for (const domain of BENCHMARK_DOMAINS) {
    selected.push(...ranked.filter(result => {
      try { const host = new URL(result.url).hostname; return host === domain || host.endsWith(`.${domain}`); }
      catch { return false; }
    }).slice(0, 2));
  }
  selected.push(...ranked.filter(result => !isPrimaryAiBenchmarkUrl(result.url)).slice(0, 2));
  for (const result of ranked) {
    if (selected.length >= keep) break;
    if (!selected.includes(result)) selected.push(result);
  }
  return selected.slice(0, keep);
}

/**
 * Four queries per entity (AI evaluations get primary coverage). Deep research
 * adds two that look for drawbacks and recent changes.
 */
export function buildEntitySearchQueries(
  entityName: string,
  context?: string,
  category: ComparisonCategory = "general_research",
  depth: ResearchDepth = "standard",
): string[] {
  const queries = buildBaseQueries(entityName, context, category);
  if (depth !== "deep") return queries;
  const quoted = `"${entityName.replace(/["\r\n]/g, " ").trim()}"`;
  const scoped = context?.trim().replace(/[\r\n]/g, " ").slice(0, 200) || "";
  return [
    ...queries,
    `${quoted} ${scoped} limitations drawbacks complaints`.replace(/\s+/g, " "),
    `${quoted} ${scoped} latest changes announcements`.replace(/\s+/g, " "),
  ];
}

function buildBaseQueries(entityName: string, context: string | undefined, category: ComparisonCategory): string[] {
  // A quoted name must remain data, even if a user pasted search operators.
  const quotedEntity = `"${entityName.replace(/["\r\n]/g, " ").trim()}"`;
  const scopedContext = context?.trim().replace(/[\r\n]/g, " ").slice(0, 400) || "";
  if (category === "ai_tool") {
    return [
      `${quotedEntity} site:artificialanalysis.ai intelligence speed pricing benchmarks`,
      `${quotedEntity} site:designarena.ai leaderboard design preference evaluation`,
      `${quotedEntity} site:vals.ai benchmark evaluation results`,
      `${quotedEntity} ${scopedContext} official pricing model card privacy limits`.trim(),
    ];
  }
  const domain = extractDomain(entityName);
  if (domain) {
    return [
      `site:${domain}`,
      `site:${domain} pricing features about`,
      `"${domain}" ${scopedContext} what is it`.trim(),
      `"${domain.split(".")[0]}" ${domain} review OR launch`,
    ];
  }
  const definition = getComparisonCategoryDefinition(category);
  const queryAngles = definition.searchAngles.length > 0
    ? definition.searchAngles.slice(0, 4)
    : ["official information", "pricing details", "review comparison"];
  return queryAngles.map((angle) => `${quotedEntity} ${scopedContext} ${angle}`.trim());
}

const BENCHMARK_DOMAINS = ["artificialanalysis.ai", "designarena.ai", "vals.ai"];

export function isPrimaryAiBenchmarkUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && BENCHMARK_DOMAINS.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function hostMatches(url: string, domain: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return host === domain || host.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}

function sourcePriority(
  entityName: string,
  result: SearchResult,
  category: ComparisonCategory,
): number {
  const normalizedEntity = transliterate(entityName).replace(/[^a-z0-9]+/g, "");
  const hints = OFFICIAL_DOMAIN_HINTS[normalizedEntity] || [];
  const url = result.url.toLowerCase();
  const title = result.title.toLowerCase();
  let priority = result.score;

  if (category === "ai_tool" && isPrimaryAiBenchmarkUrl(result.url)) priority += 7;

  if (hints.some((domain) => url.includes(domain))) priority += 5;
  const entityDomain = extractDomain(entityName);
  if (entityDomain && hostMatches(result.url, entityDomain)) priority += 6;
  if (title.includes(entityName.toLowerCase())) priority += 1;
  if (/\/(docs?|documentation|pricing|features|security|trust|compliance|status)\b/.test(url)) priority += 1.5;
  if (/\.(gov|edu)\b/.test(url)) priority += category === "place" || category === "finance_info" || category === "health_fitness" || category === "politics_policy" ? 3 : 1;
  if (/investor\.gov|sec\.gov|irs\.gov/.test(url)) priority += category === "finance_info" ? 4 : 0;
  if (/nih\.gov|cdc\.gov|who\.int|mayoclinic\.org|health\.harvard\.edu/.test(url)) {
    priority += category === "health_fitness" ? 4 : 0;
  }
  if (/congress\.gov|govtrack\.us|whitehouse\.gov|parliament\.|europarl\./.test(url)) {
    priority += category === "politics_policy" ? 4 : 0;
  }
  if (/stackoverflow\.com|github\.com|developer\.|docs\./.test(url)) {
    priority += category === "software" || category === "developer_tool" || category === "technical_standard" ? 2 : 0;
  }
  if (/reddit\.com|quora\.com/.test(url)) priority -= 0.75;

  if (normalizedEntity === "paddle" && /paddlepaddle|paddle\.readthedocs|drupal/.test(url)) {
    priority -= 5;
  }

  return priority;
}

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    // Remove tracking params
    u.searchParams.delete("utm_source");
    u.searchParams.delete("utm_medium");
    u.searchParams.delete("utm_campaign");
    u.searchParams.delete("ref");
    return u.toString();
  } catch {
    return url;
  }
}
