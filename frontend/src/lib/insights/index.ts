/**
 * SideBy insights engine — deterministic analysis over a comparison record.
 *
 * Zero AI calls, zero network: every output is computed from the cited facts,
 * scores and sources already stored on the comparison, so it is free to run,
 * reproducible, and safe to show next to the model's interpretation.
 */
import { scoreSources, type CredibilitySummary } from "./credibility.js";
import { extractPricing, computeValueForMoney, type PriceSummary, type ValueForMoney } from "./pricing.js";
import { buildProsCons, type ProsCons } from "./proscons.js";
import {
  computeDecisionConfidence,
  deriveCriteria,
  rankEntities,
  resolveWeights,
  type CriterionScore,
  type DecisionConfidence,
  type RankingResult,
} from "./ranking.js";
import { extractSpecs, summarizeSpecs, type SpecRow, type SpecSummary } from "./specs.js";
import { buildTransparencyLedger, type TransparencyLedger } from "./transparency.js";
import type { InsightResult } from "./types.js";
import { verifyFacts, type VerificationSummary } from "./verification.js";

export * from "./types.js";
export * from "./entity-match.js";
export * from "./specs.js";
export * from "./pricing.js";
export * from "./credibility.js";
export * from "./verification.js";
export * from "./ranking.js";
export * from "./proscons.js";
export * from "./recommend.js";
export * from "./leaderboard.js";
export * from "./citations.js";
export * from "./transparency.js";

export type ComparisonInsights = {
  specs: SpecRow[];
  specSummary: SpecSummary;
  pricing: PriceSummary;
  value: ValueForMoney;
  prosCons: ProsCons;
  credibility: CredibilitySummary;
  verification: VerificationSummary;
  transparency: TransparencyLedger;
  criteria: CriterionScore[];
  ranking: RankingResult;
  confidence: DecisionConfidence;
};

export const analyzeComparison = (
  result: InsightResult,
  options: { weights?: Record<string, number>; now?: Date } = {},
): ComparisonInsights => {
  const specs = extractSpecs(result);
  const pricing = extractPricing(result);
  const verification = verifyFacts(result);
  const credibility = scoreSources(result.sources ?? [], {
    entityNames: [result.entities?.a?.name, result.entities?.b?.name].filter((name): name is string => Boolean(name)),
    corroborations: verification.corroborationsBySource,
    now: options.now,
  });
  const criteria = deriveCriteria(result);
  const weights = resolveWeights(criteria, options.weights ?? {}, 1);
  const ranking = rankEntities(["a", "b"], criteria, weights);
  const leaderRow = ranking.ranked[0];
  const value = computeValueForMoney(
    {
      a: ranking.ranked.find((row) => row.key === "a")?.score,
      b: ranking.ranked.find((row) => row.key === "b")?.score,
    },
    pricing,
  );
  const coverage = ranking.ranked.length ? Math.min(...ranking.ranked.map((row) => row.coverage)) : null;
  return {
    specs,
    specSummary: summarizeSpecs(specs),
    pricing,
    value,
    prosCons: buildProsCons(result, specs),
    credibility,
    verification,
    transparency: buildTransparencyLedger(result, verification),
    criteria,
    ranking,
    confidence: computeDecisionConfidence({
      margin: leaderRow?.marginToNext ?? null,
      corroborationRate: verification.corroborationRate,
      averageCredibility: credibility.average,
      coverage,
    }),
  };
};
