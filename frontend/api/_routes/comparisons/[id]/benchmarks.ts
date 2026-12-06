/** GET /api/comparisons/:id/benchmarks — exact-model official benchmark evidence. */
import { eq } from 'drizzle-orm';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createDbClient } from '../../../../src/db/index.js';
import { comparisons } from '../../../../src/db/schema.js';
import { readComparisonBenchmarkSnapshot, type BenchmarkComparisonInput } from '../../../../src/lib/ai-benchmarks.js';
import { requireAuth } from '../../../_lib/auth.js';
import { canAccessComparison } from '../../../_lib/db-auth.js';
import { loadComparisonBenchmarks } from '../../../_lib/ai-benchmarks/index.js';
import { sendJson } from '../../../_lib/sideby.js';
import { httpError, methodNotAllowed, requireUuidParam, sendRouteError } from '../../../_lib/route-utils.js';

export default async function handler(request: VercelRequest, response: VercelResponse) {
  response.setHeader('Cache-Control', 'private, no-store');
  response.setHeader('Vary', 'Authorization, Cookie');
  if (request.method !== 'GET') return methodNotAllowed(response, ['GET']);
  try {
    const auth = await requireAuth(request);
    const id = requireUuidParam(request, 'id', 'Comparison');
    const db = createDbClient();
    // Authorize before reading stored facts/snapshots or initiating any provider requests.
    if (!(await canAccessComparison(db, auth.userId, id))) throw httpError(404, 'Comparison not found.');
    const [row] = await db.select({ result: comparisons.result, status: comparisons.status }).from(comparisons).where(eq(comparisons.id, id)).limit(1);
    if (!row) throw httpError(404, 'Comparison not found.');
    if (row.status !== 'completed' || !row.result) throw httpError(409, 'Benchmarks are available once research has finished.', 'NOT_READY');
    const result = row.result as BenchmarkComparisonInput;
    const benchmarks = readComparisonBenchmarkSnapshot(result) ?? await loadComparisonBenchmarks(result);
    return sendJson(response, { comparisonId: id, ...benchmarks });
  } catch (error) {
    return sendRouteError(response, error, 'Unable to load comparison benchmarks.');
  }
}
