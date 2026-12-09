/**
 * Multi-entity leaderboard from pairwise comparisons.
 *
 * Each completed A-vs-B comparison contributes one match. Entities spelled
 * differently across comparisons are merged by the conservative entity
 * matcher, then strengths are fitted with the Bradley–Terry model (MM
 * algorithm, ties count as half a win). A light prior keeps undefeated or
 * winless entities finite. Ratings are reported on an Elo-like scale where
 * 1500 is average.
 */
import { clusterEntities, resolveClusterKey } from "./entity-match.js";
import { deriveCriteria } from "./ranking.js";
import { round, type InsightResult } from "./types.js";

export type PairwiseMatch = {
  comparisonId: string;
  a: string;
  b: string;
  winner: "a" | "b" | "tie";
  /** 0-100 average score per side, when the record has scores. */
  scoreA: number | null;
  scoreB: number | null;
};

export type LeaderboardRow = {
  key: string;
  name: string;
  rating: number;
  wins: number;
  losses: number;
  ties: number;
  matches: number;
  averageScore: number | null;
  rank: number;
};

/** Outcome of one comparison: dimension averages first, category tallies as fallback. */
export const pairOutcomeFromResult = (
  comparisonId: string,
  result: Pick<InsightResult, "entities" | "dimensions" | "categories">,
): PairwiseMatch | null => {
  const a = result.entities?.a?.name?.trim();
  const b = result.entities?.b?.name?.trim();
  if (!a || !b) return null;
  const criteria = deriveCriteria(result);
  const valid = (key: "a" | "b") => criteria.map((criterion) => criterion.scores[key]).filter((score): score is number => typeof score === "number");
  const average = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
  const scoreA = average(valid("a"));
  const scoreB = average(valid("b"));
  if (scoreA === null || scoreB === null) return null;
  const winner = Math.abs(scoreA - scoreB) < 1 ? "tie" : scoreA > scoreB ? "a" : "b";
  return { comparisonId, a, b, winner, scoreA: round(scoreA, 1), scoreB: round(scoreB, 1) };
};

const PRIOR_GAMES = 1;
const ITERATIONS = 200;

export const buildLeaderboard = (matches: PairwiseMatch[]): LeaderboardRow[] => {
  const clusters = clusterEntities(matches.flatMap((match) => [match.a, match.b]));
  const names = new Map(clusters.map((cluster) => [cluster.key, cluster.displayName]));
  type Stat = { wins: number; losses: number; ties: number; scores: number[]; opponents: Map<string, number> };
  const stats = new Map<string, Stat>();
  const stat = (key: string) => {
    let current = stats.get(key);
    if (!current) {
      current = { wins: 0, losses: 0, ties: 0, scores: [], opponents: new Map() };
      stats.set(key, current);
    }
    return current;
  };

  for (const match of matches) {
    const ka = resolveClusterKey(clusters, match.a);
    const kb = resolveClusterKey(clusters, match.b);
    if (ka === kb) continue;
    const sa = stat(ka);
    const sb = stat(kb);
    sa.opponents.set(kb, (sa.opponents.get(kb) ?? 0) + 1);
    sb.opponents.set(ka, (sb.opponents.get(ka) ?? 0) + 1);
    if (match.scoreA !== null) sa.scores.push(match.scoreA);
    if (match.scoreB !== null) sb.scores.push(match.scoreB);
    if (match.winner === "a") {
      sa.wins += 1;
      sb.losses += 1;
    } else if (match.winner === "b") {
      sb.wins += 1;
      sa.losses += 1;
    } else {
      sa.ties += 1;
      sb.ties += 1;
    }
  }

  const keys = [...stats.keys()];
  const strength = new Map(keys.map((key) => [key, 1]));
  for (let iteration = 0; iteration < ITERATIONS; iteration += 1) {
    let maxChange = 0;
    for (const key of keys) {
      const s = stats.get(key)!;
      // Prior: one virtual tie against an average (strength 1) opponent.
      const effectiveWins = s.wins + s.ties / 2 + PRIOR_GAMES / 2;
      let denominator = PRIOR_GAMES / (strength.get(key)! + 1);
      for (const [opponent, games] of s.opponents) {
        denominator += games / (strength.get(key)! + strength.get(opponent)!);
      }
      const next = effectiveWins / denominator;
      maxChange = Math.max(maxChange, Math.abs(next - strength.get(key)!));
      strength.set(key, next);
    }
    // Normalize to geometric mean 1 so ratings stay anchored at 1500.
    const logMean = keys.reduce((sum, key) => sum + Math.log(strength.get(key)!), 0) / Math.max(1, keys.length);
    for (const key of keys) strength.set(key, strength.get(key)! / Math.exp(logMean));
    if (maxChange < 1e-7) break;
  }

  const rows: LeaderboardRow[] = keys.map((key) => {
    const s = stats.get(key)!;
    return {
      key,
      name: names.get(key) ?? key,
      rating: Math.round(1500 + 400 * Math.log10(strength.get(key)!)),
      wins: s.wins,
      losses: s.losses,
      ties: s.ties,
      matches: s.wins + s.losses + s.ties,
      averageScore: s.scores.length ? round(s.scores.reduce((sum, value) => sum + value, 0) / s.scores.length, 1) : null,
      rank: 0,
    };
  });
  rows.sort((x, y) => y.rating - x.rating || y.wins - x.wins || x.name.localeCompare(y.name));
  rows.forEach((row, index) => {
    row.rank = index > 0 && rows[index - 1].rating === row.rating ? rows[index - 1].rank : index + 1;
  });
  return rows;
};
