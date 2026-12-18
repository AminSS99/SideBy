import type { ResearchDepth, ResearchStats } from "../../src/lib/research.js";
import { citationKey } from "./research-grounding.js";

/** Counts what a run actually did, from the data it produced. */
export function measureResearch(input: {
  depth: ResearchDepth;
  durationMs: number;
  resultsReturned: number;
  pagesDiscovered: number;
  sources: ReadonlyArray<{ url: string }>;
  pagesRead: number;
  facts: ReadonlyArray<{ entity?: string; dimension?: string; citation?: string }>;
  dimensionsCompared: number;
}): ResearchStats {
  const sourceDomains = new Map<string, string>();
  for (const source of input.sources) {
    const domain = domainOf(source.url);
    if (domain) sourceDomains.set(citationKey(source.url), domain);
  }

  const backing = new Map<string, Set<string>>();
  let factsCited = 0;
  for (const fact of input.facts) {
    const domain = fact.citation ? sourceDomains.get(citationKey(fact.citation)) : undefined;
    if (!domain) continue;
    factsCited += 1;
    const point = `${fact.entity}\u0000${fact.dimension}`;
    if (!backing.has(point)) backing.set(point, new Set());
    backing.get(point)!.add(domain);
  }

  return {
    depth: input.depth,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    resultsReturned: input.resultsReturned,
    pagesDiscovered: input.pagesDiscovered,
    sourcesKept: input.sources.length,
    domains: new Set(sourceDomains.values()).size,
    pagesRead: input.pagesRead,
    factsExtracted: input.facts.length,
    factsCited,
    dimensionsCompared: input.dimensionsCompared,
    corroboratedPoints: [...backing.values()].filter((domains) => domains.size > 1).length,
  };
}

function domainOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}
