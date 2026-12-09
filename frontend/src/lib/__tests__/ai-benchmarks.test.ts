import { describe, expect, it } from 'vitest';
import { getComparisonBenchmarks, normalizeBenchmarkModelName, readComparisonBenchmarkSnapshot, type BenchmarkObservation, type BenchmarkProviderData } from '../ai-benchmarks';

const observation = (patch: Partial<BenchmarkObservation> = {}): BenchmarkObservation => ({
  provider: 'vals', modelName: 'GPT-5.1', modelId: 'openai/gpt-5.1', metric: { key: 'vals_index:overall', label: 'Vals Index' }, value: 0,
  unit: '%', direction: 'higher', sourceUrl: 'https://www.vals.ai/benchmarks/vals_index', fetchedAt: '2026-12-03T00:00:00.000Z', observedAt: '2026-12-02',
  version: '2.2', cohort: 'overall', methodology: null, provenance: 'provider', ...patch,
});
const data = (observations: BenchmarkObservation[]): BenchmarkProviderData => ({ provider: 'vals', observations, status: 'available', reason: null, sourceUrl: 'https://www.vals.ai/benchmarks/vals_index', fetchedAt: '2026-12-03T00:00:00.000Z', sourceLinks: [] });
const result = { entities: { a: { name: 'GPT-5.1' }, b: { name: 'Claude Sonnet 4.5' } }, sources: [] };

describe('benchmark evidence matching and comparability', () => {
  it('retains zero and pairs exact model variants from one benchmark version', () => {
    const got = getComparisonBenchmarks(result, [data([observation(), observation({ modelName: 'Claude Sonnet 4.5', modelId: 'anthropic/claude-sonnet-4.5', value: 71 })])]);
    expect(got.entities.a.observations[0].value).toBe(0);
    expect(got.comparableMetrics).toHaveLength(1);
    expect(got.comparableMetrics[0].b.value).toBe(71);
  });
  it.each(['GPT-5.1 Thinking', 'GPT-5.1-2026-01-01', 'GPT-5.10', 'GPT-51', 'ChatGPT'])('rejects the ambiguous or different release %s', (name) => {
    expect(getComparisonBenchmarks({ entities: { a: { name }, b: { name: 'Claude' } } }, [data([observation()])]).entities.a.matched).toBe(false);
  });
  it('preserves decimal boundaries while allowing presentation separators', () => {
    expect(normalizeBenchmarkModelName(' GPT–5.1 (Thinking) ')).toBe(normalizeBenchmarkModelName('gpt-5.1-thinking'));
    expect(normalizeBenchmarkModelName('GPT-5.1')).not.toBe(normalizeBenchmarkModelName('GPT-51'));
  });
  it.each([
    { provider: 'design-arena' as const, sourceUrl: 'https://www.designarena.ai/leaderboard' },
    { version: '2.3' }, { cohort: 'finance' }, { unit: 'score' }, { direction: 'lower' as const }, { version: null, cohort: null },
  ])('never compares incompatible observations %j', (patch) => {
    const b = observation({ modelName: 'Claude Sonnet 4.5', modelId: 'claude-sonnet-4.5', ...patch });
    const got = getComparisonBenchmarks(result, [data([observation(), b])]);
    expect(got.comparableMetrics).toHaveLength(0);
  });
  it('reports missing entities without throwing or attaching observations', () => {
    const got = getComparisonBenchmarks({ entities: { a: { name: 'GPT-5.1' } } }, [data([observation()])]);
    expect(got.entities.b.name).toBeNull();
    expect(got.entities.b.observations).toEqual([]);
    expect(got.warnings.length).toBeGreaterThan(0);
  });
  it('retains identical numbers from different methodologies as separate measurements', () => {
    const rows = [observation({ methodology: 'method-a' }), observation({ methodology: 'method-b' })];
    const got = getComparisonBenchmarks(result, [data(rows)]);
    expect(got.entities.a.observations).toHaveLength(2);
    expect(got.entities.a.observations.map(row => row.methodology)).toEqual(['method-a', 'method-b']);
  });
  it('rejects malformed, null, non-finite and foreign-origin observations', () => {
    const invalid = [null, NaN, Infinity, '20'].map(value => observation({ value: value as number }));
    invalid.push(observation({ sourceUrl: 'https://vals.ai.evil.test/benchmark' }));
    invalid.push(observation({ sourceUrl: 'https://www.vals.ai@evil.test/benchmark' }));
    const got = getComparisonBenchmarks(result, [data(invalid)]);
    expect(got.entities.a.observations).toEqual([]);
  });
  it('returns cited official links when numerical evidence is unavailable, without parsing unrelated numbers', () => {
    const got = getComparisonBenchmarks({ ...result, sources: [{ title: 'GPT-5.1 scored 90', url: 'https://www.vals.ai/benchmarks/vals_index' }, { title: 'Fake', url: 'https://vals.ai.evil.test/' }], categories: [{ name: 'AI', facts: [{ entity: 'a', label: 'Score', value: '90', sourceUrl: 'https://www.vals.ai/benchmarks/vals_index' }] }] });
    expect(got.entities.a.observations).toEqual([]);
    expect(got.providers.find(p => p.provider === 'vals')?.sourceLinks).toEqual(['https://www.vals.ai/benchmarks/vals_index']);
  });
});


describe('historical snapshot validation', () => {
  it('keeps captured scores and scope when rebuilding a historical snapshot', () => {
    const snapshot = getComparisonBenchmarks(result, [data([observation(), observation({ modelName: 'Claude Sonnet 4.5', modelId: 'anthropic/claude-sonnet-4.5', value: 71 })])]);
    const got = readComparisonBenchmarkSnapshot({ ...result, benchmarks: snapshot });
    expect(got?.comparableMetrics[0].a.value).toBe(0);
    expect(got?.comparableMetrics[0].b.value).toBe(71);
    expect(got?.comparableMetrics[0].a.fetchedAt).toBe('2026-12-03T00:00:00.000Z');
  });
  it('rejects snapshots for different entity variants and malformed stored evidence', () => {
    const snapshot = getComparisonBenchmarks(result, [data([observation()])]);
    expect(readComparisonBenchmarkSnapshot({ entities: { a: { name: 'GPT-5.1 Thinking' }, b: result.entities.b }, benchmarks: snapshot })).toBeNull();
    expect(readComparisonBenchmarkSnapshot({ ...result, benchmarks: { ...snapshot, providers: [] } })).toBeNull();
  });
  it('rejects conflicting releases sharing a display name instead of choosing a row', () => {
    const got = getComparisonBenchmarks(result, [data([observation(), observation({ modelId: 'other-release', value: 83 })])]);
    expect(got.entities.a.observations).toEqual([]);
    expect(got.warnings.some(warning => warning.includes('multiple vals model releases'))).toBe(true);
  });
  it('does not pair different published dates or conflicting same-scope scores', () => {
    const b = observation({ modelName: 'Claude Sonnet 4.5', modelId: 'claude-sonnet-4.5', value: 71 });
    expect(getComparisonBenchmarks(result, [data([observation(), { ...b, observedAt: '2026-12-01' }])]).comparableMetrics).toEqual([]);
    expect(getComparisonBenchmarks(result, [data([observation(), observation({ value: 81 }), b])]).comparableMetrics).toEqual([]);
  });
});
