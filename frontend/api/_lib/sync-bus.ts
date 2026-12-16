/**
 * Cross-device sync event bus (Web <-> Native iOS <-> Background jobs).
 *
 * Persists a compact per-user ring buffer in the runtime KV store (Upstash Redis
 * or Postgres `sideby_runtime_kv` fallback). Never stores private query/result
 * text in event metadata — only opaque IDs, progress numbers, and event types.
 */
import { redisGet, redisSet } from "./redis.js";
import { logger } from "./log.js";

export type SyncEventType =
  | "comparison.created"
  | "comparison.progress"
  | "comparison.completed"
  | "comparison.failed"
  | "comparison.updated"
  | "priority_profile.updated"
  | "collection.updated"
  | "handoff.claimed";

export type SyncEventSource = "web" | "ios" | "server";

export interface SyncEvent {
  seq: number;
  type: SyncEventType;
  entityId: string;
  timestamp: string;
  source?: SyncEventSource;
  meta?: Record<string, string | number | boolean | null>;
}

export interface SyncEventInput {
  type: SyncEventType;
  entityId: string;
  source?: SyncEventSource;
  meta?: Record<string, string | number | boolean | null>;
}

interface SyncUserRing {
  seq: number;
  events: SyncEvent[];
}

const SYNC_KEY_PREFIX = "sideby:sync:user:";
const MAX_RING_EVENTS = 50;
const SYNC_TTL_SECONDS = 24 * 60 * 60;

export const syncKeyForUser = (userId: string) => `${SYNC_KEY_PREFIX}${userId}`;

function sanitizeRing(raw: unknown): SyncUserRing {
  if (!raw || typeof raw !== "object") return { seq: 0, events: [] };
  const candidate = raw as { seq?: unknown; events?: unknown };
  const seq = typeof candidate.seq === "number" && Number.isFinite(candidate.seq) && candidate.seq >= 0
    ? Math.floor(candidate.seq)
    : 0;
  const events = Array.isArray(candidate.events)
    ? candidate.events.filter((item): item is SyncEvent =>
        Boolean(
          item &&
            typeof item === "object" &&
            typeof (item as SyncEvent).seq === "number" &&
            typeof (item as SyncEvent).type === "string" &&
            typeof (item as SyncEvent).entityId === "string" &&
            typeof (item as SyncEvent).timestamp === "string",
        ),
      )
    : [];
  return { seq, events };
}

/**
 * Append a compact sync event to the user's cross-device cursor ring.
 * Best-effort and safe to fire-and-forget; never throws.
 */
export async function publishUserSyncEvent(
  userId: string | null | undefined,
  input: SyncEventInput,
  now: Date = new Date(),
): Promise<SyncEvent | null> {
  if (!userId) return null;
  try {
    const key = syncKeyForUser(userId);
    const current = sanitizeRing(await redisGet<SyncUserRing>(key));
    const nextSeq = current.seq + 1;
    const event: SyncEvent = {
      seq: nextSeq,
      type: input.type,
      entityId: input.entityId,
      timestamp: now.toISOString(),
      ...(input.source ? { source: input.source } : {}),
      ...(input.meta ? { meta: input.meta } : {}),
    };
    const nextEvents = [...current.events, event].slice(-MAX_RING_EVENTS);
    await redisSet<SyncUserRing>(key, { seq: nextSeq, events: nextEvents }, SYNC_TTL_SECONDS);
    return event;
  } catch (error) {
    logger.warn("Failed to publish user sync event", {
      type: input.type,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * Return all buffered events strictly after `sinceSeq` plus the current cursor.
 */
export async function listUserSyncEvents(
  userId: string,
  sinceSeq = 0,
): Promise<{ seq: number; serverTime: string; events: SyncEvent[] }> {
  const safeSince = Number.isFinite(sinceSeq) && sinceSeq > 0 ? Math.floor(sinceSeq) : 0;
  const current = sanitizeRing(await redisGet<SyncUserRing>(syncKeyForUser(userId)).catch(() => null));
  return {
    seq: current.seq,
    serverTime: new Date().toISOString(),
    events: current.events.filter((event) => event.seq > safeSince),
  };
}
