/**
 * A per-user "the inbox changed" stamp in the runtime KV store. Clients already
 * poll `/api/sync/events`, so carrying this stamp there means the inbox itself
 * (two database reads) is only fetched after it really changed.
 *
 * It travels as its own response field, not as a sync event type: installed
 * native clients decode event types and may not accept a new one.
 */
import { redisGet, redisSet } from "./redis.js";
import { logger } from "./log.js";

const TTL_SECONDS = 7 * 24 * 60 * 60;
const keyFor = (userId: string) => `sideby:inbox:user:${userId}`;

export async function bumpInboxSignal(userId: string): Promise<void> {
  try {
    await redisSet(keyFor(userId), Date.now(), TTL_SECONDS);
  } catch (error) {
    // Clients still reconcile on focus and on a slow timer.
    logger.warn("Could not mark the inbox as changed", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * 0 when nothing changed recently. Undefined when the store cannot answer, so
 * the field is left out and clients return to their timed re-read.
 */
export async function readInboxSignal(userId: string): Promise<number | undefined> {
  try {
    return (await redisGet<number>(keyFor(userId))) ?? 0;
  } catch {
    return undefined;
  }
}
