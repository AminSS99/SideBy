import { gzipSync, gunzipSync } from 'node:zlib';
import { z } from 'zod';
import { BenchmarkObservationSchema, BenchmarkProviderStatusSchema, type BenchmarkProviderData, type BenchmarkProviderId } from '../../../src/lib/ai-benchmarks.js';
import { getRedis } from '../redis.js';

export interface BenchmarkCache {
  get(key: string): Promise<unknown>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
}
const MAX_CACHE_BYTES = 240 * 1024;
const MAX_INFLATED_BYTES = 4 * 1024 * 1024;
const cacheKey = (provider: BenchmarkProviderId) => `ai-benchmarks:v1:${provider}`;
const dataSchema = BenchmarkProviderStatusSchema.and(z.object({ observations: z.array(BenchmarkObservationSchema).max(10000) }));
const envelopeSchema = z.object({ expiresAt: z.number().finite(), data: dataSchema });

async function bounded<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Benchmark cache timeout.')), 700); })]);
  } finally { clearTimeout(timer!); }
}
/** Redis only: avoid bootstrapping the optional Postgres runtime store for benchmark caching. */
export function getBenchmarkCache(): BenchmarkCache | null {
  try {
    const redis = getRedis();
    return redis ? { get: key => redis.get(key), set: async (key, value, ttlSeconds) => { await redis.set(key, value, { ex: ttlSeconds }); } } : null;
  } catch { return null; }
}
export async function readProviderCache(cache: BenchmarkCache | null, provider: BenchmarkProviderId, now = Date.now()): Promise<BenchmarkProviderData | null> {
  if (!cache) return null;
  try {
    const raw = await bounded(cache.get(cacheKey(provider)));
    if (typeof raw !== 'string' || raw.length > MAX_CACHE_BYTES) return null;
    const decoded = gunzipSync(Buffer.from(raw, 'base64'), { maxOutputLength: MAX_INFLATED_BYTES }).toString('utf8');
    const parsed = envelopeSchema.safeParse(JSON.parse(decoded));
    if (!parsed.success || parsed.data.expiresAt <= now || parsed.data.data.provider !== provider) return null;
    if (parsed.data.data.observations.some(row => row.provider !== provider)) return null;
    return parsed.data.data;
  } catch { return null; }
}
export async function writeProviderCache(cache: BenchmarkCache | null, data: BenchmarkProviderData, ttlSeconds: number, now = Date.now()): Promise<void> {
  if (!cache) return;
  try {
    const serialized = JSON.stringify({ data, expiresAt: now + ttlSeconds * 1000 });
    if (Buffer.byteLength(serialized) > MAX_INFLATED_BYTES) return;
    const encoded = gzipSync(serialized).toString('base64');
    if (Buffer.byteLength(encoded) > MAX_CACHE_BYTES) return;
    await bounded(cache.set(cacheKey(data.provider), encoded, ttlSeconds));
  } catch { /* Public provider caching is optional; never fail a comparison. */ }
}
