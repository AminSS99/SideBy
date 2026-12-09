/** POST /api/comparisons/:id/images — one-time lazy backfill of entity images for a completed comparison. */
import { and, eq, sql } from 'drizzle-orm';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createDbClient } from '../../../../src/db/index.js';
import { comparisons } from '../../../../src/db/schema.js';
import { readEntityImages, type EntityImage } from '../../../../src/lib/entityImages.js';
import { requireAuth } from '../../../_lib/auth.js';
import { canAccessComparison } from '../../../_lib/db-auth.js';
import { imagesEnabled, resolveEntityImages } from '../../../_lib/entity-images/index.js';
import { redisAcquireLock } from '../../../_lib/redis.js';
import { withRateLimit } from '../../../_lib/route-guard.js';
import { sendJson } from '../../../_lib/sideby.js';
import { httpError, methodNotAllowed, requireUuidParam, sendRouteError } from '../../../_lib/route-utils.js';

type StoredResult = {
  entities?: { a?: { name?: unknown; images?: unknown }; b?: { name?: unknown; images?: unknown } };
  taxonomy?: { category?: unknown };
  imagesCheckedAt?: unknown;
};

const nameOf = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 120) : null);

export default async function handler(request: VercelRequest, response: VercelResponse) {
  response.setHeader('Cache-Control', 'private, no-store');
  response.setHeader('Vary', 'Authorization, Cookie');
  if (request.method !== 'POST') return methodNotAllowed(response, ['POST']);
  try {
    const auth = await requireAuth(request);
    const id = requireUuidParam(request, 'id', 'Comparison');
    const db = createDbClient();
    if (!(await canAccessComparison(db, auth.userId, id))) throw httpError(404, 'Comparison not found.');
    const [row] = await db.select({ result: comparisons.result, status: comparisons.status }).from(comparisons).where(eq(comparisons.id, id)).limit(1);
    if (!row) throw httpError(404, 'Comparison not found.');
    const result = (row.result ?? null) as StoredResult | null;
    const nameA = nameOf(result?.entities?.a?.name);
    const nameB = nameOf(result?.entities?.b?.name);
    if (row.status !== 'completed' || !result || !nameA || !nameB) throw httpError(409, 'Images are available once research has finished.', 'NOT_READY');

    const existing = { a: readEntityImages(result.entities?.a?.images), b: readEntityImages(result.entities?.b?.images) };
    if (!imagesEnabled() || result.imagesCheckedAt || existing.a.length + existing.b.length > 0) {
      return sendJson(response, { comparisonId: id, status: 'skipped', images: existing });
    }
    return await withRateLimit(request, response, 'entityImages', async () => {
      if (!(await redisAcquireLock(`images-backfill:${id}`, 90))) {
        return sendJson(response, { comparisonId: id, status: 'busy', images: existing });
      }

      const category = typeof result.taxonomy?.category === 'string' ? result.taxonomy.category : undefined;
      const [imagesA, imagesB] = await resolveEntityImages({
        entities: [{ name: nameA, category }, { name: nameB, category }],
        userId: auth.userId,
    });
    const checkedAt = new Date().toISOString();
    let patched = sql`jsonb_set(${comparisons.result}, '{imagesCheckedAt}', to_jsonb(${checkedAt}::text))`;
    const set = (side: 'a' | 'b', images: EntityImage[]) => {
      if (images.length === 0) return;
      patched = sql`jsonb_set(${patched}, ${`{entities,${side},images}`}::text[], ${JSON.stringify(images)}::jsonb)`;
    };
    set('a', imagesA ?? []);
    set('b', imagesB ?? []);
    await db.update(comparisons).set({ result: patched }).where(and(eq(comparisons.id, id), eq(comparisons.status, 'completed'), sql`${comparisons.result} = ${JSON.stringify(row.result)}::jsonb`));
    return sendJson(response, { comparisonId: id, status: 'resolved', images: { a: imagesA ?? [], b: imagesB ?? [] } });
    });
  } catch (error) {
    return sendRouteError(response, error, 'Unable to load comparison images.');
  }
}
