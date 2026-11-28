import { eq } from "drizzle-orm";
import { createDbClient } from "../../src/db/index.js";
import { users } from "../../src/db/schema.js";
import { logger } from "./log.js";
import { redisIncrement } from "./redis.js";

/**
 * Email spend guards. Every send counts against a global daily cap; product
 * notifications also count against a per-user cap so one heavy user cannot
 * burn the day's allowance. Billing alerts skip the per-user cap.
 */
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
    const globalCount = await redisIncrement(`email:global:${day}`, 1, ttl);
    if (globalCount > capFromEnv("EMAIL_DAILY_CAP", 80)) return false;
    if (scope.userKey) {
      const userCount = await redisIncrement(`email:user:${scope.userKey}:${day}`, 1, ttl);
      if (userCount > capFromEnv("EMAIL_PER_USER_DAILY_CAP", 5)) return false;
    }
    return true;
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
  /** Per-user cap key; omit for transactional alerts (billing). */
  budgetUserKey?: string;
};

export async function sendEmail(payload: EmailPayload) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || "SideBy <onboarding@resend.dev>";
  if (!apiKey) {
    logger.info("Resend not configured; email skipped", { subject: payload.subject });
    return { skipped: true };
  }
  if (!(await reserveEmailBudget({ userKey: payload.budgetUserKey }))) {
    logger.warn("Email daily budget reached; email skipped", { subject: payload.subject.slice(0, 80) });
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
    subject: params.subject,
    html: `<p>${escapeHtml(params.message)}</p>`,
    text: params.message,
  });
}
