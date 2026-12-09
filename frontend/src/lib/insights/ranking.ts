/**
 * Weighted scoring and ranking.
 *
 * Criterion scores come from the comparison's own dimension scores; when a
 * record has none, category outcomes (win 100 / tie 50 / loss 0) stand in and
 * are labeled as such. Personal weights are matched to criteria by keyword
 * and synonym, so one saved priority profile applies across comparisons.
 */
import { clamp, normalizeLabel, round, type InsightResult } from "./types.js";

export type CriterionScore = {
  name: string;
  scores: Record<string, number | null>;
  basis: "pipeline_score" | "category_outcome";
};

/** Per-criterion 0-100 scores for each entity key. */
export const deriveCriteria = (result: Pick<InsightResult, "dimensions" | "categories">): CriterionScore[] => {
  const dimensions = (result.dimensions ?? []).filter((dimension) => dimension?.subject);
  if (dimensions.length > 0) {
    return dimensions.map((dimension) => {
      const full = dimension.fullMark && dimension.fullMark > 0 ? dimension.fullMark : 10;
      const scale = (value: number) => (Number.isFinite(value) ? round(clamp((value / full) * 100, 0, 100), 1) : null);
      return { name: dimension.subject, scores: { a: scale(dimension.a), b: scale(dimension.b) }, basis: "pipeline_score" };
    });
  }
  return (result.categories ?? []).map((category) => ({
    name: category.name,
    scores:
      category.winner === "a"
        ? { a: 100, b: 0 }
        : category.winner === "b"
          ? { a: 0, b: 100 }
          : { a: 50, b: 50 },
    basis: "category_outcome",
  }));
};

/** Canonical priority keys and the words that map criteria onto them. */
export const PRIORITY_SYNONYMS: Record<string, string[]> = {
  price: ["price", "pricing", "cost", "value", "affordab", "budget", "tco", "fee", "plan"],
  performance: ["performance", "speed", "fast", "benchmark", "power", "throughput", "latency", "efficien"],
  quality: ["quality", "build", "craft", "durab", "materials"],
  battery: ["battery", "endurance", "charging", "runtime"],
  display: ["display", "screen", "panel", "brightness"],
  camera: ["camera", "photo", "video", "imaging", "lens"],
  design: ["design", "aesthetic", "form factor", "ergonom", "look"],
  usability: ["usab", "ease", "learning curve", "ux", "user experience", "onboarding", "interface", "developer experience", "dx"],
  ecosystem: ["ecosystem", "integration", "compatib", "plugin", "extension", "community", "library", "libraries", "third party"],
  support: ["support", "service", "warranty", "documentation", "docs", "help"],
  security: ["security", "privacy", "safety", "compliance", "encryption"],
  reliability: ["reliab", "stability", "uptime", "maturity", "longevity", "track record"],
  scalability: ["scal", "enterprise", "team", "collaboration", "growth"],
  features: ["feature", "capabilit", "functionality", "spec", "flexib"],
  sustainability: ["sustainab", "environment", "carbon", "emission", "eco friendly"],
  location: ["location", "climate", "weather", "transport", "commute"],
};

/** Which priority keys a criterion name belongs to. */
export const priorityKeysFor = (criterion: string): string[] => {
  const text = ` ${normalizeLabel(criterion)} `;
  return Object.entries(PRIORITY_SYNONYMS)
    .filter(([key, words]) => text.includes(` ${key}`) || words.some((word) => text.includes(` ${word}`)))
    .map(([key]) => key);
};

/**
 * Resolve a weight per criterion. Exact (normalized) criterion names win, then
 * the highest matching priority key, then `defaultWeight`.
 */
export const resolveWeights = (
  criteria: Array<{ name: string }>,
  profileWeights: Record<string, number>,
  defaultWeight = 1,
): Record<string, number> => {
  const normalizedProfile = new Map(
    Object.entries(profileWeights)
      .filter(([, weight]) => Number.isFinite(weight))
      .map(([key, weight]) => [normalizeLabel(key), clamp(weight, 0, 10)] as const),
  );
  const out: Record<string, number> = {};
  for (const { name } of criteria) {
    const exact = normalizedProfile.get(normalizeLabel(name));
    if (exact !== undefined) {
      out[name] = exact;
      continue;
    }
    const matches = priorityKeysFor(name)
      .map((key) => normalizedProfile.get(key))
      .filter((weight): weight is number => weight !== undefined);
    out[name] = matches.length ? Math.max(...matches) : defaultWeight;
  }
  return out;
};

export type RankedEntity = {
  key: string;
  score: number;
  /** Share of total weight for which this entity had a score. */
  coverage: number;
  rank: number;
  marginToNext: number | null;
};

export type RankingResult = {
  ranked: RankedEntity[];
  totalWeight: number;
  leader: string | null;
  tie: boolean;
  /** Smallest uniform shift of one criterion's weight that flips the leader, or null if none within 0-10. */
  flipCriterion: { name: string; weight: number } | null;
};

const weightedScore = (criteria: CriterionScore[], weights: Record<string, number>, key: string) => {
  let sum = 0;
  let covered = 0;
  let total = 0;
  for (const criterion of criteria) {
    const weight = weights[criterion.name] ?? 0;
    if (weight <= 0) continue;
    total += weight;
    const score = criterion.scores[key];
    if (typeof score === "number" && Number.isFinite(score)) {
      sum += score * weight;
      covered += weight;
    }
  }
  return { score: covered > 0 ? sum / covered : 0, coverage: total > 0 ? covered / total : 0, total };
};

export const rankEntities = (
  entityKeys: string[],
  criteria: CriterionScore[],
  weights: Record<string, number>,
): RankingResult => {
  const rows = entityKeys.map((key) => ({ key, ...weightedScore(criteria, weights, key) }));
  const sorted = [...rows].sort((x, y) => y.score - x.score);
  const ranked: RankedEntity[] = sorted.map((row, index) => ({
    key: row.key,
    score: round(row.score, 1),
    coverage: round(row.coverage, 2),
    rank: index + 1,
    marginToNext: index + 1 < sorted.length ? round(row.score - sorted[index + 1].score, 1) : null,
  }));
  // Equal scores share a rank.
  for (let i = 1; i < ranked.length; i += 1) {
    if (ranked[i].score === ranked[i - 1].score) ranked[i].rank = ranked[i - 1].rank;
  }
  const totalWeight = rows[0]?.total ?? 0;
  const tie = ranked.length > 1 && ranked[0].score === ranked[1].score;
  const leader = ranked.length && totalWeight > 0 && !tie ? ranked[0].key : null;
  return { ranked, totalWeight, leader, tie, flipCriterion: leader ? findFlip(entityKeys, criteria, weights, leader) : null };
};

/** Sensitivity: the single criterion whose weight change (0-10) most cheaply flips the leader. */
const findFlip = (
  entityKeys: string[],
  criteria: CriterionScore[],
  weights: Record<string, number>,
  leader: string,
): RankingResult["flipCriterion"] => {
  let best: RankingResult["flipCriterion"] = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const criterion of criteria) {
    const current = weights[criterion.name] ?? 0;
    for (let candidate = 0; candidate <= 10; candidate += 1) {
      if (candidate === current) continue;
      const trial = { ...weights, [criterion.name]: candidate };
      const scores = entityKeys.map((key) => ({ key, score: weightedScore(criteria, trial, key).score }));
      scores.sort((x, y) => y.score - x.score);
      if (scores[0].key !== leader && scores[0].score > (scores[1]?.score ?? -1)) {
        const distance = Math.abs(candidate - current);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = { name: criterion.name, weight: candidate };
        }
      }
    }
  }
  return best;
};

export type DecisionConfidence = {
  score: number;
  level: "high" | "medium" | "low";
  factors: Array<{ code: "margin" | "corroboration" | "credibility" | "coverage"; value: number; weight: number }>;
};

/**
 * A heuristic of how settled the decision is — not a probability. Blends the
 * winning margin, the share of corroborated facts, average source
 * credibility, and how much of the weighted criteria both options cover.
 */
export const computeDecisionConfidence = (input: {
  margin: number | null;
  corroborationRate: number | null;
  averageCredibility: number | null;
  coverage: number | null;
}): DecisionConfidence => {
  const margin = clamp(((input.margin ?? 0) / 15) * 100, 0, 100);
  const corroboration = clamp((input.corroborationRate ?? 0) * 100 * 2, 0, 100);
  const credibility = clamp(input.averageCredibility ?? 0, 0, 100);
  const coverage = clamp((input.coverage ?? 0) * 100, 0, 100);
  const factors: DecisionConfidence["factors"] = [
    { code: "margin", value: round(margin, 0), weight: 0.35 },
    { code: "corroboration", value: round(corroboration, 0), weight: 0.25 },
    { code: "credibility", value: round(credibility, 0), weight: 0.25 },
    { code: "coverage", value: round(coverage, 0), weight: 0.15 },
  ];
  const score = Math.round(factors.reduce((sum, factor) => sum + factor.value * factor.weight, 0));
  return { score, level: score >= 70 ? "high" : score >= 45 ? "medium" : "low", factors };
};
