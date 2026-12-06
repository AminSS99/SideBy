import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getComparisonBenchmarks } from '../../../../src/lib/ai-benchmarks.js';
const id = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';
const record = { entities: { a: { name: 'GPT-5.1' }, b: { name: 'Claude Sonnet 4.5' } } };
const access = vi.fn();
const select = vi.fn();
const load = vi.fn();
const auth = vi.fn();
vi.mock('../../auth.js', () => ({ requireAuth: (...args: unknown[]) => auth(...args) }));
vi.mock('../../db-auth.js', () => ({ canAccessComparison: (...args: unknown[]) => access(...args) }));
vi.mock('../../../../src/db/index.js', () => ({ createDbClient: () => ({ select: (...args: unknown[]) => select(...args) }) }));
vi.mock('../index.js', () => ({ loadComparisonBenchmarks: (...args: unknown[]) => load(...args) }));
vi.mock('../../sideby.js', () => ({ sendJson: (res: VercelResponse, data: unknown, status = 200) => res.status(status).json(data) }));
function response() {
  const headers: Record<string, string> = {};
  let status = 200;
  let body: unknown;
  const res = { setHeader: (key: string, value: string) => { headers[key] = value; }, status: (value: number) => { status = value; return res; }, json: (value: unknown) => { body = value; return res; } };
  return { res: res as unknown as VercelResponse, headers, get status() { return status; }, get body() { return body as Record<string, unknown>; } };
}
const request = (patch: Partial<VercelRequest> = {}) => ({ method: 'GET', query: { id }, headers: {}, ...patch }) as VercelRequest;
function rows(value: unknown[]) { const chain = { from: () => chain, where: () => chain, limit: async () => value }; return chain; }
beforeEach(() => { vi.clearAllMocks(); auth.mockResolvedValue({ userId: 'user_1' }); access.mockResolvedValue(true); select.mockReturnValue(rows([{ result: record, status: 'completed' }])); load.mockResolvedValue(getComparisonBenchmarks(record)); });

describe('benchmark endpoint access and snapshots', () => {
  it('blocks strangers before reading results or making provider requests', async () => {
    access.mockResolvedValue(false);
    const { default: handler } = await import('../../../_routes/comparisons/[id]/benchmarks.js');
    const r = response(); await handler(request(), r.res);
    expect(r.status).toBe(404); expect(select).not.toHaveBeenCalled(); expect(load).not.toHaveBeenCalled();
    expect(r.headers['Cache-Control']).toBe('private, no-store');
  });
  it('requires authentication before checking access', async () => {
    auth.mockRejectedValue(Object.assign(new Error('Unauthorized'), { statusCode: 401 }));
    const { default: handler } = await import('../../../_routes/comparisons/[id]/benchmarks.js');
    const r = response(); await handler(request(), r.res);
    expect(r.status).toBe(401); expect(access).not.toHaveBeenCalled(); expect(load).not.toHaveBeenCalled();
  });
  it('serves historical snapshots without touching live provider data', async () => {
    select.mockReturnValue(rows([{ result: { ...record, benchmarks: getComparisonBenchmarks(record) }, status: 'completed' }]));
    const { default: handler } = await import('../../../_routes/comparisons/[id]/benchmarks.js');
    const r = response(); await handler(request(), r.res);
    expect(r.status).toBe(200); expect(r.body.comparisonId).toBe(id); expect(load).not.toHaveBeenCalled();
    expect(r.headers.Vary).toBe('Authorization, Cookie');
  });
  it('loads verified provider evidence for older completed reports', async () => {
    const { default: handler } = await import('../../../_routes/comparisons/[id]/benchmarks.js');
    const r = response(); await handler(request(), r.res);
    expect(r.status).toBe(200); expect(r.body.entities).toEqual(getComparisonBenchmarks(record).entities); expect(load).toHaveBeenCalledWith(record);
  });
  it('rejects incomplete jobs and malformed ids without upstream calls', async () => {
    select.mockReturnValue(rows([{ result: record, status: 'running' }]));
    const { default: handler } = await import('../../../_routes/comparisons/[id]/benchmarks.js');
    const r = response(); await handler(request(), r.res); expect(r.status).toBe(409);
    const malformed = response(); await handler(request({ query: { id: 'not-an-id' } }), malformed.res); expect(malformed.status).toBe(404);
    expect(load).not.toHaveBeenCalled();
  });
  it('returns 405 for writes and sanitizes unexpected database errors', async () => {
    const { default: handler } = await import('../../../_routes/comparisons/[id]/benchmarks.js');
    const r = response(); await handler(request({ method: 'POST' }), r.res); expect(r.status).toBe(405); expect(r.headers.Allow).toBe('GET');
    select.mockImplementation(() => { throw new Error('postgres://SECRET'); });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = response(); await handler(request(), failure.res); spy.mockRestore();
    expect(failure.status).toBe(500); expect(JSON.stringify(failure.body)).not.toContain('SECRET');
  });
});
