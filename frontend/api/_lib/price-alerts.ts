/**
 * Price-change monitoring.
 *
 * Alerts are evaluated against the *cited* entry price that the pricing
 * extractor finds in the comparison's current research record. Refreshes
 * (manual or watchlist-driven) produce new records; evaluation runs on page
 * view and in the daily cron, so a refreshed price triggers the alert once.
 * No price is ever inferred: if the record cites none, nothing triggers.
 */
import { and, asc, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import type { DbClient } from "../../src/db/index.js";
import { comparisons, comparisonVersions, priceAlerts } from "../../src/db/schema.js";
import { extractPricing, formatMoney, type InsightResult, type PricePoint } from "../../src/lib/insights/index.js";
import { createNotification } from "./notifications.js";
import { logger } from "./log.js";
import { canAccessComparisonAsMember } from "./db-auth.js";

export type AlertRule = {
  condition: "below" | "above" | "any_change";
  targetAmount: number | null;
  currency: string | null;
  lastSeenAmount: number | null;
  lastSeenCurrency: string | null;
  lastSeenPeriod: string | null;
};

export type AlertEvaluation = {
  triggered: boolean;
  current: { amount: number; currency: string; period: string } | null;
  reason: "no_cited_price" | "currency_mismatch" | "threshold_met" | "price_changed" | "no_change" | "threshold_not_met";
};

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export const currentEntryPrice = (result: InsightResult | null, entity: "a" | "b"): PricePoint | null =>
  result ? extractPricing(result).byEntity[entity].entry : null;

/** Pure rule evaluation — unit-tested. */
export const evaluateAlertRule = (rule: AlertRule, entry: PricePoint | null): AlertEvaluation => {
  if (!entry) return { triggered: false, current: null, reason: "no_cited_price" };
  const current = { amount: entry.amount, currency: entry.currency, period: entry.period };
  if (rule.condition === "any_change") {
    if (rule.lastSeenAmount === null) return { triggered: false, current, reason: "no_change" };
    const changed =
      Math.abs(rule.lastSeenAmount - entry.amount) > 0.004 ||
      (rule.lastSeenCurrency !== null && rule.lastSeenCurrency !== entry.currency) ||
      (rule.lastSeenPeriod !== null && rule.lastSeenPeriod !== entry.period);
    return { triggered: changed, current, reason: changed ? "price_changed" : "no_change" };
  }
  if (rule.targetAmount === null || !rule.currency) return { triggered: false, current, reason: "threshold_not_met" };
  if (rule.currency !== entry.currency) return { triggered: false, current, reason: "currency_mismatch" };
  const met = rule.condition === "below" ? entry.amount <= rule.targetAmount : entry.amount >= rule.targetAmount;
  return { triggered: met, current, reason: met ? "threshold_met" : "threshold_not_met" };
};

type AlertRow = typeof priceAlerts.$inferSelect;

export const ruleFromRow = (row: AlertRow): AlertRule => ({
  condition: row.condition,
  targetAmount: toNumber(row.targetAmount),
  currency: row.currency,
  lastSeenAmount: toNumber(row.lastSeenAmount),
  lastSeenCurrency: row.lastSeenCurrency,
  lastSeenPeriod: row.lastSeenPeriod,
});

const describeTrigger = (row: AlertRow, evaluation: AlertEvaluation) => {
  const now = evaluation.current ? formatMoney(evaluation.current.amount, evaluation.current.currency) : "";
  if (evaluation.reason === "price_changed") {
    const before = row.lastSeenAmount !== null && row.lastSeenCurrency ? formatMoney(Number(row.lastSeenAmount), row.lastSeenCurrency) : "the previous price";
    return `${row.entityName}: cited price changed from ${before} to ${now}.`;
  }
  const target = row.targetAmount !== null && row.currency ? formatMoney(Number(row.targetAmount), row.currency) : "";
  return `${row.entityName}: cited price is ${now} (${row.condition === "below" ? "at or below" : "at or above"} ${target}).`;
};

/** Evaluate the given alerts against their comparisons' current records and persist the outcome. */
export async function evaluateAlerts(db: DbClient, rows: AlertRow[]): Promise<{ checked: number; triggered: number }> {
  if (rows.length === 0) return { checked: 0, triggered: 0 };
  const accessible: AlertRow[] = [];
  for (const row of rows) {
    if (await canAccessComparisonAsMember(db, row.userId, row.comparisonId)) {
      accessible.push(row);
    } else {
      await db.update(priceAlerts).set({ status: "paused", updatedAt: new Date() }).where(eq(priceAlerts.id, row.id));
    }
  }
  if (accessible.length === 0) return { checked: 0, triggered: 0 };
  const ids = [...new Set(accessible.map((row) => row.comparisonId))];
  const results = await db.select({ id: comparisons.id, result: comparisons.result }).from(comparisons).where(inArray(comparisons.id, ids));
  const byId = new Map(results.map((row) => [row.id, (row.result as InsightResult | null) ?? null]));
  let triggered = 0;
  for (const row of accessible) {
    const entry = currentEntryPrice(byId.get(row.comparisonId) ?? null, row.entity);
    const evaluation = evaluateAlertRule(ruleFromRow(row), entry);
    const now = new Date();
    await db
      .update(priceAlerts)
      .set({
        lastCheckedAt: now,
        updatedAt: now,
        ...(evaluation.current
          ? {
              lastSeenAmount: evaluation.current.amount.toFixed(2),
              lastSeenCurrency: evaluation.current.currency,
              lastSeenPeriod: evaluation.current.period,
            }
          : {}),
        ...(evaluation.triggered ? { status: "triggered" as const, triggeredAt: now } : {}),
      })
      .where(eq(priceAlerts.id, row.id));
    if (evaluation.triggered) {
      triggered += 1;
      await createNotification(db, {
        userId: row.userId,
        kind: "price_alert",
        title: `Price alert: ${row.entityName}`,
        body: describeTrigger(row, evaluation),
        link: `/app/comparisons/${row.comparisonId}`,
        metadata: { alertId: row.id, comparisonId: row.comparisonId, amount: evaluation.current?.amount, currency: evaluation.current?.currency },
        dedupeKey: `price-alert:${row.id}:${evaluation.current?.amount}:${evaluation.current?.currency}`,
        push: { type: "price.alert", comparisonId: row.comparisonId },
      }).catch((error) => logger.warn("Price alert notification failed", { error: error instanceof Error ? error.message : String(error) }));
    }
  }
  return { checked: accessible.length, triggered };
}

/** Cron entry: active alerts whose comparison changed since the last check. */
export async function runDuePriceAlerts(db: DbClient, limit = 100) {
  const due = await db
    .select({ alert: priceAlerts })
    .from(priceAlerts)
    .innerJoin(comparisons, eq(priceAlerts.comparisonId, comparisons.id))
    .where(and(eq(priceAlerts.status, "active"), or(isNull(priceAlerts.lastCheckedAt), gt(comparisons.updatedAt, priceAlerts.lastCheckedAt))))
    .orderBy(asc(priceAlerts.lastCheckedAt))
    .limit(limit);
  return evaluateAlerts(db, due.map((row) => row.alert));
}

export type PriceHistoryPoint = { at: string; version: number | null; a: PricePoint | null; b: PricePoint | null };

/** Entry prices across stored research versions plus the live record, oldest first. */
export async function loadPriceHistory(db: DbClient, comparisonId: string, live: { result: InsightResult | null; updatedAt: Date }) {
  const versions = await db
    .select({ number: comparisonVersions.versionNumber, result: comparisonVersions.result, at: comparisonVersions.createdAt })
    .from(comparisonVersions)
    .where(eq(comparisonVersions.comparisonId, comparisonId))
    .orderBy(desc(comparisonVersions.versionNumber))
    .limit(24);
  const points: PriceHistoryPoint[] = versions
    .reverse()
    .map((version) => {
      const pricing = version.result ? extractPricing(version.result as InsightResult) : null;
      return { at: version.at.toISOString(), version: version.number, a: pricing?.byEntity.a.entry ?? null, b: pricing?.byEntity.b.entry ?? null };
    });
  if (live.result) {
    const pricing = extractPricing(live.result);
    points.push({ at: live.updatedAt.toISOString(), version: null, a: pricing.byEntity.a.entry, b: pricing.byEntity.b.entry });
  }
  return points;
}
