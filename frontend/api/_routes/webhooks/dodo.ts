import { and, eq, sql } from "drizzle-orm";
import { createDbClient } from "../../../src/db/index.js";
import {
  organizations,
  subscriptions,
  users,
  webhookEvents,
} from "../../../src/db/schema.js";
import { readRawBody, verifyDodoWebhookSignature } from "../../_lib/dodo.js";
import { logger } from "../../_lib/log.js";
import { sendBillingAlert } from "../../_lib/email.js";
import {
  resolveCanonicalPlanByProductId,
  toDbPlan,
  type PaidCanonicalPlan,
} from "../../../src/lib/snapsolve-plans.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = {
  runtime: "nodejs",
  maxDuration: 20,
  api: {
    bodyParser: false,
  },
};

type DodoWebhookPayload = {
  type: string;
  data: {
    subscription_id?: string;
    customer_id?: string;
    status?: string;
    product_id?: string;
    plan_id?: string;
    current_period_start?: string;
    current_period_end?: string;
    current_billing_period?: {
      starts_at?: string;
      ends_at?: string;
    } | null;
    canceled_at?: string | null;
    metadata?: {
      user_id?: string;
      org_id?: string | null;
      plan?: string;
    } | null;
  };
};

export function normalizeStatus(status?: string): "active" | "canceled" | "past_due" | "paused" | "trialing" {
  const s = (status || "").toLowerCase();
  if (s === "active") return "active";
  if (s === "trialing") return "trialing";
  if (s === "on_hold" || s === "past_due") return "past_due";
  if (s === "paused") return "paused";
  if (s === "cancelled" || s === "canceled" || s === "expired" || s === "failed") return "canceled";
  return "canceled";
}

/**
 * Resolves a Dodo webhook payload strictly from its product ID against
 * SnapSolve Core's canonical tiers (`pulse` / `core` / `orbit`).
 * Fails closed (returns `null`) on missing or unknown product IDs — untrusted
 * `metadata.plan` is never used to grant access.
 */
export function resolveDodoWebhookPlan(
  productId?: string | null,
  env: Record<string, string | undefined> = process.env,
): PaidCanonicalPlan | null {
  return resolveCanonicalPlanByProductId(productId, env);
}

/**
 * Pure decision for the past-due billing alert. Returns true only on a genuine
 * transition *into* past_due, so retries and replays of the same event never
 * re-fire the alert. The caller is responsible for reading `previousStatus`
 * under a row lock (see `processDodoWebhook`) so concurrent duplicate
 * deliveries cannot both observe the pre-transition state.
 */
export function shouldAlertOnPastDue(
  previousStatus: string | null | undefined,
  newStatus: string,
): boolean {
  return newStatus === "past_due" && previousStatus !== "past_due";
}

function parseDate(value?: string | null) {
  return value ? new Date(value) : null;
}

function readWebhookId(headers: Record<string, string | string[] | undefined>): string | null {
  const value = headers["webhook-id"];
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : null;
}

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  if (request.method !== "POST") {
    return response.status(405).json({ error: "Method not allowed" });
  }

  let rawBody = "";
  try {
    rawBody = await readRawBody(request);
    verifyDodoWebhookSignature(rawBody, request.headers);
  } catch (error) {
    logger.warn("Dodo webhook signature rejected", {
      provider: "dodo",
      errorName: error instanceof Error ? error.name : "Error",
    });
    // Never persist unauthenticated/invalid-signature payloads or echo raw verifier errors.
    return response.status(401).json({ error: "Invalid webhook signature." });
  }

  const webhookId = readWebhookId(request.headers);
  if (!webhookId) {
    return response.status(400).json({ error: "Missing webhook-id header." });
  }

  let payload: DodoWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as DodoWebhookPayload;
  } catch {
    return response.status(400).json({ error: "Invalid webhook payload." });
  }

  try {
    const db = createDbClient();
    const outcome = await db.transaction(async (tx) => {
      // Serialize deliveries of the same webhook-id so concurrent retries cannot double-apply.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`dodo_webhook:${webhookId}`}))`);

      const [existingEvent] = await tx
        .select({ id: webhookEvents.id })
        .from(webhookEvents)
        .where(
          and(
            eq(webhookEvents.provider, "dodo"),
            eq(webhookEvents.signatureValid, true),
            sql`${webhookEvents.payload}->>'_webhookId' = ${webhookId}`,
          ),
        )
        .limit(1);

      if (existingEvent) {
        return { duplicate: true as const, alertUserId: null as string | null };
      }

      const alertUserId = await processDodoWebhookInTx(tx, payload);

      await tx.insert(webhookEvents).values({
        provider: "dodo",
        eventType: payload.type || "unknown",
        payload: { ...payload, _webhookId: webhookId },
        signatureValid: true,
        processedAt: new Date(),
      });

      return { duplicate: false as const, alertUserId };
    });

    if (outcome.duplicate) {
      return response.status(200).json({ received: true, duplicate: true });
    }

    if (outcome.alertUserId) {
      await sendBillingAlert({
        userId: outcome.alertUserId,
        subject: "SideBy billing needs attention",
        message: "Your SideBy subscription is past due. Please update your payment method in the billing portal.",
      }).catch((error) => {
        logger.warn("Billing alert email failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    return response.status(200).json({ received: true });
  } catch (error) {
    const statusCode =
      error instanceof Error && "statusCode" in error
        ? Number((error as Error & { statusCode?: unknown }).statusCode)
        : 500;
    const status = statusCode >= 400 && statusCode < 500 ? statusCode : 500;
    logger.error("Dodo webhook processing failed", error instanceof Error ? error : undefined, {
      provider: "dodo",
      webhookId,
      status,
    });

    return response.status(status).json({
      error: status === 400 ? "Webhook event rejected." : "Webhook processing failed.",
    });
  }
}

type DbTransaction = Parameters<Parameters<ReturnType<typeof createDbClient>["transaction"]>[0]>[0];

async function processDodoWebhookInTx(
  tx: DbTransaction,
  payload: DodoWebhookPayload,
): Promise<string | null> {
  const eventType = payload.type;
  if (!eventType || !eventType.startsWith("subscription.")) return null;

  const data = payload.data;
  const subscriptionId = data?.subscription_id;
  if (!subscriptionId) return null;

  const userId = data.metadata?.user_id || null;
  const orgId = data.metadata?.org_id || null;
  const customerId = data.customer_id || null;
  const productId = data.product_id || data.plan_id || null;
  const canonicalPlan = resolveDodoWebhookPlan(productId);
  if (!canonicalPlan || !productId) {
    throw Object.assign(
      new Error(`Rejected Dodo webhook: unknown product_id (${productId ?? "missing"}).`),
      { statusCode: 400 },
    );
  }
  const plan = toDbPlan(canonicalPlan);
  const newStatus = normalizeStatus(data.status);
  const periodStartStr = data.current_period_start || data.current_billing_period?.starts_at;
  const periodEndStr = data.current_period_end || data.current_billing_period?.ends_at;

  // Lock the existing subscription row (if any) so concurrent deliveries for
  // the same subscription cannot both observe "not yet past_due" and each fire
  // an alert. The advisory lock also covers the first delivery.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${subscriptionId}))`);

  const [existing] = await tx
    .select({ status: subscriptions.status })
    .from(subscriptions)
    .where(eq(subscriptions.providerSubscriptionId, subscriptionId))
    .for("update");

  if (customerId && userId) {
    await tx
      .update(users)
      .set({ providerCustomerId: customerId, updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  if (customerId && orgId) {
    await tx
      .update(organizations)
      .set({
        providerCustomerId: customerId,
        plan,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, orgId));
  }

  await tx
    .insert(subscriptions)
    .values({
      organizationId: orgId,
      userId,
      providerSubscriptionId: subscriptionId,
      providerPlanId: productId,
      status: newStatus,
      currentPeriodStart: parseDate(periodStartStr),
      currentPeriodEnd: parseDate(periodEndStr),
      canceledAt: parseDate(data.canceled_at),
    })
    .onConflictDoUpdate({
      target: subscriptions.providerSubscriptionId,
      set: {
        organizationId: orgId,
        userId,
        providerPlanId: productId,
        status: newStatus,
        currentPeriodStart: parseDate(periodStartStr),
        currentPeriodEnd: parseDate(periodEndStr),
        canceledAt: parseDate(data.canceled_at),
        updatedAt: new Date(),
      },
    });

  const previousStatus = existing?.status ?? null;
  return shouldAlertOnPastDue(previousStatus, newStatus) && Boolean(userId) ? userId : null;
}
