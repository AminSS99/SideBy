/** POST /api/comparisons/:id/images — one-time lazy backfill of entity images for a completed comparison. */
import { and, eq, sql } from 'drizzle-orm';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createDbClient } from '../../../../src/db/index.js';
import { comparisonEntities, comparisons } from '../../../../src/db/schema.js';
import { readEntityImages, type EntityImage } from '../../../../src/lib/entityImages.js';
import { requireAuth } from '../../../_lib/auth.js';
import { canAccessComparison } from '../../../_lib/db-auth.js';
import { imagesEnabled, resolveEntityImages } from '../../../_lib/entity-images/index.js';
import { redisAcquireLock } from '../../../_lib/redis.js';
import { withRateLimit } from '../../../_lib/route-guard.js';
import { normalizeText } from '../../../_lib/entity-images/text.js';
import type { ImageEntity } from '../../../_lib/entity-images/types.js';
import { sendJson } from '../../../_lib/sideby.js';
import { httpError, methodNotAllowed, requireUuidParam, sendRouteError } from '../../../_lib/route-utils.js';

type StoredResult = {
  entities?: { a?: { name?: unknown; type?: unknown; images?: unknown }; b?: { name?: unknown; type?: unknown; images?: unknown } };
  taxonomy?: { category?: unknown };
  imagesCheckedAt?: unknown;
};

const nameOf = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 120) : null);
const typeOf = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : undefined;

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
    if (!imagesEnabled() || result.imagesCheckedAt || (existing.a.length > 0 && existing.b.length > 0)) {
      return sendJson(response, { comparisonId: id, status: 'skipped', images: existing });
    }
    return await withRateLimit(request, response, 'entityImages', async () => {
      if (!(await redisAcquireLock(`images-backfill:${id}`, 90))) {
        return sendJson(response, { comparisonId: id, status: 'busy', images: existing });
      }

      const category = typeof result.taxonomy?.category === 'string' ? result.taxonomy.category : undefined;
      const storedEntities = typeOf(result.entities?.a?.type) && typeOf(result.entities?.b?.type) ? [] : await db
        .select({ name: comparisonEntities.name, metadata: comparisonEntities.metadata })
        .from(comparisonEntities).where(eq(comparisonEntities.comparisonId, id));
      const requested: Array<{ side: 'a' | 'b'; entity: ImageEntity }> = [];
      for (const [side, name] of [['a', nameA], ['b', nameB]] as const) {
        if (existing[side].length > 0) continue;
        const stored = storedEntities.find((entity) => normalizeText(entity.name) === normalizeText(name));
        const metadata = stored?.metadata;
        const recoveredType = metadata && typeof metadata === 'object' && 'detectedType' in metadata ? typeOf(metadata.detectedType) : undefined;
        const type = typeOf(result.entities?.[side]?.type) ?? recoveredType;
        if (type) requested.push({ side, entity: { name, type, category } });
      }
      const resolved = requested.length ? await resolveEntityImages({
        entities: requested.map(({ entity }) => entity),
        userId: auth.userId,
      }) : [];
      const images: Record<'a' | 'b', EntityImage[]> = { ...existing };
      const checkedAt = new Date().toISOString();
      let patched = sql`jsonb_set(${comparisons.result}, '{imagesCheckedAt}', to_jsonb(${checkedAt}::text))`;
      for (const [index, { side, entity }] of requested.entries()) {
        images[side] = resolved[index] ?? [];
        patched = sql`jsonb_set(${patched}, ${`{entities,${side},type}`}::text[], ${JSON.stringify(entity.type)}::jsonb)`;
        if (images[side].length) patched = sql`jsonb_set(${patched}, ${`{entities,${side},images}`}::text[], ${JSON.stringify(images[side])}::jsonb)`;
      }
      await db.update(comparisons).set({ result: patched }).where(and(eq(comparisons.id, id), eq(comparisons.status, 'completed'), sql`${comparisons.result} = ${JSON.stringify(row.result)}::jsonb`));
      return sendJson(response, { comparisonId: id, status: 'resolved', images });
    });
  } catch (error) {
    return sendRouteError(response, error, 'Unable to load comparison images.');
  }
}
