/**
 * Personalized recommendation.
 *
 * Combines the weighted ranking with the user's budget and must-have
 * keywords. A must-have is "met" only with affirmative cited evidence; otherwise
 * it is reported as "no cited evidence" — absence of evidence is never turned
 * into a claim that the product lacks the feature. The output is labeled as
 * computed from the user's own priorities.
 */
import type { PriceSummary } from "./pricing.js";
import type { RankingResult } from "./ranking.js";
import { allFacts, isRetrievableUrl, normalizeLabel, type InsightEntityKey, type InsightResult } from "./types.js";

export type Budget = { amount: number; currency: string; period: "one_time" | "month" | "year" };

export type RecommendationInput = {
  result: Pick<InsightResult, "categories" | "entities">;
  ranking: RankingResult;
  pricing: PriceSummary;
  budget?: Budget | null;
  mustHaves?: string[];
};

export type BudgetStatus = "within" | "over" | "unknown" | "not_comparable";

export type EntityFit = {
  key: InsightEntityKey;
  score: number;
  budget: BudgetStatus;
  mustHaves: Array<{ keyword: string; met: boolean; evidenceLabel: string | null }>;
};

export type Recommendation = {
  recommended: InsightEntityKey | null;
  fits: EntityFit[];
  reasons: Array<{ code: string; vars?: Record<string, string | number> }>;
  caveats: Array<{ code: string; vars?: Record<string, string | number> }>;
  basis: "computed_from_priorities";
};

const toBudgetBasis = (amount: number, period: Budget["period"]) => (period === "year" ? amount / 12 : amount);

export const budgetStatus = (pricing: PriceSummary, key: InsightEntityKey, budget: Budget | null | undefined): BudgetStatus => {
  if (!budget) return "unknown";
  const entry = pricing.byEntity[key].entry;
  if (!entry) return pricing.byEntity[key].hasFreeTier ? "within" : "unknown";
  if (entry.currency !== budget.currency) return "not_comparable";
  const entryRecurring = entry.period === "month" || entry.period === "year";
  const budgetRecurring = budget.period === "month" || budget.period === "year";
  if (entry.period === "unknown" || entryRecurring !== budgetRecurring) return "not_comparable";
  const price = entryRecurring ? (entry.monthly ?? entry.amount) : entry.amount;
  const limit = budgetRecurring ? toBudgetBasis(budget.amount, budget.period) : budget.amount;
  return price <= limit + 1e-9 ? "within" : "over";
};

export const checkMustHaves = (
  result: Pick<InsightResult, "categories">,
  key: InsightEntityKey,
  mustHaves: string[],
): EntityFit["mustHaves"] => {
  const facts = allFacts(result).filter((fact) => fact.entity === key && isRetrievableUrl(fact.sourceUrl));
  return mustHaves
    .map((keyword) => keyword.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((keyword) => {
      const needle = normalizeLabel(keyword);
      const matching = facts.filter((fact) => {
        const haystack = ` ${normalizeLabel(`${fact.label} ${fact.value}`)} `;
        return needle.length > 0 && haystack.includes(` ${needle} `);
      });
      const unsupported = matching.some(fact =>
        /\b(no|not|never|without|lacks?|unsupported|unavailable|disabled|unknown|unclear|unconfirmed|unverified|uncertain|pending|planned|maybe|may|might|could|tbd|varies|depends|if|only|limited|requires?)\b|n['’]t\b|\bcoming soon\b/i.test(`${fact.label} ${fact.value}`),
      );
      const hit = unsupported ? undefined : matching.find(fact =>
        ` ${normalizeLabel(fact.value)} `.includes(` ${needle} `)
        || /\b(yes|supports?|supported|available|included|enabled|built.in|native|offers?|provides?)\b/i.test(fact.value),
      );
      return { keyword, met: Boolean(hit), evidenceLabel: hit ? hit.label : null };
    });
};

export const recommend = ({ result, ranking, pricing, budget, mustHaves = [] }: RecommendationInput): Recommendation => {
  const keys = ranking.ranked.map((row) => row.key).filter((key): key is InsightEntityKey => key === "a" || key === "b");
  const fits: EntityFit[] = keys.map((key) => ({
    key,
    score: ranking.ranked.find((row) => row.key === key)?.score ?? 0,
    budget: budgetStatus(pricing, key, budget),
    mustHaves: checkMustHaves(result, key, mustHaves),
  }));
  const reasons: Recommendation["reasons"] = [];
  const caveats: Recommendation["caveats"] = [];
  const name = (key: InsightEntityKey) => result.entities?.[key]?.name ?? key.toUpperCase();

  const eligible = fits.filter((fit) => fit.budget !== "over" && fit.mustHaves.every((item) => item.met));
  const pool = eligible.length > 0 ? eligible : fits;
  const sorted = [...pool].sort((x, y) => y.score - x.score);
  const top = sorted[0];
  const tied = sorted.length > 1 && sorted[0].score === sorted[1].score;
  const recommended = top && !tied && ranking.totalWeight > 0 ? top.key : null;

  if (recommended) {
    reasons.push({ code: "highest_weighted", vars: { name: name(recommended), score: top.score } });
    if (top.budget === "within") reasons.push({ code: "within_budget", vars: { name: name(recommended) } });
    const met = top.mustHaves.filter((item) => item.met).length;
    if (met > 0) reasons.push({ code: "must_haves_met", vars: { count: met, total: top.mustHaves.length } });
    if (ranking.flipCriterion) caveats.push({ code: "fragile", vars: { criterion: ranking.flipCriterion.name, weight: ranking.flipCriterion.weight } });
  } else if (tied) {
    caveats.push({ code: "tied" });
  }
  if (eligible.length === 0 && (budget || mustHaves.length > 0)) caveats.push({ code: "none_eligible" });
  for (const fit of fits) {
    if (fit.budget === "over") caveats.push({ code: "over_budget", vars: { name: name(fit.key) } });
    if (fit.budget === "unknown" && budget) caveats.push({ code: "price_not_cited", vars: { name: name(fit.key) } });
    if (fit.budget === "not_comparable") caveats.push({ code: "budget_not_comparable", vars: { name: name(fit.key) } });
    for (const item of fit.mustHaves.filter((entry) => !entry.met)) {
      caveats.push({ code: "no_evidence_for", vars: { name: name(fit.key), keyword: item.keyword } });
    }
  }
  return { recommended, fits, reasons, caveats, basis: "computed_from_priorities" };
};
