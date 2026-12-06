import { waitUntil } from "@vercel/functions";
import { and, asc, eq, lte } from "drizzle-orm";
import { timingSafeEqual } from "crypto";
import { sendJson } from "../_lib/sideby.js";
import { queueComparisonRefresh } from "../_lib/refresh-engine.js";
import { drainQueuedComparisonJobs } from "../_lib/job-engine.js";
import { createDbClient } from "../../src/db/index.js";
import { watchlists } from "../../src/db/schema.js";
import { logger } from "../_lib/log.js";
import { runDuePriceAlerts } from "../_lib/price-alerts.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = {
  runtime: "nodejs",
  maxDuration: 15,
};

/** Each refresh is a full research job; the drain caps concurrency at 10. */
const WATCHLISTS_PER_RUN = 10;

function nextRunFor(cadence: string) {
  const next = new Date();
  next.setUTCDate(next.getUTCDate() + (cadence === "daily" ? 1 : cadence === "weekly" ? 7 : 30));
  return next;
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  if (request.method !== "GET") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }

  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return sendJson(response, { error: "CRON_SECRET not configured." }, 503);
  }
  const header = Array.isArray(request.headers.authorization) ? request.headers.authorization[0] : request.headers.authorization;
  const token = header?.replace("Bearer ", "") || "";
  if (!timingSafeCompare(token, secret)) {
    return sendJson(response, { error: "Not found." }, 404);
  }

  try {
    const db = createDbClient();
    // Oldest-due first so no watchlist starves behind newer ones.
    const due = await db
      .select()
      .from(watchlists)
      .where(and(eq(watchlists.status, "active"), lte(watchlists.nextRunAt, new Date())))
      .orderBy(asc(watchlists.nextRunAt))
      .limit(WATCHLISTS_PER_RUN);

    let queued = 0;
    for (const item of due) {
      if (!item.comparisonId) continue;
      try {
        await queueComparisonRefresh(item.comparisonId, item.createdBy);
        queued += 1;
      } catch (err) {
        logger.error("Watchlist refresh failed", err instanceof Error ? err : undefined, {
          watchlistId: item.id,
        });
      }
      // Advance the schedule even on failure so one broken item is retried
      // next cadence instead of blocking the queue every run.
      await db
        .update(watchlists)
        .set({ lastRunAt: new Date(), nextRunAt: nextRunFor(item.cadence), updatedAt: new Date() })
        .where(eq(watchlists.id, item.id));
    }

    // queueComparisonRefresh only marks rows "queued". Run them now instead of
    // waiting for the next daily drain, and re-check due price alerts.
    const drained = queued > 0 ? await drainQueuedComparisonJobs(queued, waitUntil) : null;
    const priceAlertRun = await runDuePriceAlerts(db, 100).catch((err) => {
      logger.error("Price alert evaluation failed", err instanceof Error ? err : undefined);
      return null;
    });

    return sendJson(response, { scanned: due.length, queued, drained, priceAlerts: priceAlertRun });
  } catch (error) {
    logger.error("Watchlist scan failed", error instanceof Error ? error : undefined);
    return sendJson(response, { error: "Internal error." }, 500);
  }
}
