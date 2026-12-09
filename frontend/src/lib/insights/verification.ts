/**
 * Fact corroboration.
 *
 * A fact is "corroborated" only when a second, independent domain (a
 * different root domain) supports the same value — either as another
 * extracted fact for the same entity and label, or because that source's
 * retrieved summary attributes the same measured criterion to that entity. Facts
 * without a retrievable URL are "unsourced". Nothing here upgrades a claim
 * the record does not support.
 */
import { hostnameOf, rootDomainOf } from "./credibility.js";
import { parseMeasure } from "./specs.js";
import { findAmounts } from "./pricing.js";
import {
  allFacts,
  isRetrievableUrl,
  isEntityKey,
  normalizeLabel,
  round,
  toEvidence,
  type Evidence,
  type InsightResult,
} from "./types.js";

export type VerificationStatus = "corroborated" | "conflicting" | "single_source" | "unsourced";

export type VerifiedFact = {
  id: string;
  category: string;
  evidence: Evidence;
  status: VerificationStatus;
  lowConfidence: boolean;
  /** Independent root domains that support the value (including the fact's own). */
  supportingDomains: string[];
  conflictingDomains: string[];
};

export type VerificationSummary = {
  facts: VerifiedFact[];
  counts: Record<VerificationStatus, number>;
  total: number;
  /** Share of facts with ≥2 independent supporting domains. */
  corroborationRate: number | null;
  /** Share of facts with a retrievable citation. */
  sourcedRate: number | null;
  /** URL → number of facts it helped corroborate (feeds credibility scoring). */
  corroborationsBySource: Record<string, number>;
};

const tokens = (value: string) =>
  normalizeLabel(value)
    .split(" ")
    .filter((token) => token.length > 1);

/** Do two values state the same thing? Numeric values must agree within 2%. */
export const valuesAgree = (left: string, right: string, label = ""): boolean => {
  const a = normalizeLabel(left);
  const b = normalizeLabel(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const ma = parseMeasure(left, label);
  const mb = parseMeasure(right, label);
  if (ma && mb && ma.dimension === mb.dimension) {
    const base = Math.max(Math.abs(ma.normalized), Math.abs(mb.normalized));
    return base === 0 || Math.abs(ma.normalized - mb.normalized) / base <= 0.02;
  }
  const pa = findAmounts(left)[0];
  const pb = findAmounts(right)[0];
  if (pa && pb) return pa.currency === pb.currency && Math.abs(pa.amount - pb.amount) <= Math.max(0.01, pa.amount * 0.02);
  if (ma || mb || pa || pb) return false;
  const ta = new Set(tokens(left));
  const tb = new Set(tokens(right));
  if (ta.size === 0 || tb.size === 0) return false;
  const intersection = [...ta].filter((token) => tb.has(token)).length;
  return intersection / new Set([...ta, ...tb]).size >= 0.6;
};

/** Regex source for a number that tolerates "5000", "5,000", "5 000" and "1.5"/"1,5". */
export const numberPattern = (value: number): string => {
  const [integer, fraction] = String(value).split(".");
  const groups: string[] = [];
  for (let end = integer.length; end > 0; end -= 3) groups.unshift(integer.slice(Math.max(0, end - 3), end));
  const intPattern = groups.join("[,\\s\\u00a0]?");
  return fraction ? `${intPattern}[.,]${fraction}` : intPattern;
};

const normalizeClaimText = (text: string): string =>
  text.toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/(?<!\d)[.,]|[.,](?!\d)/g, " ")
    .replace(/[^a-z0-9а-яёəğıöüşç.,]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The leading measured value of an entity-attributed claim. */
const leadingMeasurementPattern = (value: string, label: string): RegExp | null => {
  const measure = parseMeasure(value, label);
  if (measure) {
    const number = numberPattern(measure.value);
    return new RegExp(`^${number}\\s?${measure.unit.replace(/[.*+?^${}()|[\]\\/"]/g, "\\$&")}(?![a-z])`, "i");
  }
  return null;
};

const entityClaimValues = (normalized: string, aliases: string[]): string[] => {
  if (aliases.length === 0) return [];
  const names = aliases.map(alias => alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const mentions = [...normalized.matchAll(new RegExp(`(?:^| )(${names})(?= |$)`, "g"))];
  return mentions.map((mention, index) =>
    normalized.slice(mention.index + mention[0].length, mentions[index + 1]?.index).trim().replace(
      /^(?:has|have|with|weighs?|weight|mass|battery|capacity|contains|features|offers|uses|includes|supports|comes|provides|packs|is)\s+(?:(?:a|an|the|of|at|rated|typical|battery|capacity|weight|mass|is|has|with)\s+)*/,
      "",
    ),
  );
};

export const verifyFacts = (result: Pick<InsightResult, "categories" | "sources"> & Partial<Pick<InsightResult, "entities">>): VerificationSummary => {
  const facts = allFacts(result);
  const groups = new Map<string, typeof facts>();
  const sourceEntities = new Map<string, Set<string>>();
  for (const fact of facts) {
    const key = `${fact.entity}::${normalizeLabel(fact.category)}::${normalizeLabel(fact.label)}`;
    groups.set(key, [...(groups.get(key) ?? []), fact]);
    if (isRetrievableUrl(fact.sourceUrl)) {
      const entities = sourceEntities.get(fact.sourceUrl) ?? new Set<string>();
      entities.add(fact.entity);
      sourceEntities.set(fact.sourceUrl, entities);
    }
  }
  const aliases = (key: "a" | "b") => {
    const full = normalizeClaimText(result.entities?.[key]?.name ?? "");
    const parts = full.split(" ");
    return [full, ...(parts.length >= 3 ? [parts.slice(1).join(" ")] : [])].filter(value => value.length > 2);
  };
  const entityAliases = { a: aliases("a"), b: aliases("b") };
  const summaries = (result.sources ?? [])
    .filter((source) => isRetrievableUrl(source.url) && source.summary)
    .map((source) => ({ url: source.url, root: rootDomainOf(hostnameOf(source.url) ?? ""), text: source.summary as string }));

  const corroborationsBySource: Record<string, number> = {};
  const verified: VerifiedFact[] = facts.map((fact, index) => {
    const evidence = toEvidence(fact);
    const lowConfidence = evidence.confidence !== null && evidence.confidence < 0.5;
    const id = `${index}:${fact.entity}:${normalizeLabel(fact.label)}`;
    if (!evidence.sourceUrl) {
      return { id, category: fact.category, evidence, status: "unsourced", lowConfidence, supportingDomains: [], conflictingDomains: [] };
    }
    const ownRoot = rootDomainOf(hostnameOf(evidence.sourceUrl) ?? "");
    const supporting = new Set<string>([ownRoot]);
    const conflicting = new Set<string>();
    const supporterUrls = new Set<string>();
    const siblings = groups.get(`${fact.entity}::${normalizeLabel(fact.category)}::${normalizeLabel(fact.label)}`) ?? [];
    for (const sibling of siblings) {
      if (sibling === fact || !isRetrievableUrl(sibling.sourceUrl)) continue;
      const root = rootDomainOf(hostnameOf(sibling.sourceUrl) ?? "");
      if (!root || root === ownRoot) continue;
      if (valuesAgree(fact.value, sibling.value, fact.label)) {
        supporting.add(root);
        supporterUrls.add(sibling.sourceUrl);
      } else {
        conflicting.add(root);
      }
    }
    const needle = leadingMeasurementPattern(fact.value, fact.label);
    const measure = parseMeasure(fact.value, fact.label);
    const batteryCapacity = /\bbattery\b/i.test(fact.label) && (measure?.dimension === "charge" || measure?.dimension === "energy");
    const weight = /\b(weight|mass)\b/i.test(fact.label) && measure?.dimension === "mass";
    if (needle && isEntityKey(fact.entity) && (batteryCapacity || weight)) {
      const ownAliases = entityAliases[fact.entity];
      const opposingAliases = entityAliases[fact.entity === "a" ? "b" : "a"];
      for (const summary of summaries) {
        if (!summary.root || summary.root === ownRoot || supporting.has(summary.root)) continue;
        const owners = sourceEntities.get(summary.url);
        if (owners?.size !== 1 || !owners.has(fact.entity)) continue;
        const supported = summary.text.split(/(?<=[.!?])\s+|[;\n]|,(?!\d)|\b(?:and|but|while|whereas|versus|vs)\b/i).some(passage => {
          const normalized = ` ${normalizeClaimText(passage)} `;
          const claims = entityClaimValues(normalized, ownAliases);
          return claims.length > 0
            && !opposingAliases.some(alias => normalized.includes(` ${alias} `))
            && !/\b(accessory|case|charger|headphones?|not|unknown|uncertain)\b/i.test(passage)
            && claims.some(claim => needle.test(claim))
            && (!weight || /\b(weighs?|weight|mass)\b/i.test(passage));
        });
        if (supported) {
          supporting.add(summary.root);
          supporterUrls.add(summary.url);
        }
      }
    }
    for (const url of supporterUrls) corroborationsBySource[url] = (corroborationsBySource[url] ?? 0) + 1;
    if (supporting.size >= 2) corroborationsBySource[evidence.sourceUrl] = (corroborationsBySource[evidence.sourceUrl] ?? 0) + 1;
    const status: VerificationStatus = supporting.size >= 2 ? "corroborated" : conflicting.size > 0 ? "conflicting" : "single_source";
    return {
      id,
      category: fact.category,
      evidence,
      status,
      lowConfidence,
      supportingDomains: [...supporting],
      conflictingDomains: [...conflicting],
    };
  });

  const counts: Record<VerificationStatus, number> = { corroborated: 0, conflicting: 0, single_source: 0, unsourced: 0 };
  for (const fact of verified) counts[fact.status] += 1;
  const total = verified.length;
  return {
    facts: verified,
    counts,
    total,
    corroborationRate: total ? round(counts.corroborated / total, 3) : null,
    sourcedRate: total ? round((total - counts.unsourced) / total, 3) : null,
    corroborationsBySource,
  };
};
