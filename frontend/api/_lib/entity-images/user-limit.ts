import { redisIncrement } from "../redis.js";

export async function checkEntityImageUserLimit(userId: string | null, increment = redisIncrement, now = Date.now()) {
  const minute = Math.floor(now / 60_000);
  const day = Math.floor(now / 86_400_000);
  const result = (allowed: boolean, limit: number, remaining: number, resetAt: number, window: string) => ({ allowed, limit, remaining, resetAt, window });
  if (!userId) return result(false, 0, 0, (minute + 1) * 60_000, "minute");
  const burst = await increment(`images:user:${userId}:minute:${minute}`, 1, 60);
  if (burst > 3) return result(false, 3, 0, (minute + 1) * 60_000, "minute");
  const daily = await increment(`images:user:${userId}:day:${day}`, 1, 86_400);
  return result(daily <= 30, 30, Math.max(0, 30 - daily), (day + 1) * 86_400_000, "day");
}
