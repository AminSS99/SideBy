/**
 * Push engagement engine — database orchestration for the notification cycle.
 *
 *  • recordActivity      app heartbeat: last-active time, timezone, locale, open attribution
 *  • runEngagementCycle  cron-driven: welcome / suggestion / win-back nudges and
 *                        "your comparison is waiting" reminders
 *  • get/updatePreferences  user controls (frequency + per-category toggles)
 *
 * Comparison completed/failed pushes are NOT scheduled here: the job engine
 * fires them the moment a run finishes, whether or not the app is open.
 * See engagement-planner.ts for every timing/selection rule.
 */
import { and, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { DbClient } from "../../src/db/index.js";
import {
  apnsDevices,
  comparisons,
  pushDeliveryLog,
  pushEngagementState,
  pushSubscriptions,
} from "../../src/db/schema.js";
import { createNotification } from "./notifications.js";
import { logger } from "./log.js";
import {
  buildEngagementCopy,
  chooseEngagementKind,
  composeUrl,
  evaluateSendGate,
  isDormant,
  isFrequency,
  isInsideSendWindow,
  isValidTimeZone,
  learnPreferredHour,
  normalizeLocale,
  pickSuggestions,
  planNextEligibleAt,
  planWelcomeAt,
  REMINDER_AFTER_MS,
  REMINDER_MAX_AGE_MS,
  snapIntoSendWindow,
  type EngagementFrequency,
  type HistoryItem,
  type Rng,
} from "./engagement-planner.js";
import { notifyUserOfComparisonEvent, type PushDeliveryFn, type PushNotificationType } from "./push.js";
import { markDiscoveryOpenedFromPush, markDiscoveryPushed, prepareDiscoveryPush } from "./discovery-engine.js";

const DAY_MS = 86_400_000;
const CYCLE_USER_LIMIT = 40;
const CYCLE_TIME_BUDGET_MS = 20_000;
const LOG_RETENTION_DAYS = 120;

export interface PushPreferences {
  frequency: EngagementFrequency;
  allowResults: boolean;
  allowSuggestions: boolean;
  allowReminders: boolean;
}

export const DEFAULT_PREFERENCES: PushPreferences = {
  frequency: "balanced",
  allowResults: true,
  allowSuggestions: true,
  allowReminders: true,
};

type StateRow = typeof pushEngagementState.$inferSelect;

const activeFrequency = (value: string): Exclude<EngagementFrequency, "off"> =>
  value === "light" || value === "lively" ? value : "balanced";

async function hasDevice(db: DbClient, userId: string): Promise<boolean> {
  const [webRows, appleRows] = await Promise.all([
    db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.clerkUserId, userId))
      .limit(1),
    db
      .select({ id: apnsDevices.id })
      .from(apnsDevices)
      .where(eq(apnsDevices.clerkUserId, userId))
      .limit(1)
      .catch(() => []),
  ]);
  return webRows.length > 0 || appleRows.length > 0;
}

/**
 * Called when a device subscribes. Schedules the one-time welcome nudge (or,
 * for returning users, the next regular one) if nothing is scheduled yet.
 */
export async function onDeviceSubscribed(
  db: DbClient,
  userId: string,
  now: Date = new Date(),
  rng: Rng = Math.random,
): Promise<void> {
  const [existing] = await db
    .select()
    .from(pushEngagementState)
    .where(eq(pushEngagementState.clerkUserId, userId))
    .limit(1);

  if (!existing) {
    await db
      .insert(pushEngagementState)
      .values({ clerkUserId: userId, nextEligibleAt: planWelcomeAt(now, null, rng) })
      .onConflictDoNothing();
    return;
  }
  if (existing.frequency === "off" || existing.nextEligibleAt !== null) return;

  const nextEligibleAt =
    existing.welcomeSentAt === null
      ? planWelcomeAt(now, existing.timezone, rng)
      : planNextEligibleAt(
          {
            now,
            frequency: activeFrequency(existing.frequency),
            ignoredStreak: 0,
            timeZone: existing.timezone,
            preferredHour: existing.preferredHour,
          },
          rng,
        );
  await db
    .update(pushEngagementState)
    .set({ nextEligibleAt, updatedAt: now })
    .where(eq(pushEngagementState.clerkUserId, userId));
}

// ─── Activity + opens ───────────────────────────────────────────────────────

export interface ActivityInput {
  timezone?: unknown;
  locale?: unknown;
  openedNotificationId?: unknown;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Heartbeat from the signed-in app. Creates the engagement row on first
 * contact (scheduling the welcome nudge), clears the ignored streak — the
 * user is clearly around — and attributes notification opens so the planner
 * can learn the hour of day this person actually responds at.
 */
export async function recordActivity(
  db: DbClient,
  userId: string,
  input: ActivityInput,
  now: Date = new Date(),
  rng: Rng = Math.random,
): Promise<{ opened: boolean }> {
  const timezone = isValidTimeZone(input.timezone) ? input.timezone : null;
  // Absent means "unchanged" — attribution-only pings must not reset the language to English.
  const locale = typeof input.locale === "string" && input.locale.length > 0 ? normalizeLocale(input.locale) : null;

  const [existing] = await db
    .select()
    .from(pushEngagementState)
    .where(eq(pushEngagementState.clerkUserId, userId))
    .limit(1);

  const effectiveZone = timezone ?? existing?.timezone ?? null;
  // Only users with a reachable device are scheduled; subscribing later wakes the engine.
  const reachable = await hasDevice(db, userId);

  if (!existing) {
    await db
      .insert(pushEngagementState)
      .values({
        clerkUserId: userId,
        timezone,
        ...(locale ? { locale } : {}),
        lastActiveAt: now,
        nextEligibleAt: reachable ? planWelcomeAt(now, effectiveZone, rng) : null,
      })
      .onConflictDoNothing();
  } else {
    const set: Partial<typeof pushEngagementState.$inferInsert> = {
      lastActiveAt: now,
      ignoredStreak: 0,
      updatedAt: now,
    };
    if (timezone) set.timezone = timezone;
    if (locale) set.locale = locale;

    const reactivated = reachable && (isDormant(existing.ignoredStreak) || existing.nextEligibleAt === null);
    const zoneLearned = timezone !== null && timezone !== existing.timezone;
    if (existing.frequency !== "off" && reachable && existing.welcomeSentAt === null && (zoneLearned || reactivated)) {
      // First real timezone for a user who has not had their welcome yet.
      set.nextEligibleAt = planWelcomeAt(now, effectiveZone, rng);
    } else if (existing.frequency !== "off" && reactivated) {
      set.nextEligibleAt = planNextEligibleAt(
        {
          now,
          frequency: activeFrequency(existing.frequency),
          ignoredStreak: 0,
          timeZone: effectiveZone,
          preferredHour: existing.preferredHour,
        },
        rng,
      );
    }

    await db.update(pushEngagementState).set(set).where(eq(pushEngagementState.clerkUserId, userId));
  }

  let opened = false;
  if (typeof input.openedNotificationId === "string" && UUID_RE.test(input.openedNotificationId)) {
    const marked = await db
      .update(pushDeliveryLog)
      .set({ openedAt: now })
      .where(
        and(
          eq(pushDeliveryLog.id, input.openedNotificationId),
          eq(pushDeliveryLog.clerkUserId, userId),
          isNull(pushDeliveryLog.openedAt),
        ),
      )
      .returning({ id: pushDeliveryLog.id, kind: pushDeliveryLog.kind, topic: pushDeliveryLog.topic });
    opened = marked.length > 0;
    for (const entry of marked) {
      if (entry.kind === "engage.discovery" && entry.topic && UUID_RE.test(entry.topic)) {
        await markDiscoveryOpenedFromPush(db, userId, entry.topic, now);
      }
    }

    if (opened) {
      const recent = await db
        .select({ openedAt: pushDeliveryLog.openedAt })
        .from(pushDeliveryLog)
        .where(and(eq(pushDeliveryLog.clerkUserId, userId), sql`${pushDeliveryLog.openedAt} IS NOT NULL`))
        .orderBy(desc(pushDeliveryLog.openedAt))
        .limit(12);
      const hour = learnPreferredHour(
        recent.flatMap((row) => (row.openedAt ? [row.openedAt] : [])),
        effectiveZone,
      );
      if (hour !== null) {
        await db
          .update(pushEngagementState)
          .set({ preferredHour: hour })
          .where(eq(pushEngagementState.clerkUserId, userId));
      }
    }
  }

  return { opened };
}

// ─── Preferences ────────────────────────────────────────────────────────────

export async function getPreferences(db: DbClient, userId: string): Promise<PushPreferences> {
  const [row] = await db
    .select()
    .from(pushEngagementState)
    .where(eq(pushEngagementState.clerkUserId, userId))
    .limit(1);
  if (!row) return { ...DEFAULT_PREFERENCES };
  return {
    frequency: isFrequency(row.frequency) ? row.frequency : DEFAULT_PREFERENCES.frequency,
    allowResults: row.allowResults,
    allowSuggestions: row.allowSuggestions,
    allowReminders: row.allowReminders,
  };
}

export async function updatePreferences(
  db: DbClient,
  userId: string,
  patch: Partial<PushPreferences>,
  now: Date = new Date(),
  rng: Rng = Math.random,
): Promise<PushPreferences> {
  const [existing] = await db
    .select()
    .from(pushEngagementState)
    .where(eq(pushEngagementState.clerkUserId, userId))
    .limit(1);

  const next: PushPreferences = {
    ...(existing
      ? {
          frequency: isFrequency(existing.frequency) ? existing.frequency : DEFAULT_PREFERENCES.frequency,
          allowResults: existing.allowResults,
          allowSuggestions: existing.allowSuggestions,
          allowReminders: existing.allowReminders,
        }
      : DEFAULT_PREFERENCES),
    ...patch,
  };

  let nextEligibleAt: Date | null | undefined;
  if (next.frequency === "off") {
    nextEligibleAt = null;
  } else if (!existing || existing.frequency === "off" || existing.nextEligibleAt === null) {
    nextEligibleAt = existing?.welcomeSentAt
      ? planNextEligibleAt(
          {
            now,
            frequency: next.frequency,
            ignoredStreak: 0,
            timeZone: existing.timezone,
            preferredHour: existing.preferredHour,
          },
          rng,
        )
      : planWelcomeAt(now, existing?.timezone ?? null, rng);
  }

  await db
    .insert(pushEngagementState)
    .values({
      clerkUserId: userId,
      ...next,
      ...(nextEligibleAt !== undefined ? { nextEligibleAt } : {}),
    })
    .onConflictDoUpdate({
      target: pushEngagementState.clerkUserId,
      set: {
        ...next,
        ...(nextEligibleAt !== undefined ? { nextEligibleAt } : {}),
        updatedAt: now,
      },
    });

  return next;
}

// ─── Cycle ──────────────────────────────────────────────────────────────────

export interface EngagementCycleStats {
  bootstrapped: number;
  considered: number;
  sent: number;
  rescheduled: number;
  reminders: number;
  failures: number;
}

export interface EngagementCycleOptions {
  now?: Date;
  rng?: Rng;
  limit?: number;
  deliver?: PushDeliveryFn;
}

export async function runEngagementCycle(
  db: DbClient,
  options: EngagementCycleOptions = {},
): Promise<EngagementCycleStats> {
  const now = options.now ?? new Date();
  const rng = options.rng ?? Math.random;
  const started = Date.now();
  const stats: EngagementCycleStats = {
    bootstrapped: 0,
    considered: 0,
    sent: 0,
    rescheduled: 0,
    reminders: 0,
    failures: 0,
  };

  stats.bootstrapped = await bootstrapSubscribedUsers(db, now, rng);

  const due = await db
    .select()
    .from(pushEngagementState)
    .where(
      and(
        ne(pushEngagementState.frequency, "off"),
        eq(pushEngagementState.allowSuggestions, true),
        or(isNull(pushEngagementState.nextEligibleAt), lte(pushEngagementState.nextEligibleAt, now)),
      ),
    )
    .orderBy(pushEngagementState.nextEligibleAt)
    .limit(options.limit ?? CYCLE_USER_LIMIT);

  for (const state of due) {
    if (Date.now() - started > CYCLE_TIME_BUDGET_MS) break;
    stats.considered += 1;
    try {
      const outcome = await processDueUser(db, state, now, rng, options.deliver);
      if (outcome === "sent") stats.sent += 1;
      else stats.rescheduled += 1;
    } catch (error) {
      stats.failures += 1;
      logger.warn("Engagement send failed", {
        error: error instanceof Error ? error.message : String(error),
      });
      // Push the retry out so one bad row cannot be re-processed every cycle.
      await db
        .update(pushEngagementState)
        .set({ nextEligibleAt: new Date(now.getTime() + 6 * 3_600_000) })
        .where(eq(pushEngagementState.clerkUserId, state.clerkUserId))
        .catch(() => undefined);
    }
  }

  if (Date.now() - started <= CYCLE_TIME_BUDGET_MS) {
    stats.reminders = await sendComparisonReminders(db, now, rng, options.deliver);
  }

  await db
    .delete(pushDeliveryLog)
    .where(lte(pushDeliveryLog.sentAt, new Date(now.getTime() - LOG_RETENTION_DAYS * DAY_MS)))
    .catch(() => undefined);

  return stats;
}

/** Users who subscribed before the engine existed (or without a heartbeat) still get scheduled. */
async function bootstrapSubscribedUsers(db: DbClient, now: Date, rng: Rng): Promise<number> {
  const missing = await db
    .selectDistinct({ userId: pushSubscriptions.clerkUserId })
    .from(pushSubscriptions)
    .leftJoin(pushEngagementState, eq(pushEngagementState.clerkUserId, pushSubscriptions.clerkUserId))
    .where(isNull(pushEngagementState.clerkUserId))
    .limit(100);

  if (missing.length === 0) return 0;
  await db
    .insert(pushEngagementState)
    .values(
      missing.map((row) => ({
        clerkUserId: row.userId,
        nextEligibleAt: planWelcomeAt(now, null, rng),
      })),
    )
    .onConflictDoNothing();
  return missing.length;
}

async function processDueUser(
  db: DbClient,
  state: StateRow,
  now: Date,
  rng: Rng,
  deliver?: PushDeliveryFn,
): Promise<"sent" | "rescheduled"> {
  const userId = state.clerkUserId;
  const reschedule = async (at: Date | null) => {
    await db
      .update(pushEngagementState)
      .set({ nextEligibleAt: at, updatedAt: now })
      .where(eq(pushEngagementState.clerkUserId, userId));
    return "rescheduled" as const;
  };

  if (!(await hasDevice(db, userId))) {
    // No device to reach. A fresh subscription wakes the engine via onDeviceSubscribed.
    return reschedule(null);
  }

  if (!isFrequency(state.frequency) || state.frequency === "off") return reschedule(null);

  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const [{ count: sentInLast7Days } = { count: 0 }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(pushDeliveryLog)
    .where(
      and(
        eq(pushDeliveryLog.clerkUserId, userId),
        gte(pushDeliveryLog.sentAt, weekAgo),
        inArray(pushDeliveryLog.kind, ["engage.welcome", "engage.suggest", "engage.winback", "engage.discovery"]),
      ),
    );

  const gate = evaluateSendGate({
    now,
    frequency: state.frequency,
    lastActiveAt: state.lastActiveAt,
    sentInLast7Days: Number(sentInLast7Days),
    ignoredStreak: state.ignoredStreak,
    timeZone: state.timezone,
  });

  if (!gate.ok) {
    switch (gate.reason) {
      case "off":
      case "dormant":
        return reschedule(null);
      case "recently-active":
        return reschedule(
          snapIntoSendWindow(
            new Date(now.getTime() + (3 + rng() * 6) * 3_600_000),
            state.timezone,
            state.preferredHour,
            rng,
          ),
        );
      case "weekly-cap":
        return reschedule(
          snapIntoSendWindow(new Date(now.getTime() + DAY_MS), state.timezone, state.preferredHour, rng),
        );
      case "quiet-hours":
        return reschedule(snapIntoSendWindow(now, state.timezone, state.preferredHour, rng));
    }
  }

  const sixtyDaysAgo = new Date(now.getTime() - 60 * DAY_MS);
  const [historyRows, logRows] = await Promise.all([
    db
      .select({
        query: comparisons.query,
        category: comparisons.taxonomyCategory,
        createdAt: comparisons.createdAt,
      })
      .from(comparisons)
      .where(eq(comparisons.clerkUserId, userId))
      .orderBy(desc(comparisons.createdAt))
      .limit(40),
    db
      .select({
        kind: pushDeliveryLog.kind,
        topic: pushDeliveryLog.topic,
        category: pushDeliveryLog.category,
        variant: pushDeliveryLog.variant,
        openedAt: pushDeliveryLog.openedAt,
      })
      .from(pushDeliveryLog)
      .where(and(eq(pushDeliveryLog.clerkUserId, userId), gte(pushDeliveryLog.sentAt, sixtyDaysAgo)))
      .orderBy(desc(pushDeliveryLog.sentAt))
      .limit(60),
  ]);

  const history: HistoryItem[] = historyRows.map((row) => ({
    query: row.query,
    category: row.category,
    createdAt: row.createdAt,
  }));
  const engageLogs = logRows.filter((row) => row.kind.startsWith("engage."));

  const inactiveDays = state.lastActiveAt
    ? Math.floor((now.getTime() - state.lastActiveAt.getTime()) / DAY_MS)
    : null;
  const kind = chooseEngagementKind({ welcomeSent: state.welcomeSentAt !== null, inactiveDays });
  const locale = normalizeLocale(state.locale);

  // A grounded discovery from the user's own data beats a generic suggestion.
  // Welcome stays a welcome; with nothing good to say we fall back as before.
  const discovery = kind === "engage.welcome" ? null : await prepareDiscoveryPush(db, userId, locale, { now, rng });

  let outbound: {
    type: PushNotificationType;
    title: string;
    body: string;
    url: string;
    tag: string;
    log: { topic: string; category: string; variant: string };
  };
  if (discovery) {
    outbound = {
      type: "engage.discovery",
      title: discovery.title,
      body: discovery.body,
      url: discovery.url,
      tag: "sideby:discovery",
      log: { topic: discovery.id, category: discovery.category, variant: discovery.kind },
    };
  } else {
    const suggestions = pickSuggestions(
      {
        now,
        history,
        openedCategories: engageLogs.flatMap((row) => (row.openedAt && row.category ? [row.category] : [])),
        recentlySuggested: engageLogs.flatMap((row) => (row.topic ? [row.topic] : [])),
        count: 3,
      },
      rng,
    );
    if (suggestions.length === 0) return reschedule(new Date(now.getTime() + DAY_MS));

    const lastVariant = engageLogs.find((row) => row.kind === kind)?.variant ?? null;
    const copy = buildEngagementCopy(
      { locale, kind, suggestions, inactiveDays: inactiveDays ?? undefined, personalized: history.length > 0 },
      rng,
      lastVariant,
    );
    const lead = suggestions[0];
    outbound = {
      type: kind,
      title: copy.title,
      body: copy.body,
      url: composeUrl(lead),
      // One slot for engagement nudges: a newer suggestion replaces an unseen older one.
      tag: "sideby:engage",
      log: { topic: lead.query, category: lead.category, variant: copy.variant },
    };
  }

  const summary = await notifyUserOfComparisonEvent({
    userId,
    db,
    deliver,
    log: outbound.log,
    payload: { type: outbound.type, title: outbound.title, body: outbound.body, url: outbound.url, tag: outbound.tag },
  });

  if (!summary || summary.sent === 0) {
    return reschedule(new Date(now.getTime() + DAY_MS));
  }

  const newStreak = state.ignoredStreak + 1;
  await db
    .update(pushEngagementState)
    .set({
      lastEngagementAt: now,
      engagementSentCount: state.engagementSentCount + 1,
      ignoredStreak: newStreak,
      welcomeSentAt: state.welcomeSentAt ?? now,
      // The nudge just sent may still be answered; stretch only for earlier ignores.
      nextEligibleAt: isDormant(newStreak)
        ? null
        : planNextEligibleAt(
            {
              now,
              frequency: state.frequency,
              ignoredStreak: Math.max(0, newStreak - 1),
              timeZone: state.timezone,
              preferredHour: state.preferredHour,
            },
            rng,
          ),
      updatedAt: now,
    })
    .where(eq(pushEngagementState.clerkUserId, userId));

  // Mirror into the in-app inbox so the bell shows it even if the push is dismissed.
  if (discovery) await markDiscoveryPushed(db, discovery.id, now).catch(() => undefined);

  await createNotification(db, {
    userId,
    kind: "system",
    title: outbound.title,
    body: outbound.body,
    link: outbound.url,
    metadata: { engagement: outbound.type, category: outbound.log.category },
    dedupeKey: `engage:${userId}:${now.toISOString().slice(0, 13)}`,
  }).catch(() => undefined);

  return "sent";
}

/**
 * One reminder per finished comparison the user has not returned to: the
 * app has not been opened since it completed, 4–48 hours ago.
 */
async function sendComparisonReminders(
  db: DbClient,
  now: Date,
  rng: Rng,
  deliver?: PushDeliveryFn,
): Promise<number> {
  const newest = new Date(now.getTime() - REMINDER_AFTER_MS);
  const oldest = new Date(now.getTime() - REMINDER_MAX_AGE_MS);

  const candidates = await db
    .select({
      id: comparisons.id,
      query: comparisons.query,
      userId: comparisons.clerkUserId,
      completedAt: comparisons.updatedAt,
      category: comparisons.taxonomyCategory,
      timezone: pushEngagementState.timezone,
      locale: pushEngagementState.locale,
      lastActiveAt: pushEngagementState.lastActiveAt,
      allowReminders: pushEngagementState.allowReminders,
    })
    .from(comparisons)
    .leftJoin(pushEngagementState, eq(pushEngagementState.clerkUserId, comparisons.clerkUserId))
    .where(
      and(
        eq(comparisons.status, "completed"),
        sql`${comparisons.clerkUserId} IS NOT NULL`,
        gte(comparisons.updatedAt, oldest),
        lte(comparisons.updatedAt, newest),
        sql`EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.clerk_user_id = ${comparisons.clerkUserId})`,
        sql`NOT EXISTS (
          SELECT 1 FROM push_delivery_log l
          WHERE l.clerk_user_id = ${comparisons.clerkUserId}
            AND l.kind = 'comparison.reminder'
            AND l.topic = ${comparisons.id}::text
        )`,
      ),
    )
    .orderBy(comparisons.updatedAt)
    .limit(60);

  const seenUsers = new Set<string>();
  let sent = 0;

  for (const row of candidates) {
    if (!row.userId || seenUsers.has(row.userId)) continue;
    if (row.allowReminders === false) continue;
    // The user opened the app after it finished — they've likely seen it.
    if (row.lastActiveAt && row.lastActiveAt.getTime() >= row.completedAt.getTime()) continue;
    if (!isInsideSendWindow(now, row.timezone)) continue;
    seenUsers.add(row.userId);

    const copy = buildEngagementCopy(
      {
        locale: normalizeLocale(row.locale),
        kind: "comparison.reminder",
        suggestions: [],
        comparisonQuery: row.query,
        personalized: true,
      },
      rng,
    );

    const summary = await notifyUserOfComparisonEvent({
      userId: row.userId,
      db,
      deliver,
      log: { topic: row.id, category: row.category, variant: copy.variant },
      payload: {
        type: "comparison.reminder",
        title: copy.title,
        body: copy.body,
        url: `/app/comparisons/${row.id}`,
        tag: `comparison:${row.id}`,
        comparisonId: row.id,
      },
    });
    if (summary && summary.sent > 0) sent += 1;
  }

  return sent;
}
