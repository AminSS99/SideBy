/**
 * SideBy Web Push (VAPID)
 * Stores per-device subscriptions for authenticated Clerk users and delivers
 * clearly-typed notifications when a comparison completes or fails — never on
 * progress updates.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import webpush from "web-push";
import { z } from "zod";
import { createDbClient, type DbClient } from "../../src/db/index.js";
import { pushDeliveryLog, pushEngagementState, pushSubscriptions } from "../../src/db/schema.js";
import { logger } from "./log.js";
import {
  isApnsConfigured,
  listDeliverableAppleDevices,
  notifyAppleDevices,
  readApnsConfig,
  removeAllAppleDevices,
  sendSilentSyncPush,
  updateLiveActivities,
  type ApnsConfig,
  type ApnsSendFn,
} from "./apns.js";

// ─── Configuration ──────────────────────────────────────────────────────────

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || "";
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:snapsolvework@gmail.com";

const APP_URL = (process.env.VITE_APP_URL || "https://sideby.ink").replace(/\/+$/, "");

export const isPushConfigured = (): boolean =>
  VAPID_PUBLIC_KEY.length > 0 && VAPID_PRIVATE_KEY.length > 0;

let vapidConfigured = false;
function ensureVapid(): boolean {
  if (!isPushConfigured()) return false;
  if (!vapidConfigured) {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    vapidConfigured = true;
  }
  return true;
}

export function getPublicVapidKey(): string {
  return VAPID_PUBLIC_KEY;
}

// ─── Payload contract ───────────────────────────────────────────────────────

export const PUSH_NOTIFICATION_TYPES = [
  "comparison.completed",
  "comparison.failed",
  "comparison.reminder",
  "price.alert",
  "engage.welcome",
  "engage.suggest",
  "engage.winback",
  "engage.discovery",
  "test",
] as const;

/** Types that report the outcome of something the user asked for (gated by "results"). */
const RESULT_TYPES: ReadonlySet<PushNotificationType> = new Set([
  "comparison.completed",
  "comparison.failed",
  "price.alert",
]);

export type PushNotificationType = (typeof PUSH_NOTIFICATION_TYPES)[number];

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  type: PushNotificationType;
  comparisonId?: string;
  /** Delivery-log id; echoed back by the app when the notification is opened. */
  nid?: string;
}

const truncate = (value: string, max: number) =>
  value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;

type OutcomeCopy = { title: string; body: (query: string) => string };

/** Lock-screen copy for a finished research run, in the languages the app ships. */
const COMPLETED_COPY: Record<string, OutcomeCopy> = {
  en: { title: "Research complete", body: (q) => `Your comparison "${truncate(q, 120)}" is ready to review.` },
  az: { title: "Araşdırma tamamlandı", body: (q) => `"${truncate(q, 120)}" müqayisəniz hazırdır.` },
  ru: { title: "Исследование готово", body: (q) => `Сравнение «${truncate(q, 120)}» готово к просмотру.` },
};

const FAILED_COPY: Record<string, OutcomeCopy> = {
  en: { title: "Research needs attention", body: (q) => `"${truncate(q, 105)}" needs attention. Open it to retry.` },
  az: { title: "Araşdırma diqqət tələb edir", body: (q) => `"${truncate(q, 105)}" tamamlanmadı. Yenidən cəhd etmək üçün açın.` },
  ru: { title: "Исследование требует внимания", body: (q) => `Не удалось завершить «${truncate(q, 105)}». Откройте, чтобы повторить.` },
};

interface OutcomeParams {
  comparisonId: string;
  query: string;
  locale?: string;
}

function outcomePayload(
  type: "comparison.completed" | "comparison.failed",
  table: Record<string, OutcomeCopy>,
  { comparisonId, query, locale }: OutcomeParams,
): PushPayload {
  const copy = table[(locale || "en").slice(0, 2).toLowerCase()] ?? table.en;
  return {
    type,
    title: copy.title,
    body: copy.body(query),
    url: `/app/comparisons/${comparisonId}`,
    tag: `comparison:${comparisonId}`,
    comparisonId,
  };
}

/**
 * Pure builders so payloads are deterministic and unit-testable.
 * `url` is a path — the service worker resolves it against its own origin,
 * which also guarantees same-origin navigation targets.
 */
export function buildComparisonCompletedPayload(params: OutcomeParams): PushPayload {
  return outcomePayload("comparison.completed", COMPLETED_COPY, params);
}

export function buildComparisonFailedPayload(params: OutcomeParams): PushPayload {
  return outcomePayload("comparison.failed", FAILED_COPY, params);
}

/** Clearly labeled test notification — never used for production messaging. */
export function buildTestPayload(): PushPayload {
  return {
    type: "test",
    title: "[SideBy Test] Notifications enabled",
    body: "This is a test notification. You will be alerted when research completes or fails.",
    url: "/app/settings?tab=notifications",
    tag: `sideby:test:${Date.now()}`,
  };
}

// ─── Subscription storage ───────────────────────────────────────────────────

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

const SubscriptionInputSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(16).max(512),
    auth: z.string().min(8).max(512),
  }),
  expirationTime: z.number().nullable().optional(),
});

export type SubscriptionInput = z.infer<typeof SubscriptionInputSchema>;

export function validateSubscriptionInput(body: unknown): SubscriptionInput | null {
  const parsed = SubscriptionInputSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

const MAX_SUBSCRIPTIONS_PER_USER = 10;

export async function upsertSubscription(
  db: DbClient,
  clerkUserId: string,
  input: SubscriptionInput,
  userAgent?: string,
): Promise<StoredPushSubscription> {
  const [row] = await db
    .insert(pushSubscriptions)
    .values({
      clerkUserId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      expirationTime: input.expirationTime ? new Date(input.expirationTime) : null,
      userAgent: userAgent?.slice(0, 400) ?? null,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        clerkUserId,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        expirationTime: input.expirationTime ? new Date(input.expirationTime) : null,
        userAgent: userAgent?.slice(0, 400) ?? null,
        updatedAt: new Date(),
      },
    })
    .returning();

  await pruneExcessSubscriptions(db, clerkUserId);

  return row as StoredPushSubscription;
}

async function pruneExcessSubscriptions(db: DbClient, clerkUserId: string): Promise<void> {
  const rows = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.clerkUserId, clerkUserId))
    .orderBy(desc(pushSubscriptions.updatedAt));

  // Keep the most recently seen devices; without the ordering this could
  // delete the subscription that was just registered.
  const excessIds = rows.slice(MAX_SUBSCRIPTIONS_PER_USER).map((row) => row.id);
  if (excessIds.length > 0) {
    await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, excessIds));
  }
}

export async function removeSubscription(
  db: DbClient,
  clerkUserId: string,
  endpoint: string,
): Promise<boolean> {
  const removed = await db
    .delete(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.clerkUserId, clerkUserId),
        eq(pushSubscriptions.endpoint, endpoint),
      ),
    )
    .returning({ id: pushSubscriptions.id });
  return removed.length > 0;
}

export async function removeAllSubscriptions(
  db: DbClient,
  clerkUserId: string,
): Promise<number> {
  const removed = await db
    .delete(pushSubscriptions)
    .where(eq(pushSubscriptions.clerkUserId, clerkUserId))
    .returning({ id: pushSubscriptions.id });
  const nativeRemoved = await removeAllAppleDevices(db, clerkUserId).catch(() => 0);
  return removed.length + nativeRemoved;
}

export async function listUserSubscriptions(
  db: DbClient,
  clerkUserId: string,
): Promise<StoredPushSubscription[]> {
  const rows = await db
    .select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.clerkUserId, clerkUserId));
  return rows;
}

// ─── Delivery ───────────────────────────────────────────────────────────────

export interface DeliveryResult {
  ok: boolean;
  expired: boolean;
  error?: string;
}

export type PushDeliveryFn = (
  subscription: StoredPushSubscription,
  payload: PushPayload,
) => Promise<DeliveryResult>;

export type PushSender = typeof webpush.sendNotification;

const PUSH_ATTEMPTS = 2;
const PUSH_RETRY_DELAY_MS = 750;
/** A hung push service must not hold the research job open. */
const PUSH_TIMEOUT_MS = 10_000;
const NETWORK_ERROR_CODES = new Set(["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN"]);

/** Default delivery via web-push; maps 404/410 to "expired subscription". */
export const deliverToSubscription = async (
  subscription: StoredPushSubscription,
  payload: PushPayload,
  sendNotification: PushSender = webpush.sendNotification.bind(webpush),
): Promise<DeliveryResult> => {
  if (!ensureVapid()) {
    return { ok: false, expired: false, error: "push-not-configured" };
  }

  const send = () =>
    sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      JSON.stringify(payload),
      {
        TTL: 60 * 60 * 24, // 24h — notifications older than a day are noise
        timeout: PUSH_TIMEOUT_MS,
        // Results the user is waiting for should wake an idle phone.
        urgency: RESULT_TYPES.has(payload.type) ? "high" : "normal",
      },
    );

  for (let attempt = 1; ; attempt += 1) {
    try {
      await send();
      return { ok: true, expired: false };
    } catch (error) {
      const statusCode =
        typeof error === "object" && error !== null && "statusCode" in error
          ? Number((error as { statusCode: unknown }).statusCode)
          : undefined;

      if (statusCode === 404 || statusCode === 410) {
        return { ok: false, expired: true, error: `subscription-${statusCode}` };
      }

      // Throttling, push-service errors and dropped connections clear quickly:
      // try once more. A duplicate replaces itself because the tag is the same.
      const code = (error as { code?: unknown } | null)?.code;
      const transient =
        statusCode === 429 ||
        (statusCode !== undefined && statusCode >= 500) ||
        (typeof code === "string" && NETWORK_ERROR_CODES.has(code));
      if (transient && attempt < PUSH_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, PUSH_RETRY_DELAY_MS));
        continue;
      }

      return {
        ok: false,
        expired: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
};

export interface DeliverySummary {
  sent: number;
  failed: number;
  expiredEndpoints: string[];
}

/**
 * Send one payload to every subscription of a user. Expired endpoints
 * (404/410 from the push service) are returned so callers can prune them.
 */
export async function sendPayloadToSubscriptions(
  subscriptions: StoredPushSubscription[],
  payload: PushPayload,
  deliver: PushDeliveryFn = deliverToSubscription,
): Promise<DeliverySummary> {
  const summary: DeliverySummary = { sent: 0, failed: 0, expiredEndpoints: [] };

  for (const subscription of subscriptions) {
    let result: DeliveryResult;
    try {
      result = await deliver(subscription, payload);
    } catch (error) {
      result = {
        ok: false,
        expired: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }

    if (result.ok) {
      summary.sent++;
    } else {
      summary.failed++;
      if (result.expired) {
        summary.expiredEndpoints.push(subscription.endpoint);
      }
    }
  }

  return summary;
}

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return candidate?.code === "23505" || candidate?.cause?.code === "23505";
}

export interface PushLogMeta {
  topic?: string | null;
  category?: string | null;
  variant?: string | null;
}

/**
 * Fans an event out to both Web Push and native iOS (APNs), sharing preference
 * checks, delivery-log bookkeeping, and notification IDs (`nid`) so native-only
 * users participate identically in engagement tracking and fatigue limits.
 */
export async function notifyUserOfComparisonEvent(params: {
  userId: string;
  payload: PushPayload;
  log?: PushLogMeta;
  /** Reuse a caller's client (the engagement cycle sends many pushes per run). */
  db?: DbClient;
  /** Injected in tests. */
  deliver?: PushDeliveryFn;
  apnsSend?: ApnsSendFn;
  apnsConfig?: ApnsConfig | null;
}): Promise<DeliverySummary | null> {
  const webReady = isPushConfigured() || Boolean(params.deliver);
  const resolvedApnsConfig =
    params.apnsConfig === undefined ? readApnsConfig() : params.apnsConfig;
  const apnsReady = resolvedApnsConfig !== null && (isApnsConfigured() || Boolean(params.apnsConfig));

  if (!webReady && !apnsReady) return null;

  try {
    const db = params.db ?? createDbClient();

    if (RESULT_TYPES.has(params.payload.type)) {
      // Best-effort: before migration 022 is applied the table is missing and
      // result alerts must keep working.
      const prefs = await db
        .select({ allowResults: pushEngagementState.allowResults })
        .from(pushEngagementState)
        .where(eq(pushEngagementState.clerkUserId, params.userId))
        .limit(1)
        .then((rows) => rows[0])
        .catch(() => undefined);
      if (prefs && !prefs.allowResults) return null;
    }

    if (
      apnsReady &&
      resolvedApnsConfig &&
      params.payload.comparisonId &&
      (params.payload.type === "comparison.completed" || params.payload.type === "comparison.failed")
    ) {
      await updateLiveActivities({
        db,
        comparisonId: params.payload.comparisonId,
        status: params.payload.type === "comparison.completed" ? "completed" : "failed",
        progress: params.payload.type === "comparison.completed" ? 100 : 0,
        send: params.apnsSend,
        config: resolvedApnsConfig,
      }).catch((error) => {
        logger.warn("APNs Live Activity update failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    const [subscriptions, allNativeDevices] = await Promise.all([
      webReady ? listUserSubscriptions(db, params.userId) : Promise.resolve([]),
      apnsReady && resolvedApnsConfig
        ? listDeliverableAppleDevices(db, params.userId)
        : Promise.resolve([]),
    ]);

    const nativeDevices = resolvedApnsConfig
      ? allNativeDevices.filter((device) => device.bundleId === resolvedApnsConfig.bundleId)
      : [];

    if (subscriptions.length === 0 && nativeDevices.length === 0) {
      return null;
    }

    let payload = params.payload;
    let logId: string | null = null;
    try {
      const [row] = await db
        .insert(pushDeliveryLog)
        .values({
          clerkUserId: params.userId,
          kind: payload.type,
          topic: params.log?.topic ?? payload.comparisonId ?? null,
          category: params.log?.category ?? null,
          variant: params.log?.variant ?? null,
        })
        .returning({ id: pushDeliveryLog.id });
      logId = row?.id ?? null;
      if (logId) payload = { ...payload, nid: logId };
    } catch (error) {
      // A second reminder for the same comparison hits the partial unique index: stay quiet.
      if (payload.type === "comparison.reminder" && isUniqueViolation(error)) return null;
      // Logging is best-effort: a missing table must never block delivery.
      logger.warn("Push delivery log insert failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const emptyWeb: DeliverySummary = { sent: 0, failed: 0, expiredEndpoints: [] };
    const [webSummary, nativeSummary] = await Promise.all([
      subscriptions.length > 0
        ? sendPayloadToSubscriptions(subscriptions, payload, params.deliver)
        : Promise.resolve(emptyWeb),
      nativeDevices.length > 0 && resolvedApnsConfig
        ? notifyAppleDevices({
            db,
            userId: params.userId,
            payload,
            send: params.apnsSend,
            config: resolvedApnsConfig,
            skipResultPrefCheck: true,
            preloadedDevices: nativeDevices,
          }).catch((error) => {
            logger.warn("APNs notification failed", {
              error: error instanceof Error ? error.message : String(error),
            });
            return null;
          })
        : Promise.resolve(null),
    ]);

    const totalSent = webSummary.sent + (nativeSummary?.sent ?? 0);
    const totalFailed = webSummary.failed + (nativeSummary?.removed ?? 0);

    if (logId) {
      if (totalSent > 0) {
        await db
          .update(pushDeliveryLog)
          .set({ devicesReached: totalSent })
          .where(eq(pushDeliveryLog.id, logId));
      } else {
        await db.delete(pushDeliveryLog).where(eq(pushDeliveryLog.id, logId));
      }
    }

    // Prune dead browser endpoints so future sends stay fast (dead APNs tokens were pruned above).
    if (webSummary.expiredEndpoints.length > 0) {
      await db
        .delete(pushSubscriptions)
        .where(inArray(pushSubscriptions.endpoint, webSummary.expiredEndpoints));
      logger.info("Pruned expired push subscriptions", {
        count: webSummary.expiredEndpoints.length,
      });
    }

    logger.info("Delivered push notifications", {
      type: params.payload.type,
      webSent: webSummary.sent,
      nativeSent: nativeSummary?.sent ?? 0,
      failed: totalFailed,
      pruned: webSummary.expiredEndpoints.length + (nativeSummary?.removed ?? 0),
    });

    return {
      sent: totalSent,
      failed: totalFailed,
      expiredEndpoints: webSummary.expiredEndpoints,
    };
  } catch (error) {
    logger.warn("Push notification delivery failed", {
      type: params.payload.type,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * Best-effort silent background sync push so connected iOS clients pull
 * delta changes made on Web or another device without showing an alert.
 */
export async function notifySilentDeviceSync(
  userId: string | null | undefined,
  reason: string,
  comparisonId?: string | null,
  db?: DbClient,
): Promise<void> {
  if (!userId || !isApnsConfigured()) return;
  try {
    const client = db ?? createDbClient();
    await sendSilentSyncPush({ db: client, userId, reason, comparisonId });
  } catch (error) {
    logger.warn("APNs silent sync failed", {
      reason,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
