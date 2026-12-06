import { z } from 'zod';
import type { BenchmarkObservation } from '../../../src/lib/ai-benchmarks.js';
import { ARTIFICIAL_ANALYSIS_API_URL, MAX_AA_PAGES, fetchOfficialText, type BenchmarkFetch } from './http.js';

// Validated against the official OpenAPI /api/v2/openapi, retrieved 2026-12-03.
const envelope = z.object({
  tier: z.enum(['free', 'pro', 'commercial']), intelligence_index_version: z.number().finite(),
  pagination: z.object({ page: z.number().int().positive(), page_size: z.number().int().positive(), total_pages: z.number().int().nonnegative(), has_more: z.boolean() }),
  data: z.array(z.unknown()).max(1000),
});
const modelSchema = z.object({ id: z.string().min(1).max(300), name: z.string().min(1).max(300), evaluations: z.record(z.string(), z.unknown()) });
const indices: Record<string, string> = {
  artificial_analysis_intelligence_index: 'Intelligence Index',
  artificial_analysis_finance_and_accounting_index: 'Finance & Accounting Index',
  artificial_analysis_strategy_and_ops_index: 'Strategy & Operations Index',
  artificial_analysis_legal_index: 'Legal Index',
  artificial_analysis_healthcare_and_medical_index: 'Healthcare & Medical Index',
  artificial_analysis_engineering_index: 'Engineering Index',
  artificial_analysis_economics_index: 'Economics Index',
};
export function parseArtificialAnalysisPage(value: unknown, fetchedAt: string): { observations: BenchmarkObservation[]; hasMore: boolean; page: number; version: string } {
  const parsed = envelope.parse(value);
  const version = String(parsed.intelligence_index_version);
  const observations: BenchmarkObservation[] = [];
  for (const raw of parsed.data) {
    const parsedModel = modelSchema.safeParse(raw);
    if (!parsedModel.success) continue;
    const model = parsedModel.data;
    for (const [key, label] of Object.entries(indices)) {
      const score = model.evaluations[key];
      if (typeof score !== 'number' || !Number.isFinite(score)) continue;
      observations.push({ provider: 'artificial-analysis', modelName: model.name, modelId: model.id, metric: { key, label }, value: score,
        unit: 'score', direction: 'higher', sourceUrl: 'https://artificialanalysis.ai/leaderboards/models', fetchedAt, observedAt: null,
        version, cohort: `language-models-free:${fetchedAt}`, methodology: 'https://artificialanalysis.ai/methodology/intelligence-benchmarking', provenance: 'provider' });
    }
  }
  return { observations, page: parsed.pagination.page, hasMore: parsed.pagination.has_more, version };
}
export async function fetchArtificialAnalysis(apiKey: string, fetchedAt: string, fetcher?: BenchmarkFetch): Promise<BenchmarkObservation[]> {
  const observations: BenchmarkObservation[] = [];
  const signal = AbortSignal.timeout(6000);
  let version: string | null = null;
  for (let page = 1; page <= MAX_AA_PAGES; page++) {
    const text = await fetchOfficialText(`${ARTIFICIAL_ANALYSIS_API_URL}?page=${page}`, { apiKey, fetcher, signal });
    const parsed = parseArtificialAnalysisPage(JSON.parse(text), fetchedAt);
    if (parsed.page !== page || (version !== null && parsed.version !== version)) throw new Error('Benchmark pagination changed during retrieval.');
    version = parsed.version;
    observations.push(...parsed.observations);
    if (!parsed.hasMore) return observations;
  }
  // Partial pages cannot claim a complete provider cohort.
  throw new Error('Benchmark provider exceeded the supported page limit.');
}
