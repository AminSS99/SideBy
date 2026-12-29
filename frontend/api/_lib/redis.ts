/**
 * Redis connection helper using @upstash/redis.
 * Compatible with Upstash, Vercel KV, and any Redis-over-HTTP provider.
 */
import { Redis } from "@upstash/redis";
import { neon } from "@neondatabase/serverless";
import { randomUUID } from "crypto";

let redisInstance: Redis | null = null;
let pgSql: ReturnType<typeof neon> | null = null;
let pgStoreReady: Promise<void> | null = null;
let redisWarned = false;

/** Upstash pay-as-you-go guards (see redisSet). */
export const MAX_CACHED_VALUE_BYTES = 256 * 1024;
export const MAX_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;

export type RedisLock = {
  key: string;
  token: string;
};

const isProductionRuntime = () =>
  process.env.VERCEL === "1" || process.env.NODE_ENV === "production";

const allowDevRedisFallback = () =>
  !isProductionRuntime() && process.env.DEV_ALLOW_REDIS_FALLBACK === "true";

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    ""
  );
}

function getPgSql() {
  if (pgSql) return pgSql;
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) return null;
  pgSql = neon(databaseUrl);
  return pgSql;
}

async function ensurePgStore() {
  const sql = getPgSql();
  if (!sql) return false;

  if (!pgStoreReady) {
    pgStoreReady = sql`
      create table if not exists sideby_runtime_kv (
        key text primary key,
        value jsonb not null,
        expires_at timestamptz,
        updated_at timestamptz not null default now()
      )
    `
      .then(() => undefined)
      .catch((error) => {
        pgStoreReady = null;
        throw error;
      });
  }

  await pgStoreReady;
  return true;
}

export function getRedis(): Redis | null {
  if (redisInstance) return redisInstance;

  const url = process.env.REDIS_URL || process.env.KV_URL;
  const token = process.env.REDIS_TOKEN || process.env.KV_REST_API_TOKEN;

  if (!url || !token) {
    return null;
  }

  redisInstance = new Redis({ url, token });
  return redisInstance;
}

export function isRedisConfigured(): boolean {
  return getRedis() !== null;
}

export function isRuntimeStoreConfigured(): boolean {
  return isRedisConfigured() || Boolean(getDatabaseUrl());
}

export function getRuntimeStoreKind(): "redis" | "postgres" | "none" {
  if (isRedisConfigured()) return "redis";
  return getDatabaseUrl() ? "postgres" : "none";
}

export async function assertRedisAvailable(): Promise<void> {
  const redis = getRedis();
  if (!redis) {
    if (allowDevRedisFallback()) return;
    if (await ensurePgStore()) return;
    throw Object.assign(new Error("Redis or DATABASE_URL is required for locks and rate limits."), {
      statusCode: 503,
    });
  }

  try {
    await redis.set("__sideby:redis-health", "1", { ex: 30 });
  } catch {
    throw Object.assign(new Error("Redis is unavailable. Please try again shortly."), {
      statusCode: 503,
    });
  }
}

export async function redisGet<T>(key: string): Promise<T | null> {
  const redis = getRedis();
  if (!redis) {
    if (!(await ensurePgStore())) return null;
    const sql = getPgSql();
    if (!sql) return null;
    const rows = await sql`
      select value
      from sideby_runtime_kv
      where key = ${key}
        and (expires_at is null or expires_at > now())
      limit 1
    ` as Array<{ value: T }>;
    return (rows[0]?.value as T | undefined) ?? null;
  }
  const value = await redis.get<T>(key);
  return value ?? null;
}

export async function redisMget<T>(keys: string[]): Promise<Array<T | null>> {
  if (keys.length === 0) return [];
  const redis = getRedis();
  if (!redis) {
    if (!(await ensurePgStore())) return keys.map(() => null);
    const sql = getPgSql();
    if (!sql) return keys.map(() => null);
    const rows = await sql`
      select key, value
      from sideby_runtime_kv
      where key = any(${keys})
        and (expires_at is null or expires_at > now())
    ` as Array<{ key: string; value: T }>;
    const byKey = new Map(rows.map((row) => [row.key, row.value]));
    return keys.map((key) => byKey.get(key) ?? null);
  }
  const values = await redis.mget<Array<T | null>>(...keys);
  return keys.map((_, index) => values?.[index] ?? null);
}

export async function redisSet<T>(
  key: string,
  value: T,
  ttlSeconds = 3600,
): Promise<void> {
  // Pay-as-you-go guard: Upstash bills storage and bandwidth, so never park
  // large blobs or keep cache entries for weeks. Oversized values are simply
  // not cached (callers already treat a cache miss as normal).
  const effectiveTtl = Math.max(1, Math.min(Math.floor(ttlSeconds), MAX_CACHE_TTL_SECONDS));
  const serialized = JSON.stringify(value ?? null) ?? "null";
  if (Buffer.byteLength(serialized, "utf8") > MAX_CACHED_VALUE_BYTES) {
    console.warn(`Skipping oversized cache write for key ${key}`);
    return;
  }

  const redis = getRedis();
  if (!redis) {
    if (!(await ensurePgStore())) return;
    const sql = getPgSql();
    if (!sql) return;
    await sql`
      insert into sideby_runtime_kv (key, value, expires_at, updated_at)
      values (${key}, ${serialized}::jsonb, now() + (${effectiveTtl} * interval '1 second'), now())
      on conflict (key)
      do update set value = excluded.value, expires_at = excluded.expires_at, updated_at = now()
    `;
    return;
  }
  await redis.set(key, value, { ex: effectiveTtl });
}

export async function redisDel(key: string): Promise<void> {
  const redis = getRedis();
  if (!redis) {
    if (!(await ensurePgStore())) return;
    const sql = getPgSql();
    if (!sql) return;
    await sql`delete from sideby_runtime_kv where key = ${key}`;
    return;
  }
  await redis.del(key);
}

export async function redisAcquireLock(
  lockKey: string,
  ttlSeconds = 30,
): Promise<boolean> {
  return (await redisAcquireLockToken(lockKey, ttlSeconds)) !== null;
}

export async function redisAcquireLockToken(
  lockKey: string,
  ttlSeconds = 30,
): Promise<RedisLock | null> {
  const redis = getRedis();
  if (!redis) {
    if (allowDevRedisFallback()) {
      if (!redisWarned) {
        redisWarned = true;
        console.warn("Redis lock fallback enabled for local development.");
      }
      return { key: lockKey, token: `dev:${randomUUID()}` };
    }
    if (!(await ensurePgStore())) return null;
    const sql = getPgSql();
    if (!sql) return null;
    const token = randomUUID();
    const rows = await sql`
      insert into sideby_runtime_kv (key, value, expires_at, updated_at)
      values (${lockKey}, ${JSON.stringify({ token })}::jsonb, now() + (${ttlSeconds} * interval '1 second'), now())
      on conflict (key)
      do update set value = excluded.value, expires_at = excluded.expires_at, updated_at = now()
      where sideby_runtime_kv.expires_at is null or sideby_runtime_kv.expires_at <= now()
      returning key
    ` as Array<{ key: string }>;
    return rows.length > 0 ? { key: lockKey, token } : null;
  }

  const token = randomUUID();
  try {
    const acquired = await redis.set(lockKey, token, { nx: true, ex: ttlSeconds });
    return acquired === "OK" ? { key: lockKey, token } : null;
  } catch {
    return null;
  }
}

export async function redisRenewLockToken(
  lock: RedisLock,
  ttlSeconds = 30,
): Promise<boolean> {
  const redis = getRedis();

  if (!redis) {
    if (allowDevRedisFallback()) return true;
    if (!(await ensurePgStore())) return false;
    const sql = getPgSql();
    if (!sql) return false;
    const rows = await sql`
      update sideby_runtime_kv
      set expires_at = now() + (${ttlSeconds} * interval '1 second'), updated_at = now()
      where key = ${lock.key}
        and value->>'token' = ${lock.token}
        and (expires_at is null or expires_at > now())
      returning key
    ` as Array<{ key: string }>;
    return rows.length > 0;
  }

  const script = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("expire", KEYS[1], ARGV[2])
    else
      return 0
    end
  `;

  try {
    const result = await redis.eval(script, [lock.key], [lock.token, ttlSeconds]);
    return result === 1;
  } catch {
    return false;
  }
}

export async function redisVerifyLockToken(lock: RedisLock): Promise<boolean> {
  const redis = getRedis();

  if (!redis) {
    if (allowDevRedisFallback()) return true;
    if (!(await ensurePgStore())) return false;
    const sql = getPgSql();
    if (!sql) return false;
    const rows = await sql`
      select key from sideby_runtime_kv
      where key = ${lock.key}
        and value->>'token' = ${lock.token}
        and (expires_at is null or expires_at > now())
      limit 1
    ` as Array<{ key: string }>;
    return rows.length > 0;
  }

  try {
    const current = await redis.get(lock.key);
    return current === lock.token;
  } catch {
    return false;
  }
}

export async function redisReleaseLock(lock: RedisLock | string): Promise<void> {
  const redis = getRedis();

  if (typeof lock === "string") {
    if (allowDevRedisFallback()) return;
    throw new Error("Redis lock release requires a lock token.");
  }

  if (!redis) {
    if (!(await ensurePgStore())) return;
    const sql = getPgSql();
    if (!sql) return;
    await sql`
      delete from sideby_runtime_kv
      where key = ${lock.key}
        and value->>'token' = ${lock.token}
    `;
    return;
  }

  const script = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("del", KEYS[1])
    else
      return 0
    end
  `;

  await redis.eval(script, [lock.key], [lock.token]);
}

export async function redisForceReleaseLock(lockKey: string): Promise<void> {
  const redis = getRedis();
  if (!redis) {
    await redisDel(lockKey);
    return;
  }
  await redis.del(lockKey);
}

export async function redisIncrement(
  key: string,
  amount = 1,
  ttlSeconds?: number,
): Promise<number> {
  const redis = getRedis();
  if (!redis) {
    if (!(await ensurePgStore())) {
      throw Object.assign(new Error("Shared request counters are unavailable. Please try again shortly."), { statusCode: 503 });
    }
    const sql = getPgSql();
    if (!sql) throw Object.assign(new Error("Shared request counters are unavailable."), { statusCode: 503 });
    await sql`
      delete from sideby_runtime_kv
      where key = ${key}
        and expires_at is not null
        and expires_at <= now()
    `;

    const rows = ttlSeconds
      ? await sql`
          insert into sideby_runtime_kv (key, value, expires_at, updated_at)
          values (${key}, ${JSON.stringify(amount)}::jsonb, now() + (${ttlSeconds} * interval '1 second'), now())
          on conflict (key)
          do update set
            value = to_jsonb(coalesce((sideby_runtime_kv.value #>> '{}')::integer, 0) + ${amount}),
            expires_at = coalesce(sideby_runtime_kv.expires_at, excluded.expires_at),
            updated_at = now()
          returning (value #>> '{}')::integer as value
        `
      : await sql`
      insert into sideby_runtime_kv (key, value, expires_at, updated_at)
      values (${key}, ${JSON.stringify(amount)}::jsonb, null, now())
      on conflict (key)
      do update set
        value = to_jsonb(coalesce((sideby_runtime_kv.value #>> '{}')::integer, 0) + ${amount}),
        updated_at = now()
      returning (value #>> '{}')::integer as value
    `;
    const typedRows = rows as Array<{ value: number | string }>;
    return Number(typedRows[0]?.value ?? amount);
  }
  if (!ttlSeconds || ttlSeconds <= 0) {
    return redis.incrby(key, amount);
  }
  // One atomic round trip: increment, then (re)apply the window TTL whenever
  // the key has none. A separate INCRBY + EXPIRE could leave a counter with no
  // TTL if the EXPIRE failed, which turned a daily/minute window into a
  // permanent block; this also repairs counters already stuck that way.
  const value = await redis.eval(INCREMENT_WITH_TTL_SCRIPT, [key], [amount, Math.ceil(ttlSeconds)]);
  return Number(value);
}

/** KEYS[1]=counter, ARGV[1]=amount, ARGV[2]=ttl seconds. TTL is -1 when unset. */
export const INCREMENT_WITH_TTL_SCRIPT = `
local value = redis.call("INCRBY", KEYS[1], ARGV[1])
if redis.call("TTL", KEYS[1]) < 0 then
  redis.call("EXPIRE", KEYS[1], ARGV[2])
end
return value
`;

/**
 * KEYS[1]=ring key, ARGV[1]=event JSON without seq, ARGV[2]=maxEvents, ARGV[3]=ttlSeconds.
 * Atomically allocates the next monotonic sequence number and bounds the ring buffer.
 */
export const APPEND_RING_EVENT_SCRIPT = `
local raw = redis.call("GET", KEYS[1])
local ring = { seq = 0, events = {} }
if raw and raw ~= "" then
  local ok, decoded = pcall(cjson.decode, raw)
  if ok and type(decoded) == "table" then
    ring = decoded
  end
end
local seq = tonumber(ring.seq) or 0
local nextSeq = math.floor(seq) + 1
local okEv, ev = pcall(cjson.decode, ARGV[1])
if not okEv or type(ev) ~= "table" then
  return 0
end
ev["seq"] = nextSeq
local events = ring.events
if type(events) ~= "table" then
  events = {}
end
events[#events + 1] = ev
local maxEvents = math.max(1, math.floor(tonumber(ARGV[2]) or 50))
while #events > maxEvents do
  table.remove(events, 1)
end
local updated = cjson.encode({ seq = nextSeq, events = events })
local ttl = math.max(1, math.floor(tonumber(ARGV[3]) or 86400))
redis.call("SET", KEYS[1], updated, "EX", ttl)
return nextSeq
`;

export async function redisAppendRingEvent<T extends Record<string, unknown>>(
  key: string,
  eventWithoutSeq: T,
  maxEvents = 50,
  ttlSeconds = 86_400,
): Promise<number | null> {
  const safeMax = Math.max(1, Math.min(Math.floor(maxEvents), 200));
  const effectiveTtl = Math.max(1, Math.min(Math.floor(ttlSeconds), MAX_CACHE_TTL_SECONDS));
  const eventJson = JSON.stringify(eventWithoutSeq);

  const redis = getRedis();
  if (!redis) {
    if (!(await ensurePgStore())) return null;
    const sql = getPgSql();
    if (!sql) return null;
    const rows = await sql`
      insert into sideby_runtime_kv (key, value, expires_at, updated_at)
      values (
        ${key},
        jsonb_build_object(
          'seq', 1,
          'events', jsonb_build_array(${eventJson}::jsonb || jsonb_build_object('seq', 1))
        ),
        now() + (${effectiveTtl} * interval '1 second'),
        now()
      )
      on conflict (key) do update set
        value = (
          select jsonb_build_object(
            'seq', state.next_seq,
            'events', coalesce(
              (
                select jsonb_agg(trimmed.elem order by trimmed.ord)
                from (
                  select t.elem, t.ord
                  from jsonb_array_elements(
                    state.existing_events || jsonb_build_array(${eventJson}::jsonb || jsonb_build_object('seq', state.next_seq))
                  ) with ordinality as t(elem, ord)
                  order by t.ord desc
                  limit ${safeMax}
                ) trimmed
              ),
              '[]'::jsonb
            )
          )
          from (
            select
              case
                when sideby_runtime_kv.expires_at is not null and sideby_runtime_kv.expires_at <= now() then 1
                when (sideby_runtime_kv.value->>'seq') ~ '^[0-9]+$' then (sideby_runtime_kv.value->>'seq')::integer + 1
                else 1
              end as next_seq,
              case
                when sideby_runtime_kv.expires_at is not null and sideby_runtime_kv.expires_at <= now() then '[]'::jsonb
                when jsonb_typeof(sideby_runtime_kv.value->'events') = 'array' then sideby_runtime_kv.value->'events'
                else '[]'::jsonb
              end as existing_events
          ) state
        ),
        expires_at = excluded.expires_at,
        updated_at = now()
      returning (value->>'seq')::integer as seq
    ` as Array<{ seq: number | string }>;
    const seq = Number(rows[0]?.seq ?? 0);
    return Number.isFinite(seq) && seq > 0 ? seq : null;
  }

  const seq = Number(
    await redis.eval(APPEND_RING_EVENT_SCRIPT, [key], [eventJson, safeMax, effectiveTtl]),
  );
  return Number.isFinite(seq) && seq > 0 ? seq : null;
}
