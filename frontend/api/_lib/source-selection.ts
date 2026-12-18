import { benchmarkProviderForUrl } from "../../src/lib/ai-benchmarks.js";
import { classifyDomain } from "../../src/lib/insights/credibility.js";
import { normalizeEntityForReuse } from "./reuse-engine.js";
import type { ComparisonCategory } from "../../src/lib/comparisonTaxonomy.js";

type ExtractionCandidate = { url: string; entityName: string };

function documentationPriority(source: ExtractionCandidate): number {
  if (benchmarkProviderForUrl(source.url)) return -1;
  try {
    const url = new URL(source.url);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return -1;
    const tier = classifyDomain(url.hostname, [source.entityName]);
    if (tier === "official" || tier === "documentation") return 2;
    if (/\/(docs?|documentation|pricing|privacy|security|model[-_]?cards?|limits)(?:\/|$)/i.test(url.pathname)) return 1;
    return 0;
  } catch { return -1; }
}

/** Preserve complementary product evidence even when benchmark links rank first. */
export function selectExtractionSources<T extends ExtractionCandidate>(sources: readonly T[], options: {
  category: ComparisonCategory;
  reusableFactCounts?: ReadonlyMap<string, number>;
  limit?: number;
  /** Deep research reads more pages than the standard ceiling of 8. */
  maxLimit?: number;
  pagesPerEntity?: number;
}): T[] {
  const ceiling = options.maxLimit ?? 8;
  const limit = Math.max(0, Math.min(ceiling, options.limit ?? ceiling));
  const selected: T[] = [];
  const seen = new Set<string>();
  const entityNames = [...new Set(sources.map(source => source.entityName).filter(Boolean))];
  const add = (source: T) => {
    if (selected.length >= limit || seen.has(source.url)) return;
    seen.add(source.url);
    selected.push(source);
  };
  if (options.category === "ai_tool") {
    for (const entityName of entityNames) {
      const complementary = sources.filter(source => source.entityName === entityName && documentationPriority(source) >= 0)
        .sort((a, b) => documentationPriority(b) - documentationPriority(a));
      if (complementary[0]) add(complementary[0]);
    }
  }
  for (const entityName of entityNames) {
    const perEntity = (options.reusableFactCounts?.get(normalizeEntityForReuse(entityName)) ?? 0) >= 4 ? 1 : options.pagesPerEntity ?? 3;
    for (const source of sources.filter(source => source.entityName === entityName)) {
      if (selected.filter(item => item.entityName === entityName).length >= perEntity) break;
      add(source);
    }
  }
  for (const source of sources) add(source);
  return selected;
}
