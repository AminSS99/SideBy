/**
 * Tells the requester how their research ended: a durable row in the in-app
 * inbox (works without push permission) plus a push to their devices, both in
 * the language they use.
 */
import { eq } from "drizzle-orm";
import type { DbClient } from "../../src/db/index.js";
import { pushEngagementState } from "../../src/db/schema.js";
import { createNotification } from "./notifications.js";
import { buildComparisonCompletedPayload, buildComparisonFailedPayload, notifyUserOfComparisonEvent } from "./push.js";
import { logger } from "./log.js";

export type ComparisonOutcome = "completed" | "failed";

async function readLocale(db: DbClient, userId: string): Promise<string> {
  try {
    const [row] = await db
      .select({ locale: pushEngagementState.locale })
      .from(pushEngagementState)
      .where(eq(pushEngagementState.clerkUserId, userId))
      .limit(1);
    return row?.locale || "en";
  } catch {
    // The engagement table is optional; default to English.
    return "en";
  }
}

export async function announceComparisonOutcome(params: {
  db: DbClient;
  userId: string;
  comparisonId: string;
  query: string;
  outcome: ComparisonOutcome;
  /** Distinguishes runs, so a refreshed comparison announces itself again. */
  runStamp: number;
}): Promise<void> {
  const { db, userId, comparisonId, query, outcome, runStamp } = params;
  const build = outcome === "completed" ? buildComparisonCompletedPayload : buildComparisonFailedPayload;
  const payload = build({ comparisonId, query, locale: await readLocale(db, userId) });

  try {
    await createNotification(db, {
      userId,
      kind: "system",
      title: payload.title,
      body: payload.body,
      link: payload.url,
      metadata: { comparisonId, outcome },
      dedupeKey: `comparison:${comparisonId}:${outcome}:${runStamp}`,
    });
  } catch (error) {
    logger.warn("Could not write the research notification", {
      comparisonId,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  try {
    await notifyUserOfComparisonEvent({ userId, payload });
  } catch (error) {
    logger.warn("Research push notification failed", {
      comparisonId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
