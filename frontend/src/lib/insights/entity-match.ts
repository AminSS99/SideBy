/**
 * Entity normalization and matching.
 *
 * Used to aggregate many pairwise comparisons (leaderboards), find related
 * comparisons, and match user criteria. Matching is conservative: two names
 * with different model numbers ("iPhone 14" vs "iPhone 15") never match.
 */
const CORPORATE_SUFFIXES = new Set([
  "inc", "incorporated", "llc", "ltd", "limited", "corp", "corporation", "co", "gmbh", "ag", "sa", "plc", "oy", "ab",
]);
const LEADING_ARTICLES = new Set(["the", "a", "an"]);

export const normalizeEntityName = (name: string): string => {
  const tokens = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[®™©]/g, "")
    .replace(/[^\p{L}\p{N}+#.]+/gu, " ")
    .replace(/\.(?!\d)|(?<!\d)\./g, " ")
    .split(/\s+/)
    .filter(Boolean);
  while (tokens.length > 1 && LEADING_ARTICLES.has(tokens[0])) tokens.shift();
  while (tokens.length > 1 && CORPORATE_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join(" ");
};

export const entityKey = (name: string): string => normalizeEntityName(name).replace(/\s+/g, "-");

const tokensOf = (name: string) => normalizeEntityName(name).split(" ").filter(Boolean);
const numericTokens = (tokens: string[]) => tokens.filter((token) => /\d/.test(token)).sort().join("|");

/**
 * True when two names very likely denote the same entity. Exact normalized
 * equality, or one name fully containing the other (a brand prefix such as
 * "Apple iPhone 15" vs "iPhone 15") — but never when model numbers differ.
 */
export const entitiesMatch = (left: string, right: string): boolean => {
  const a = tokensOf(left);
  const b = tokensOf(right);
  if (a.length === 0 || b.length === 0) return false;
  if (a.join(" ") === b.join(" ")) return true;
  if (numericTokens(a) !== numericTokens(b)) return false;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  if (longer.length - shorter.length > 1) return false;
  const longerSet = new Set(longer);
  // Single-token names only match exactly, so "Pro" never joins "MacBook Pro".
  if (shorter.length < 2) return false;
  return shorter.every((token) => longerSet.has(token));
};

export type EntityCluster = { key: string; displayName: string; aliases: string[] };

/** Group raw names into clusters of the same entity. The display name is the most frequent spelling. */
export const clusterEntities = (names: string[]): EntityCluster[] => {
  const clusters: Array<{ members: string[] }> = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const found = clusters.find((cluster) => cluster.members.some((member) => entitiesMatch(member, name)));
    if (found) found.members.push(name);
    else clusters.push({ members: [name] });
  }
  return clusters.map(({ members }) => {
    const counts = new Map<string, number>();
    for (const member of members) counts.set(member, (counts.get(member) ?? 0) + 1);
    const displayName = [...counts.entries()].sort((x, y) => y[1] - x[1] || x[0].length - y[0].length)[0][0];
    return { key: entityKey(displayName), displayName, aliases: [...counts.keys()] };
  });
};

/** Resolve a raw name to its cluster key (falls back to the name's own key). */
export const resolveClusterKey = (clusters: EntityCluster[], name: string): string =>
  clusters.find((cluster) => cluster.aliases.some((alias) => entitiesMatch(alias, name)))?.key ?? entityKey(name);
