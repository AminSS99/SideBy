import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseArtificialAnalysisPage } from '../artificial-analysis.js';
import { parseDesignArenaPage } from '../design-arena.js';
import { parseValsPage } from '../vals.js';
import { fetchOfficialText } from '../http.js';
const fetchedAt = '2026-12-03T00:00:00.000Z';
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}.html`, import.meta.url), 'utf8');
// Example comes from the official /api/v2/openapi Free-model response, not an undocumented guessed endpoint.
const aa = () => ({ tier: 'free', intelligence_index_version: 5, pagination: { page: 1, page_size: 200, total_pages: 2, has_more: true }, data: [{ id: 'cd684ea4-b475-4269-b001-d469d06d8a7a', name: 'GLM-5.3 (Max)', slug: 'glm-5-3', release_date: '2026-08-18', model_creator: { id: '67437eb6-7dc1-4e93-befd-22c8b8ec2065', name: 'Z AI', color: '#1c7ff8' }, evaluations: { artificial_analysis_intelligence_index: 32, artificial_analysis_coding_index: null, artificial_analysis_agentic_index: null, artificial_analysis_finance_and_accounting_index: 42, artificial_analysis_strategy_and_ops_index: 47, artificial_analysis_legal_index: 36, artificial_analysis_healthcare_and_medical_index: 39, artificial_analysis_engineering_index: 38, artificial_analysis_economics_index: 39 }, artificial_analysis_intelligence_index_cost: { total_cost: 3495.62, cost_per_task: { total_cost: 5.01 } }, pricing: { price_1m_input_tokens: 1.4, price_1m_output_tokens: 4.4, price_1m_cache_hit_tokens: 0.26, price_1m_cache_write_tokens: null }, performance: { median_output_tokens_per_second: 80, median_time_to_first_token_seconds: 2.22, median_time_to_first_answer_token_seconds: 27.19, median_end_to_end_response_time_seconds: 33.44 }, performance_v3: { mean_output_tokens_per_second: 62, mean_time_to_first_token_seconds: 3.45, mean_time_to_first_answer_token_seconds: 79.11 } }] });

describe('validated official benchmark schemas', () => {
  it('parses AA free tier and records the response version rather than assuming the current docs version', () => {
    const got = parseArtificialAnalysisPage(aa(), fetchedAt);
    expect(got.observations.find(o => o.metric.key === 'artificial_analysis_intelligence_index')).toMatchObject({ value: 32, version: '5', modelName: 'GLM-5.3 (Max)', observedAt: null });
    expect(got.hasMore).toBe(true);
    expect(got.observations.every(o => Number.isFinite(o.value))).toBe(true);
  });
  it('retains AA zero, skips missing evaluations, and rejects a malformed envelope', () => {
    const input = aa(); input.data[0].evaluations.artificial_analysis_intelligence_index = 0;
    expect(parseArtificialAnalysisPage(input, fetchedAt).observations.find(o => o.metric.key === 'artificial_analysis_intelligence_index')?.value).toBe(0);
    expect(parseArtificialAnalysisPage(input, fetchedAt).observations.some(o => o.metric.key === 'artificial_analysis_coding_index')).toBe(false);
    expect(() => parseArtificialAnalysisPage({ data: [] }, fetchedAt)).toThrow();
  });
  it('never coerces malformed AA numeric strings or uses slug to erase the Max variant', () => {
    const input = aa(); (input.data[0].evaluations as unknown as Record<string, unknown>).artificial_analysis_intelligence_index = '32';
    const got = parseArtificialAnalysisPage(input, fetchedAt);
    expect(got.observations.some(o => o.metric.key === 'artificial_analysis_intelligence_index')).toBe(false);
    expect(got.observations.every(o => o.modelId === 'cd684ea4-b475-4269-b001-d469d06d8a7a')).toBe(true);
  });
  it('reads Design Arena RSC seed without executing scripts and labels human intelligence score correctly', () => {
    const got = parseDesignArenaPage(fixture('design-arena'), fetchedAt);
    expect(got[0]).toMatchObject({ provider: 'design-arena', modelName: 'Claude Fable 5.2', value: 54, unit: 'score', observedAt: null });
    expect(got[0].metric.label).toContain('Human Intelligence');
    expect(got[1]).toMatchObject({ modelName: 'Claude Opus 5.5', value: 50 });
    expect(() => parseDesignArenaPage('<script>throw new Error("executed")</script>', fetchedAt)).toThrow();
  });
  it('reads Vals Astro benchmark version, date and exact model registry names', () => {
    const got = parseValsPage(fixture('vals'), fetchedAt);
    expect(got[0]).toMatchObject({ provider: 'vals', modelName: 'Claude Fable 5.2', value: 70.059, unit: '%', version: '2.2', observedAt: '2026-12-02' });
    expect(got[1]).toMatchObject({ modelName: 'Claude Sonnet 5.5', value: 69.449 });
    expect(() => parseValsPage('<astro-island props="{&quot;benchmarkView&quot;:[0,null]}"></astro-island>', fetchedAt)).toThrow();
  });
  it('does not invent scores after public page markup changes', () => {
    expect(() => parseDesignArenaPage('<p>GPT-5 scored 99</p>', fetchedAt)).toThrow();
    expect(() => parseValsPage('<p>GPT-5 scored 99%</p>', fetchedAt)).toThrow();
  });
});

describe('outbound request safety', () => {
  it.each(['http://127.0.0.1/', 'https://www.vals.ai.evil.test/home', 'https://www.vals.ai@127.0.0.1/', 'https://www.vals.ai/benchmarks/untrusted', 'https://artificialanalysis.ai/api/v2/language/models/free?page=999'])('rejects unapproved URL %s before fetching', async url => {
    let called = false;
    await expect(fetchOfficialText(url, { fetcher: async () => { called = true; return new Response(''); } })).rejects.toThrow();
    expect(called).toBe(false);
  });
  it('rejects oversized streamed bodies and upstream errors without exposing their body', async () => {
    await expect(fetchOfficialText('https://www.vals.ai/home', { maxBytes: 3, fetcher: async () => new Response('1234') })).rejects.toThrow(/large/i);
    await expect(fetchOfficialText('https://www.vals.ai/home', { fetcher: async () => new Response('SECRET', { status: 401 }) })).rejects.toThrow('HTTP 401');
  });
});

describe('AA bounded pagination and credentials', () => {
  it('reads all supported pages under one version and sends the key only to the fixed official endpoint', async () => {
    const { fetchArtificialAnalysis } = await import('../artificial-analysis.js');
    const requested: string[] = [];
    const got = await fetchArtificialAnalysis('PRIVATE_KEY', fetchedAt, async (url, init) => {
      const target = String(url); requested.push(target);
      expect(target.startsWith('https://artificialanalysis.ai/api/v2/language/models/free?page=')).toBe(true);
      expect((init?.headers as Record<string, string>)['x-api-key']).toBe('PRIVATE_KEY');
      const page = Number(new URL(target).searchParams.get('page'));
      const body = aa(); body.pagination.page = page; body.pagination.has_more = page === 1;
      if (page === 2) { body.data[0].id = 'second-model'; body.data[0].name = 'Other Exact Model'; }
      return Response.json(body);
    });
    expect(requested).toHaveLength(2);
    expect(got.some(row => row.modelName === 'Other Exact Model')).toBe(true);
  });
  it('rejects changing versions and refuses unbounded page lists', async () => {
    const { fetchArtificialAnalysis } = await import('../artificial-analysis.js');
    await expect(fetchArtificialAnalysis('key', fetchedAt, async url => {
      const body = aa(); body.pagination.page = Number(new URL(String(url)).searchParams.get('page')); body.intelligence_index_version = body.pagination.page === 1 ? 5 : 6;
      return Response.json(body);
    })).rejects.toThrow(/pagination changed/);
    let requests = 0;
    await expect(fetchArtificialAnalysis('key', fetchedAt, async () => {
      const body = aa(); body.pagination.page = ++requests; return Response.json(body);
    })).rejects.toThrow(/page limit/);
    expect(requests).toBe(3);
  });
});
