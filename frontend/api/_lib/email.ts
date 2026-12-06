import { eq } from "drizzle-orm";
import { createDbClient } from "../../src/db/index.js";
import { users } from "../../src/db/schema.js";
import { logger } from "./log.js";
import { redisIncrement } from "./redis.js";

/**
 * Email spend guards.
 * - "notification" (default, e.g. comparison ready): counts against the global
 *   daily cap and, with a budgetUserKey, a per-user cap. Fails closed when the
 *   counter store is unavailable, so spend stays bounded.
 * - "billing": always sent. It bypasses the budget entirely and never touches
 *   the counter store, so a Redis outage or a busy day can never suppress a
 *   payment problem. Its only caller is the signed Dodo webhook, on a real
 *   transition into past_due, so sends stay bounded by provider events.
 * Account-security mail is sent by Clerk, not SideBy. There is deliberately no
 * unbudgeted "security" category: add one only together with a per-recipient
 * cap, because such mail is usually user-triggered (L-1).
 * Callers must opt in to an always-send category explicitly; anything
 * untagged is budgeted.
 */
export type EmailCategory = "notification" | "billing";

const ALWAYS_SEND_CATEGORIES: ReadonlySet<EmailCategory> = new Set(["billing"]);

export const isAlwaysSendEmail = (category: EmailCategory | undefined): boolean =>
  category !== undefined && ALWAYS_SEND_CATEGORIES.has(category);

const capFromEnv = (name: string, fallback: number) => {
  const value = Number(process.env[name] ?? fallback);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
};

function secondsUntilUtcMidnight() {
  const next = new Date();
  next.setUTCHours(24, 0, 0, 0);
  return Math.max(1, Math.ceil((next.getTime() - Date.now()) / 1000));
}

async function reserveEmailBudget(scope: { userKey?: string }): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const ttl = secondsUntilUtcMidnight();
  try {
    // Per-user first: a user already over their own cap must not consume a
    // global slot, or one busy user could stop everyone's emails (L-2).
    if (scope.userKey) {
      const userCount = await redisIncrement(`email:user:${scope.userKey}:${day}`, 1, ttl);
      if (userCount > capFromEnv("EMAIL_PER_USER_DAILY_CAP", 5)) return false;
    }
    const globalCount = await redisIncrement(`email:global:${day}`, 1, ttl);
    return globalCount <= capFromEnv("EMAIL_DAILY_CAP", 80);
  } catch {
    // Fail closed: no counter store means no way to bound spend.
    return false;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type EmailPayload = {
  to: string;
  subject: string;
  html: string;
  text?: string;
  /** Defaults to "notification" (budgeted). */
  category?: EmailCategory;
  /** Per-user cap key for budgeted notifications. */
  budgetUserKey?: string;
};

export async function sendEmail(payload: EmailPayload) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || "SideBy <onboarding@resend.dev>";
  if (!apiKey) {
    logger.info("Resend not configured; email skipped", { subject: payload.subject });
    return { skipped: true };
  }
  const category = payload.category ?? "notification";
  if (!isAlwaysSendEmail(category) && !(await reserveEmailBudget({ userKey: payload.budgetUserKey }))) {
    logger.warn("Email daily budget reached; email skipped", { category });
    return { skipped: true };
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    }),
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    logger.warn("Resend API error", { status: response.status, body: bodyText.slice(0, 200) });
    throw new Error(`Email delivery failed (${response.status}).`);
  }

  return response.json();
}

export async function sendComparisonCompleteEmail(params: {
  userId: string;
  comparisonId: string;
  query: string;
  slug: string;
}) {
  const db = createDbClient();
  const [user] = await db
    .select({ email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);

  if (!user?.email) return { skipped: true };

  const appUrl = (process.env.VITE_APP_URL || "https://sideby.ink").replace(/\/+$/, "");
  const url = `${appUrl}/app/comparisons/${encodeURIComponent(params.comparisonId)}`;
  return sendEmail({
    to: user.email,
    category: "notification",
    budgetUserKey: params.userId,
    subject: `SideBy comparison ready: ${params.query.slice(0, 120)}`,
    html: [
      `<p>Hi ${escapeHtml(user.name || "there")},</p>`,
      `<p>Your SideBy comparison is ready:</p>`,
      `<p><strong>${escapeHtml(params.query)}</strong></p>`,
      `<p><a href="${escapeHtml(url)}">Open the comparison</a></p>`,
    ].join(""),
    text: `Your SideBy comparison is ready: ${params.query}\n${url}`,
  });
}

export async function sendBillingAlert(params: {
  userId?: string | null;
  email?: string | null;
  subject: string;
  message: string;
}) {
  let email = params.email || null;
  if (!email && params.userId) {
    const db = createDbClient();
    const [user] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, params.userId))
      .limit(1);
    email = user?.email || null;
  }

  if (!email) return { skipped: true };

  return sendEmail({
    to: email,
    category: "billing",
    subject: params.subject,
    html: `<p>${escapeHtml(params.message)}</p>`,
    text: params.message,
  });
}
