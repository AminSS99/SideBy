/**
 * Source credibility scoring.
 *
 * A transparent, rule-based score (0-100) per source: the publisher tier is
 * inferred from the domain, then adjusted for transport security, retrieval
 * age, the pipeline's own extraction confidence, and how often the source is
 * independently corroborated. Every adjustment is returned as a signal so the
 * UI can show exactly why a source scored the way it did. It is a heuristic
 * about the publisher, not a guarantee that any single claim is correct.
 */
import { clamp, round, type InsightSource } from "./types.js";
import { normalizeEntityName } from "./entity-match.js";

export type CredibilityTier =
  | "government"
  | "academic"
  | "standards"
  | "official"
  | "documentation"
  | "reference"
  | "expert_review"
  | "news"
  | "community"
  | "unknown";

export const TIER_BASE: Record<CredibilityTier, number> = {
  government: 92,
  academic: 90,
  standards: 90,
  official: 86,
  documentation: 82,
  reference: 70,
  expert_review: 74,
  news: 70,
  community: 42,
  unknown: 55,
};

const STANDARDS = ["iso.org", "w3.org", "ietf.org", "who.int", "oecd.org", "worldbank.org", "imf.org", "un.org", "europa.eu", "iea.org", "unesco.org", "nist.gov", "ecma-international.org", "whatwg.org"];
const ACADEMIC = ["arxiv.org", "nature.com", "science.org", "sciencedirect.com", "springer.com", "link.springer.com", "ieee.org", "acm.org", "ncbi.nlm.nih.gov", "pubmed.ncbi.nlm.nih.gov", "jstor.org", "researchgate.net", "ssrn.com", "thelancet.com", "nejm.org", "plos.org", "cell.com"];
const REFERENCE = ["wikipedia.org", "britannica.com", "wikidata.org", "statista.com", "ourworldindata.org", "data.worldbank.org"];
const EXPERT_REVIEW = ["rtings.com", "gsmarena.com", "notebookcheck.net", "anandtech.com", "tomshardware.com", "arstechnica.com", "consumerreports.org", "pcmag.com", "techradar.com", "cnet.com", "theverge.com", "wired.com", "engadget.com", "dxomark.com", "g2.com", "capterra.com", "trustradius.com", "edmunds.com", "caranddriver.com", "motortrend.com", "kbb.com", "euroncap.com", "iihs.org", "versus.com", "nanoreview.net", "techpowerup.com", "phoronix.com", "stateofjs.com", "insights.stackoverflow.com", "survey.stackoverflow.co", "npmtrends.com", "bundlephobia.com"];
const NEWS = ["reuters.com", "apnews.com", "bloomberg.com", "ft.com", "wsj.com", "nytimes.com", "bbc.com", "bbc.co.uk", "theguardian.com", "economist.com", "cnbc.com", "forbes.com", "techcrunch.com", "axios.com", "zdnet.com", "venturebeat.com", "infoq.com"];
const COMMUNITY = ["reddit.com", "quora.com", "medium.com", "dev.to", "hashnode.dev", "youtube.com", "youtu.be", "x.com", "twitter.com", "facebook.com", "tiktok.com", "instagram.com", "linkedin.com", "substack.com", "blogspot.com", "wordpress.com", "tumblr.com", "pinterest.com", "news.ycombinator.com"];
const QA_COMMUNITY = ["stackoverflow.com", "stackexchange.com", "superuser.com", "serverfault.com"];
const CODE_HOSTS = ["github.com", "gitlab.com", "bitbucket.org", "npmjs.com", "pypi.org", "crates.io", "pkg.go.dev", "packagist.org", "rubygems.org", "nuget.org", "readthedocs.io", "mvnrepository.com"];
const INDEPENDENT_AI_EVALUATORS = ["artificialanalysis.ai", "designarena.ai", "vals.ai"];

// Product names often omit the manufacturer's name. Keep this curated and
// explicit: a similar-looking third-party domain is never an official source.
const PRODUCT_VENDORS: Array<{ name: RegExp; domains: string[] }> = [
  { name: /^(?:apple )?(?:iphone|ipad|macbook|imac|mac mini|mac studio|airpods|apple watch)\b/, domains: ["apple.com"] },
  { name: /^(?:google )?(?:pixel|gemini)\b/, domains: ["google.com", "google.dev", "deepmind.google"] },
  { name: /^(?:openai )?(?:chatgpt|gpt[ -]?\d|o[134](?:\b|[ -]))/, domains: ["openai.com"] },
  { name: /^(?:anthropic )?claude\b/, domains: ["anthropic.com", "claude.com", "claude.ai"] },
  { name: /^(?:samsung )?galaxy\b/, domains: ["samsung.com"] },
  { name: /^deepseek(?:\b|[ -])/, domains: ["deepseek.com"] },
];

const endsWithDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
const matchesAny = (host: string, list: string[]) => list.some((domain) => endsWithDomain(host, domain));

export const hostnameOf = (url: string): string | null => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
};

/** Registrable-ish root ("docs.python.org" → "python.org"); good enough for independence checks. */
export const rootDomainOf = (host: string): string => {
  const parts = host.split(".");
  if (parts.length <= 2) return host;
  const secondLevel = parts[parts.length - 2];
  const multiPartTld = ["co", "com", "ac", "gov", "org", "net", "edu"].includes(secondLevel) && parts[parts.length - 1].length === 2;
  return parts.slice(multiPartTld ? -3 : -2).join(".");
};

const GENERIC_MODEL_WORDS = new Set(["pro", "max", "air", "mini", "plus", "ultra", "lite", "the", "and", "for", "new", "one", "app", "web", "cloud", "edition", "series", "model", "version", "plan", "free", "home", "studio"]);

const entityTokens = (entityNames: string[]) =>
  entityNames
    .flatMap((name) => normalizeEntityName(name).split(" "))
    .filter((token) => token.length >= 3 && !/\d/.test(token) && !GENERIC_MODEL_WORDS.has(token));

export const classifyDomain = (host: string, entityNames: string[] = []): CredibilityTier => {
  if (/(^|\.)gov(\.[a-z]{2})?$|(^|\.)mil$|(^|\.)gouv\.[a-z]{2}$|(^|\.)gc\.ca$|(^|\.)gob\.[a-z]{2}$/.test(host)) return "government";
  if (matchesAny(host, STANDARDS)) return "standards";
  if (/(^|\.)edu(\.[a-z]{2})?$|(^|\.)ac\.[a-z]{2}$/.test(host) || matchesAny(host, ACADEMIC)) return "academic";
  if (matchesAny(host, INDEPENDENT_AI_EVALUATORS)) return "expert_review";
  const root = rootDomainOf(host);
  const rootLabel = root.split(".")[0];
  const tokens = entityTokens(entityNames.filter(name => !PRODUCT_VENDORS.some(vendor => vendor.name.test(normalizeEntityName(name)))));
  const mappedVendors = PRODUCT_VENDORS.filter(vendor => entityNames.some(name => vendor.name.test(normalizeEntityName(name))));
  const knownVendor = mappedVendors.some(vendor => matchesAny(host, vendor.domains));
  const isVendor = knownVendor || tokens.some(token => rootLabel === token);
  if (isVendor) return /^(docs|developer|developers|dev|api|learn|support|help)\./.test(host) ? "documentation" : "official";
  if (/^(docs|developer|developers|learn)\./.test(host) || matchesAny(host, CODE_HOSTS)) return "documentation";
  if (matchesAny(host, REFERENCE)) return "reference";
  if (matchesAny(host, EXPERT_REVIEW)) return "expert_review";
  if (matchesAny(host, NEWS)) return "news";
  if (matchesAny(host, QA_COMMUNITY)) return "community";
  if (matchesAny(host, COMMUNITY) || /^(forum|forums|community|discuss|answers)\./.test(host)) return "community";
  return "unknown";
};

export type SourceCredibility = {
  url: string;
  title: string;
  domain: string | null;
  tier: CredibilityTier;
  score: number;
  band: "high" | "medium" | "low";
  signals: Array<{ code: string; delta: number }>;
};

export type CredibilityOptions = {
  entityNames?: string[];
  /** How many other independent domains corroborate facts cited to this source. */
  corroborations?: Record<string, number>;
  now?: Date;
};

export const scoreSource = (source: InsightSource, options: CredibilityOptions = {}): SourceCredibility => {
  const host = hostnameOf(source.url);
  const signals: SourceCredibility["signals"] = [];
  if (!host) {
    return { url: source.url, title: source.title, domain: null, tier: "unknown", score: 20, band: "low", signals: [{ code: "no_retrievable_url", delta: -35 }] };
  }
  const tier = classifyDomain(host, options.entityNames ?? []);
  let score = TIER_BASE[tier];
  if (host === "stackoverflow.com" || endsWithDomain(host, "stackexchange.com")) {
    score += 10;
    signals.push({ code: "moderated_qa", delta: 10 });
  }
  if (source.url.startsWith("http://")) {
    score -= 8;
    signals.push({ code: "insecure_transport", delta: -8 });
  }
  const fetched = source.fetchedAt ? Date.parse(source.fetchedAt) : Number.NaN;
  if (Number.isFinite(fetched)) {
    const ageDays = ((options.now ?? new Date()).getTime() - fetched) / 86_400_000;
    if (ageDays > 730) {
      score -= 15;
      signals.push({ code: "retrieved_over_2y", delta: -15 });
    } else if (ageDays > 365) {
      score -= 8;
      signals.push({ code: "retrieved_over_1y", delta: -8 });
    }
  }
  if (typeof source.confidence === "number" && Number.isFinite(source.confidence)) {
    const delta = Math.round((clamp(source.confidence, 0, 1) - 0.7) * 20);
    if (delta !== 0) {
      score += delta;
      signals.push({ code: delta > 0 ? "strong_extraction" : "weak_extraction", delta });
    }
  }
  const corroborated = options.corroborations?.[source.url] ?? 0;
  if (corroborated > 0) {
    const delta = Math.min(8, corroborated * 3);
    score += delta;
    signals.push({ code: "independently_corroborated", delta });
  }
  const finalScore = Math.round(clamp(score, 0, 100));
  return {
    url: source.url,
    title: source.title,
    domain: host,
    tier,
    score: finalScore,
    band: finalScore >= 75 ? "high" : finalScore >= 55 ? "medium" : "low",
    signals,
  };
};

export type CredibilitySummary = {
  sources: SourceCredibility[];
  average: number | null;
  highShare: number | null;
  distinctDomains: number;
  byTier: Partial<Record<CredibilityTier, number>>;
};

export const scoreSources = (sources: InsightSource[], options: CredibilityOptions = {}): CredibilitySummary => {
  const seen = new Set<string>();
  const unique = sources.filter((source) => {
    if (!source?.url || seen.has(source.url)) return false;
    seen.add(source.url);
    return true;
  });
  const scored = unique.map((source) => scoreSource(source, options)).sort((a, b) => b.score - a.score);
  const byTier: CredibilitySummary["byTier"] = {};
  for (const item of scored) byTier[item.tier] = (byTier[item.tier] ?? 0) + 1;
  const domains = new Set(scored.map((item) => (item.domain ? rootDomainOf(item.domain) : null)).filter(Boolean));
  return {
    sources: scored,
    average: scored.length ? round(scored.reduce((sum, item) => sum + item.score, 0) / scored.length, 0) : null,
    highShare: scored.length ? round(scored.filter((item) => item.band === "high").length / scored.length, 2) : null,
    distinctDomains: domains.size,
    byTier,
  };
};
