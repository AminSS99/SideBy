/** Public benchmark contract. This module contains no credentials or network code. */
import { z } from 'zod';

export const BENCHMARK_PROVIDERS = ['artificial-analysis', 'design-arena', 'vals'] as const;
export type BenchmarkProviderId = typeof BENCHMARK_PROVIDERS[number];
export const BENCHMARK_PROVIDER_URLS: Record<BenchmarkProviderId, string> = {
  'artificial-analysis': 'https://artificialanalysis.ai/leaderboards/models',
  'design-arena': 'https://www.designarena.ai/leaderboard',
  vals: 'https://www.vals.ai/benchmarks/vals_index',
};

/** Exact official hosts only; provider links never become fetch targets. */
export function benchmarkProviderForUrl(value: string): BenchmarkProviderId | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const hosts: Record<string, BenchmarkProviderId> = {
      'artificialanalysis.ai': 'artificial-analysis', 'www.artificialanalysis.ai': 'artificial-analysis',
      'designarena.ai': 'design-arena', 'www.designarena.ai': 'design-arena',
      'vals.ai': 'vals', 'www.vals.ai': 'vals',
    };
    return hosts[url.hostname] ?? null;
  } catch { return null; }
}

const timestamp = z.string().min(1).max(64).refine(value => Number.isFinite(Date.parse(value)));
const nullableText = z.string().trim().min(1).max(2000).nullable();
export const BenchmarkObservationSchema = z.object({
  provider: z.enum(BENCHMARK_PROVIDERS),
  modelName: z.string().trim().min(1).max(300),
  modelId: z.string().trim().min(1).max(300),
  metric: z.object({ key: z.string().trim().min(1).max(300), label: z.string().trim().min(1).max(300) }),
  value: z.number().finite(),
  unit: z.string().trim().min(1).max(60),
  direction: z.enum(['higher', 'lower']),
  sourceUrl: z.string().max(2000),
  fetchedAt: timestamp,
  observedAt: timestamp.nullable(),
  version: nullableText,
  cohort: nullableText,
  methodology: nullableText,
  provenance: z.enum(['provider', 'cited-source']),
}).refine(row => benchmarkProviderForUrl(row.sourceUrl) === row.provider, { message: 'Source must belong to the benchmark provider.' });
export type BenchmarkObservation = z.infer<typeof BenchmarkObservationSchema>;

export const BenchmarkProviderStatusSchema = z.object({
  provider: z.enum(BENCHMARK_PROVIDERS),
  status: z.enum(['available', 'unavailable', 'error']),
  reason: z.string().max(2000).nullable(),
  sourceUrl: z.string().max(2000),
  fetchedAt: timestamp.nullable(),
  sourceLinks: z.array(z.string().max(2000)).max(100),
}).refine(row => benchmarkProviderForUrl(row.sourceUrl) === row.provider && row.sourceLinks.every(url => benchmarkProviderForUrl(url) === row.provider));
export type BenchmarkProviderStatus = z.infer<typeof BenchmarkProviderStatusSchema>;
export type BenchmarkProviderData = BenchmarkProviderStatus & { observations: BenchmarkObservation[] };
export type BenchmarkEntity = { name: string | null; matched: boolean; observations: BenchmarkObservation[] };
export type ComparableBenchmarkMetric = {
  provider: BenchmarkProviderId;
  metric: BenchmarkObservation['metric'];
  unit: string;
  direction: BenchmarkObservation['direction'];
  a: BenchmarkObservation;
  b: BenchmarkObservation;
};
export type ComparisonBenchmarks = {
  entities: { a: BenchmarkEntity; b: BenchmarkEntity };
  comparableMetrics: ComparableBenchmarkMetric[];
  providers: BenchmarkProviderStatus[];
  warnings: string[];
};
export type BenchmarkComparisonInput = {
  entities?: { a?: { name?: string | null }; b?: { name?: string | null } };
  sources?: Array<{ url?: string; title?: string }>;
  categories?: Array<{ name?: string; facts?: Array<{ entity?: string; label?: string; value?: string; sourceUrl?: string }> }>;
  benchmarks?: unknown;
};

/** Keep dots between version digits. Never remove variant, date, or release tokens. */
export function normalizeBenchmarkModelName(name: string): string {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, ' ').replace(/\.(?!\d)|(?<!\d)\./g, ' ').replace(/\s+/g, ' ').trim();
}

export function benchmarkObservationMatches(name: string, row: BenchmarkObservation): boolean {
  const normalized = normalizeBenchmarkModelName(name);
  return normalized.length > 0 && [row.modelName, row.modelId].some(value => normalizeBenchmarkModelName(value) === normalized);
}

export function areBenchmarksComparable(a: BenchmarkObservation, b: BenchmarkObservation): boolean {
  return a.provider === b.provider && a.metric.key === b.metric.key && a.unit === b.unit && a.direction === b.direction
    && a.version === b.version && a.cohort === b.cohort && a.methodology === b.methodology
    && a.observedAt === b.observedAt && Boolean(a.version || a.cohort);
}

/** Pure matching: source text is linked, never mined for guessed numeric scores. */
export function getComparisonBenchmarks(result: BenchmarkComparisonInput | null | undefined, providerData: readonly BenchmarkProviderData[] = []): ComparisonBenchmarks {
  const warnings: string[] = [];
  const entities = Object.fromEntries((['a', 'b'] as const).map(key => {
    const name = result?.entities?.[key]?.name?.trim() || null;
    if (!name) warnings.push(`Entity ${key.toUpperCase()} is missing; benchmark matching is unavailable.`);
    return [key, { name, matched: false, observations: [] as BenchmarkObservation[] }];
  })) as ComparisonBenchmarks['entities'];
  const providers = BENCHMARK_PROVIDERS.map(provider => {
    const input = providerData.find(data => data.provider === provider);
    const parsedStatus = BenchmarkProviderStatusSchema.safeParse(input);
    const status: BenchmarkProviderStatus = parsedStatus.success ? parsedStatus.data : {
      provider, status: 'unavailable', reason: 'No verified benchmark data is available.', sourceUrl: BENCHMARK_PROVIDER_URLS[provider], fetchedAt: null, sourceLinks: [],
    };
    const citedLinks = (result?.sources ?? []).map(source => source.url).filter((url): url is string => typeof url === 'string' && benchmarkProviderForUrl(url) === provider);
    status.sourceLinks = [...new Set([...status.sourceLinks, ...citedLinks])].slice(0, 100);
    const rows = (input?.observations ?? []).slice(0, 10000).flatMap(row => {
      const parsed = BenchmarkObservationSchema.safeParse(row);
      return parsed.success && parsed.data.provider === provider ? [parsed.data] : [];
    });
    for (const key of ['a', 'b'] as const) {
      const entity = entities[key];
      if (!entity.name) continue;
      const matches = rows.filter(row => benchmarkObservationMatches(entity.name!, row));
      // A display name shared by multiple releases is ambiguous, even if the scores agree.
      const ids = new Set(matches.map(row => row.modelId));
      if (ids.size > 1) {
        warnings.push(`${entity.name}: multiple ${provider} model releases match; select an exact model identifier.`);
        continue;
      }
      const seen = new Set<string>();
      entity.observations.push(...matches.filter(row => {
        const id = JSON.stringify([row.metric.key, row.unit, row.direction, row.version, row.cohort, row.methodology, row.observedAt, row.value]);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      }));
      entity.matched = entity.observations.length > 0;
    }
    return status;
  });
  const comparableMetrics: ComparableBenchmarkMetric[] = [];
  for (const a of entities.a.observations) {
    const matches = entities.b.observations.filter(b => areBenchmarksComparable(a, b));
    // Conflicting scores within one scope are not silently resolved.
    const left = entities.a.observations.filter(row => areBenchmarksComparable(a, row));
    if (matches.length === 1 && left.length === 1) comparableMetrics.push({ provider: a.provider, metric: a.metric, unit: a.unit, direction: a.direction, a, b: matches[0] });
  }
  if (!comparableMetrics.length) warnings.push('No directly comparable benchmark metrics are available for these exact models.');
  return { entities, comparableMetrics, providers, warnings };
}

const entitySchema = z.object({ name: z.string().nullable(), matched: z.boolean(), observations: z.array(BenchmarkObservationSchema).max(10000) });
const snapshotSchema = z.object({
  entities: z.object({ a: entitySchema, b: entitySchema }),
  comparableMetrics: z.array(z.object({ provider: z.enum(BENCHMARK_PROVIDERS), metric: z.object({ key: z.string(), label: z.string() }), unit: z.string(), direction: z.enum(['higher', 'lower']), a: BenchmarkObservationSchema, b: BenchmarkObservationSchema })).max(10000),
  providers: z.array(BenchmarkProviderStatusSchema).length(3), warnings: z.array(z.string()).max(1000),
});

/** Reject mismatched or malformed persisted JSON; never trust stored pairs over the evidence. */
export function readComparisonBenchmarkSnapshot(result: BenchmarkComparisonInput): ComparisonBenchmarks | null {
  const parsed = snapshotSchema.safeParse(result.benchmarks);
  if (!parsed.success) return null;
  const snapshot = parsed.data;
  if (snapshot.entities.a.name !== (result.entities?.a?.name?.trim() || null) || snapshot.entities.b.name !== (result.entities?.b?.name?.trim() || null)) return null;
  if (new Set(snapshot.providers.map(provider => provider.provider)).size !== 3) return null;
  return getComparisonBenchmarks(result, snapshot.providers.map(provider => ({ ...provider, observations: [...snapshot.entities.a.observations, ...snapshot.entities.b.observations].filter(row => row.provider === provider.provider) })));
}
