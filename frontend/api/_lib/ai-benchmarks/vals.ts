import { z } from 'zod';
import type { BenchmarkObservation } from '../../../src/lib/ai-benchmarks.js';
import { astroProps } from './structured-pages.js';
import { VALS_URL, fetchOfficialText, type BenchmarkFetch } from './http.js';

const viewSchema = z.object({ metadata: z.object({
  benchmark: z.string().min(1), slug: z.literal('vals_index'), benchmark_id: z.literal('vals_index'), description: z.string(),
  version: z.union([z.string().min(1), z.number().finite()]), updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), tasks: z.record(z.string(), z.string()),
}), tasks: z.record(z.string(), z.record(z.string(), z.unknown())) });
const displaySchema = z.object({ model: z.string().min(1).max(300), slug: z.string().min(1).max(300) });
const rowSchema = z.object({ accuracy: z.number().finite().min(0).max(100), harness: z.string().nullable() });

export function parseValsPage(html: string, fetchedAt: string): BenchmarkObservation[] {
  const props = astroProps(html);
  const view = props.map(prop => viewSchema.safeParse(prop.benchmarkView)).find(parsed => parsed.success);
  if (!view?.success || !Number.isFinite(Date.parse(view.data.metadata.updated))) throw new Error('Vals structured benchmark data is unavailable.');
  const names = new Map<string, string>();
  for (const prop of props) {
    for (const list of [prop.regularLeaderboardItems, prop.openSourceLeaderboardItems]) {
      if (!Array.isArray(list)) continue;
      for (const raw of list) {
        const row = displaySchema.safeParse(raw);
        if (row.success) names.set(row.data.slug, row.data.model);
      }
    }
  }
  const observations: BenchmarkObservation[] = [];
  const { metadata, tasks } = view.data;
  for (const [task, models] of Object.entries(tasks)) {
    const label = metadata.tasks[task];
    if (!label) continue;
    for (const [modelId, raw] of Object.entries(models)) {
      const row = rowSchema.safeParse(raw);
      if (!row.success) continue;
      // Vals publishes canonical IDs in tasks and the corresponding slash-to-underscore slug in its display registry.
      // Display names are never constructed by replacing version punctuation.
      const modelName = names.get(modelId.replace('/', '_')) ?? modelId;
      observations.push({ provider: 'vals', modelName, modelId, metric: { key: `vals_index:${task}`, label: task === 'overall' ? metadata.benchmark : `${metadata.benchmark}: ${label}` },
        value: row.data.accuracy, unit: '%', direction: 'higher', sourceUrl: 'https://www.vals.ai/benchmarks/vals_index', fetchedAt, observedAt: metadata.updated,
        version: String(metadata.version), cohort: `vals_index:${task}:harness:${row.data.harness ?? 'unspecified'}:${fetchedAt}`,
        methodology: 'https://www.vals.ai/benchmarks/vals_index', provenance: 'provider' });
    }
  }
  return observations;
}
export async function fetchVals(fetchedAt: string, fetcher?: BenchmarkFetch): Promise<BenchmarkObservation[]> {
  return parseValsPage(await fetchOfficialText(VALS_URL, { fetcher }), fetchedAt);
}
