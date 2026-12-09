import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBenchmarkLoader } from '../index.js';
import { readProviderCache, writeProviderCache, type BenchmarkCache } from '../cache.js';
import { parseValsPage } from '../vals.js';
import type { BenchmarkProviderData } from '../../../../src/lib/ai-benchmarks.js';
const valsHtml = readFileSync(new URL('./fixtures/vals.html', import.meta.url), 'utf8');
const designHtml = readFileSync(new URL('./fixtures/design-arena.html', import.meta.url), 'utf8');
const now = () => new Date('2026-12-03T00:00:00.000Z');
const result = { entities: { a: { name: 'Claude Fable 5.2' }, b: { name: 'Claude Sonnet 5.5' } }, sources: [{ url: 'https://private.test/do-not-share' }] };
afterEach(() => vi.unstubAllEnvs());

it('shows AA credential absence explicitly, with live public Vals and Design observations', async () => {
  const urls: string[] = [];
  const load = createBenchmarkLoader({ cache: null, now, getArtificialAnalysisKey: () => undefined, fetcher: async (url, init) => {
    urls.push(String(url));
    expect(init?.redirect).toBe('error');
    expect((init?.headers as Record<string, string>)['x-api-key']).toBeUndefined();
    return new Response(String(url).includes('designarena') ? designHtml : valsHtml);
  } });
  const got = await load(result);
  expect(got.providers.find(p => p.provider === 'artificial-analysis')).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('credentials are not configured') });
  expect(got.entities.a.observations.map(o => o.provider).sort()).toEqual(['design-arena', 'vals']);
  expect(got.comparableMetrics).toHaveLength(1);
  expect(urls).toHaveLength(2);
});

it('does not put comparison facts or entity names into the shared provider cache', async () => {
  const saved = new Map<string, string>();
  const cache: BenchmarkCache = { get: async key => saved.get(key) ?? null, set: async (key, value) => { saved.set(key, value); } };
  let calls = 0;
  const load = createBenchmarkLoader({ cache, now, getArtificialAnalysisKey: () => undefined, fetcher: async url => { calls++; return new Response(String(url).includes('designarena') ? designHtml : valsHtml); } });
  await load({ ...result, entities: { a: { name: 'PRIVATE ENTITY' }, b: { name: 'OTHER PRIVATE ENTITY' } } });
  const got = await load(result);
  expect(calls).toBe(2);
  expect(got.entities.a.matched).toBe(true);
  const publicData = await readProviderCache(cache, 'vals', now().getTime());
  expect(JSON.stringify(publicData)).not.toContain('PRIVATE ENTITY');
  expect(JSON.stringify(publicData)).not.toContain('private.test');
});

it('returns provider failures as unavailable evidence without leaking upstream body or credentials', async () => {
  const load = createBenchmarkLoader({ cache: null, now, getArtificialAnalysisKey: () => 'SUPER_SECRET', fetcher: async () => new Response('SUPER_SECRET upstream failure', { status: 429 }) });
  const got = await load(result);
  expect(got.entities.a.observations).toEqual([]);
  expect(got.providers.every(p => p.status === 'error')).toBe(true);
  expect(JSON.stringify(got)).not.toContain('SUPER_SECRET');
});

describe('cache validity', () => {
  const providerData: BenchmarkProviderData = { provider: 'vals', status: 'available', reason: null, sourceUrl: 'https://www.vals.ai/benchmarks/vals_index', sourceLinks: [], fetchedAt: now().toISOString(), observations: parseValsPage(valsHtml, now().toISOString()) };
  it('validates and expires compressed public snapshots', async () => {
    let saved: unknown;
    const cache: BenchmarkCache = { get: async () => saved, set: async (_key, value) => { saved = value; } };
    await writeProviderCache(cache, providerData, 60, now().getTime());
    expect((await readProviderCache(cache, 'vals', now().getTime()))?.observations[0].value).toBe(70.059);
    expect(await readProviderCache(cache, 'vals', now().getTime() + 61000)).toBeNull();
    expect(await readProviderCache(cache, 'design-arena', now().getTime())).toBeNull();
    saved = 'not valid gzip';
    expect(await readProviderCache(cache, 'vals', now().getTime())).toBeNull();
  });
});
