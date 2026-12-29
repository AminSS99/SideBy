/**
 * In-app notification inbox, with optional web-push fan-out.
 *
 * Producers call `createNotification`; a `dedupeKey` makes retries and
 * repeated evaluations idempotent (unique per user). Links are app-relative
 * paths only, so a notification can never navigate off-origin.
 */
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { DbClient } from "../../src/db/index.js";
import { notifications } from "../../src/db/schema.js";
import { notifyUserOfComparisonEvent, type PushNotificationType } from "./push.js";
import { logger } from "./log.js";
import { bumpInboxSignal } from "./inbox-signal.js";
import { canAccessComparisonAsMember } from "./db-auth.js";

export type NotificationKind = "price_alert" | "team_vote" | "fact_flag" | "collection_shared" | "system";

export type NewNotification = {
  userId: string;
  kind: NotificationKind;
  title: string;
  body?: string | null;
  link?: string | null;
  metadata?: Record<string, unknown>;
  dedupeKey?: string | null;
  push?: { type: PushNotificationType; comparisonId?: string } | null;
};

const safeLink = (link: string | null | undefined): string | null =>
  typeof link === "string" && /^\/(?!\/)[\w\-/.?=&%#]*$/.test(link) ? link : null;

const truncate = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, max - 1)}…`);

/** Returns true when a new row was written (false when deduplicated). */
export async function createNotification(db: DbClient, input: NewNotification): Promise<boolean> {
  const comparisonId = input.push?.comparisonId ?? (
    typeof input.metadata?.comparisonId === "string" ? input.metadata.comparisonId : null
  );
  if (comparisonId && !(await canAccessComparisonAsMember(db, input.userId, comparisonId))) return false;
  const link = safeLink(input.link);
  const inserted = await db
    .insert(notifications)
    .values({
      userId: input.userId,
      kind: input.kind,
      title: truncate(input.title, 140),
      body: input.body ? truncate(input.body, 500) : null,
      link,
      metadata: input.metadata ?? {},
      dedupeKey: input.dedupeKey ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: notifications.id });
  const created = inserted.length > 0;
  if (created) await bumpInboxSignal(input.userId);
  if (created && input.push) {
    try {
      await notifyUserOfComparisonEvent({
        userId: input.userId,
        payload: {
          title: truncate(input.title, 80),
          body: truncate(input.body || "", 160),
          url: link || "/app",
          type: input.push.type,
          tag: `sideby:${input.kind}:${input.dedupeKey ?? Date.now()}`,
          comparisonId: input.push.comparisonId,
        },
      });
    } catch (error) {
      logger.warn("Notification push fan-out failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }
  return created;
}

export async function listNotifications(db: DbClient, userId: string, limit = 30) {
  const [items, unread] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(Math.min(Math.max(limit, 1), 100)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
  ]);
  return { items, unread: Number(unread[0]?.count ?? 0) };
}
