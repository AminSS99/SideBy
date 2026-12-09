/** Server-only ingestion of the three official benchmark providers. */
import {
  BENCHMARK_PROVIDERS, BENCHMARK_PROVIDER_URLS, getComparisonBenchmarks, readComparisonBenchmarkSnapshot,
  type BenchmarkComparisonInput, type BenchmarkProviderData, type BenchmarkProviderId, type ComparisonBenchmarks,
} from '../../../src/lib/ai-benchmarks.js';
import { fetchArtificialAnalysis } from './artificial-analysis.js';
import { fetchDesignArena } from './design-arena.js';
import { fetchVals } from './vals.js';
import { BenchmarkHttpError, type BenchmarkFetch } from './http.js';
import { getBenchmarkCache, readProviderCache, writeProviderCache, type BenchmarkCache } from './cache.js';

const SUCCESS_TTL_SECONDS = 12 * 60 * 60;
const FAILURE_TTL_SECONDS = 10 * 60;
type Options = { fetcher?: BenchmarkFetch; cache?: BenchmarkCache | null; now?: () => Date; getArtificialAnalysisKey?: () => string | undefined };

/** Isolated instances make the public-data cache and network boundary independently testable. */
export function createBenchmarkLoader(options: Options = {}) {
  const memory = new Map<BenchmarkProviderId, { data: BenchmarkProviderData; expiresAt: number }>();
  const pending = new Map<BenchmarkProviderId, Promise<BenchmarkProviderData>>();
  const currentDate = options.now ?? (() => new Date());
  async function loadProvider(provider: BenchmarkProviderId): Promise<BenchmarkProviderData> {
    const now = currentDate();
    const fetchedAt = now.toISOString();
    const base = { provider, sourceUrl: BENCHMARK_PROVIDER_URLS[provider], fetchedAt, sourceLinks: [] as string[] };
    const apiKey = (options.getArtificialAnalysisKey ?? (() => process.env.ARTIFICIAL_ANALYSIS_API_KEY || process.env.AA_API_KEY))();
    if (provider === 'artificial-analysis' && !apiKey) return { ...base, fetchedAt: null, status: 'unavailable', reason: 'Artificial Analysis credentials are not configured. View the official source for published results.', observations: [] };
    const memo = memory.get(provider);
    if (memo && memo.expiresAt > now.getTime()) return memo.data;
    const running = pending.get(provider);
    if (running) return running;
    const work = (async (): Promise<BenchmarkProviderData> => {
      const cache = options.cache === undefined ? getBenchmarkCache() : options.cache;
      const cached = await readProviderCache(cache, provider, now.getTime());
      if (cached) {
        // Redis owns the original expiry; keep the process memo short on a cache hit.
        memory.set(provider, { data: cached, expiresAt: now.getTime() + 60000 });
        return cached;
      }
      let data: BenchmarkProviderData;
      let ttl = SUCCESS_TTL_SECONDS;
      try {
        const observations = provider === 'artificial-analysis'
          ? await fetchArtificialAnalysis(apiKey!, fetchedAt, options.fetcher)
          : provider === 'design-arena' ? await fetchDesignArena(fetchedAt, options.fetcher) : await fetchVals(fetchedAt, options.fetcher);
        data = { ...base, observations, status: observations.length ? 'available' : 'unavailable', reason: observations.length ? null : 'The official source contains no usable numeric observations.' };
      } catch (error) {
        ttl = error instanceof BenchmarkHttpError && error.status === 429 ? 24 * 60 * 60 : FAILURE_TTL_SECONDS;
        const reason = error instanceof BenchmarkHttpError
          ? `The official source returned HTTP ${error.status}. Published results may still be viewed at the source.`
          : 'The official source could not be retrieved or its structured data did not match the verified schema.';
        data = { ...base, observations: [], status: 'error', reason };
      }
      memory.set(provider, { data, expiresAt: now.getTime() + ttl * 1000 });
      // Cache exclusively public provider rows. No names, facts, sources or results from a comparison enter this cache.
      await writeProviderCache(cache, data, ttl, now.getTime());
      return data;
    })();
    pending.set(provider, work);
    try { return await work; } finally { pending.delete(provider); }
  }
  return async function load(result: BenchmarkComparisonInput): Promise<ComparisonBenchmarks> {
    const persisted = readComparisonBenchmarkSnapshot(result);
    if (persisted) return persisted;
    const providers = await Promise.all(BENCHMARK_PROVIDERS.map(provider => loadProvider(provider)));
    return getComparisonBenchmarks(result, providers);
  };
}

/** Parent pipeline and older-comparison endpoint entry point. No AI calls or additional service subscriptions. */
export const loadComparisonBenchmarks = createBenchmarkLoader();
