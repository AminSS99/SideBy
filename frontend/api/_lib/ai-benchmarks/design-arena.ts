import { z } from 'zod';
import type { BenchmarkObservation } from '../../../src/lib/ai-benchmarks.js';
import { nextFlightRecords, findObjectsWithKey } from './structured-pages.js';
import { DESIGN_ARENA_URL, fetchOfficialText, type BenchmarkFetch } from './http.js';

const boardSchema = z.object({
  arenaType: z.string().min(1), category: z.string().min(1), variationName: z.string().min(1),
  inputModality: z.string().optional(), subcategory: z.string().optional(), data: z.array(z.unknown()).max(1000),
});
const seedSchema = z.object({ boards: z.array(z.unknown()).max(100), registry: z.object({ models: z.record(z.string(), z.unknown()) }) });
const modelSchema = z.object({ id: z.string().min(1).max(300), displayName: z.string().min(1).max(300) });
const rowSchema = z.object({ modelId: z.string().min(1), elo: z.number().finite(), battles: z.number().int().positive() });

/** Official leaderboard seed contains Elo in `elo`, including the specially labelled HII score. */
export function parseDesignArenaPage(html: string, fetchedAt: string): BenchmarkObservation[] {
  const roots = nextFlightRecords(html).flatMap(record => findObjectsWithKey(record, 'seed'));
  const observations: BenchmarkObservation[] = [];
  let found = false;
  for (const root of roots) {
    const parsedSeed = seedSchema.safeParse(root.seed);
    if (!parsedSeed.success) continue;
    found = true;
    for (const rawBoard of parsedSeed.data.boards) {
      const parsedBoard = boardSchema.safeParse(rawBoard);
      if (!parsedBoard.success) continue;
      const board = parsedBoard.data;
      // Only validated board types are supported; router/agent cohorts are not substituted for models.
      if (board.arenaType !== 'models' || board.variationName !== 'public') continue;
      const humanIndex = board.category === 'human-intelligence-index';
      if (!humanIndex && board.category !== 'website') continue;
      for (const raw of board.data) {
        const parsedRow = rowSchema.safeParse(raw);
        if (!parsedRow.success) continue;
        const row = parsedRow.data;
        const model = modelSchema.safeParse(parsedSeed.data.registry.models[row.modelId]);
        if (!model.success || model.data.id !== row.modelId) continue;
        observations.push({ provider: 'design-arena', modelName: model.data.displayName, modelId: row.modelId,
          metric: { key: `${board.category}:${humanIndex ? 'score' : 'elo'}`, label: humanIndex ? 'Human Intelligence Index' : 'Website Design Elo' },
          value: row.elo, unit: humanIndex ? 'score' : 'Elo', direction: 'higher', sourceUrl: DESIGN_ARENA_URL, fetchedAt, observedAt: null, version: null,
          // Live ranking cohorts change over time; pair only rows captured in this same snapshot.
          cohort: [board.arenaType, board.category, board.variationName, board.inputModality ?? '', board.subcategory ?? '', fetchedAt].join(':'),
          methodology: humanIndex ? 'https://www.designarena.ai/blog/introducing-intelligence' : 'https://www.designarena.ai/leaderboard', provenance: 'provider' });
      }
    }
  }
  if (!found) throw new Error('Design Arena structured leaderboard is unavailable.');
  return observations;
}
export async function fetchDesignArena(fetchedAt: string, fetcher?: BenchmarkFetch): Promise<BenchmarkObservation[]> {
  return parseDesignArenaPage(await fetchOfficialText(DESIGN_ARENA_URL, { fetcher }), fetchedAt);
}
