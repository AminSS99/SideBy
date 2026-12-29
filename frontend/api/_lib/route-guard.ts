/**
 * API route wrapper with rate limiting.
 * Applies usage caps and burst protection to expensive routes.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { authenticateRequest } from "./auth.js";
import { checkRouteLimit, formatLimitError } from "./rate-limit.js";
import type { RateLimitAction } from "./rate-limit.js";
import type { BillingPlan } from "./subscription.js";
import { buildPlanLimitPayload, type PlanFeatureGate } from "../../src/lib/snapsolve-plans.js";
import { sendJson } from "./sideby.js";
import { assertRedisAvailable } from "./redis.js";
import { checkEntityImageUserLimit } from "./entity-images/user-limit.js";
import { captureServerEvent } from "./analytics.js";

function readFirstHeaderValue(
  header: string | string[] | undefined,
): string | null {
  if (typeof header === "string") {
    return header.split(",")[0]?.trim() || null;
  }
  if (Array.isArray(header)) {
    return header[0]?.split(",")[0]?.trim() || null;
  }
  return null;
}

export function getClientIp(request: VercelRequest): string | null {
  // Prefer platform-set edge headers before caller-controllable x-forwarded-for.
  return (
    readFirstHeaderValue(request.headers["x-vercel-forwarded-for"]) ||
    readFirstHeaderValue(request.headers["x-real-ip"]) ||
    readFirstHeaderValue(request.headers["cf-connecting-ip"]) ||
    readFirstHeaderValue(request.headers["x-forwarded-for"]) ||
    request.socket?.remoteAddress ||
    null
  );
}

const STORE_RETRY_MS = 30_000;

const isStoreUnavailable = (error: unknown): boolean =>
  error instanceof Error && (error as Error & { statusCode?: unknown }).statusCode === 503;

/**
 * Counter-store health check plus limit reservation. A store outage is an
 * expected degraded state: it answers 503 AT_CAPACITY here instead of throwing
 * past routes that do not await or catch the wrapper (which surfaced as a 500
 * plus a Sentry event). Any other failure still propagates.
 */
export async function admitOrCapacity<T>(
  response: VercelResponse,
  reserve: () => Promise<T>,
): Promise<{ ok: true; result: T } | { ok: false; sent: unknown }> {
  try {
    await assertRedisAvailable();
    return { ok: true, result: await reserve() };
  } catch (error) {
    if (!isStoreUnavailable(error)) throw error;
    return { ok: false, sent: sendAtCapacityResponse(response, Date.now() + STORE_RETRY_MS) };
  }
}

const RATE_ACTION_TO_PLAN_FEATURE: Partial<Record<RateLimitAction, PlanFeatureGate>> = {
  comparison: "comparison",
  followUp: "followUp",
  export: "export",
};

function sendLimitDenied(
  response: VercelResponse,
  action: RateLimitAction | "entityImages",
  limitResult: { limit: number; resetAt: number; window: string; used?: number; planLimited?: boolean },
) {
  response.setHeader("Retry-After", String(Math.max(1, Math.ceil((limitResult.resetAt - Date.now()) / 1000))));
  response.setHeader("X-RateLimit-Limit", String(limitResult.limit));
  response.setHeader("X-RateLimit-Remaining", "0");
  response.setHeader("X-RateLimit-Reset", String(Math.floor(limitResult.resetAt / 1000)));

  const planFeature = action !== "entityImages" ? RATE_ACTION_TO_PLAN_FEATURE[action] : undefined;
  if (limitResult.planLimited && planFeature) {
    const payload = buildPlanLimitPayload({
      feature: planFeature,
      limit: limitResult.limit,
      used: limitResult.used ?? limitResult.limit,
      requiredPlan: "pulse",
    });
    response.setHeader("X-Plan-Limit-Feature", planFeature);
    return sendJson(response, payload, 402);
  }

  return sendJson(
    response,
    { error: formatLimitError({ ...limitResult, allowed: false, remaining: 0 }), code: "RATE_LIMITED" },
    429,
  );
}

export async function withRateLimit(
  request: VercelRequest,
  response: VercelResponse,
  action: RateLimitAction | "entityImages",
  handler: () => Promise<unknown>,
  options?: { cost?: number; resolvedPlan?: BillingPlan },
): Promise<unknown> {
  const auth = await authenticateRequest(request);
  const ip = getClientIp(request);
  const cost = Math.max(1, Math.trunc(options?.cost ?? 1));

  const admission = await admitOrCapacity(response, () => action === "entityImages"
    ? checkEntityImageUserLimit(auth.userId)
    : checkRouteLimit(auth.userId, ip, action, auth.orgId, cost, options?.resolvedPlan));
  if ("sent" in admission) return admission.sent;
  const limitResult = admission.result;

  if (!limitResult.allowed) {
    // Safety signal: who hits which limit, and how often (abuse and pricing insight).
    captureServerEvent(auth.userId ?? `ip:${ip ?? "unknown"}`, "rate_limited", {
      action,
      window: limitResult.window,
      limit: limitResult.limit,
      authenticated: Boolean(auth.userId),
      plan_limited: Boolean("planLimited" in limitResult && limitResult.planLimited),
    });
    return sendLimitDenied(response, action, limitResult);
  }

  // Set rate limit headers
  response.setHeader("X-RateLimit-Limit", String(limitResult.limit));
  response.setHeader("X-RateLimit-Remaining", String(limitResult.remaining));
  response.setHeader("X-RateLimit-Reset", String(Math.floor(limitResult.resetAt / 1000)));

  // Admission already reserves usage. Failed attempts retain their reservation
  // because provider work may have started before the handler fails.
  return handler();
}

export async function withApiKeyRateLimit(
  request: VercelRequest,
  response: VercelResponse,
  action: RateLimitAction,
  apiKey: { userId: string | null; orgId?: string | null },
  handler: () => Promise<unknown>,
): Promise<unknown> {
  const ip = getClientIp(request);
  const admission = await admitOrCapacity(response, () => checkRouteLimit(apiKey.userId, ip, action, apiKey.orgId));
  if ("sent" in admission) return admission.sent;
  const limitResult = admission.result;

  if (!limitResult.allowed) {
    return sendLimitDenied(response, action, limitResult);
  }

  // Set rate limit headers
  response.setHeader("X-RateLimit-Limit", String(limitResult.limit));
  response.setHeader("X-RateLimit-Remaining", String(limitResult.remaining));
  response.setHeader("X-RateLimit-Reset", String(Math.floor(limitResult.resetAt / 1000)));

  return handler();
}

export const AT_CAPACITY_MESSAGE = "SideBy is at capacity right now. Please try again later.";
export const AT_CAPACITY_CODE = "AT_CAPACITY";
export const DAILY_LIMIT_REACHED_MESSAGE = "SideBy has reached today's usage limit. Please try again tomorrow.";
export const DAILY_LIMIT_REACHED_CODE = "DAILY_LIMIT_REACHED";

/**
 * Responds to a blocked global daily budget. A spent daily cap is an expected
 * product state (429, retry after the UTC day resets) that clients show as
 * "try again tomorrow" and never report as an error; an unavailable counter
 * store is a real outage and stays a 503.
 */
export function sendGlobalBudgetResponse(
  response: VercelResponse,
  budget: { resetAt: number; reason?: "daily_cap" | "store_unavailable" },
): unknown {
  if (budget.reason !== "daily_cap") {
    return sendAtCapacityResponse(response, budget.resetAt);
  }
  const retryAfter = Math.max(1, Math.ceil((budget.resetAt - Date.now()) / 1000));
  response.setHeader("Retry-After", String(retryAfter));
  return sendJson(
    response,
    {
      error: DAILY_LIMIT_REACHED_MESSAGE,
      code: DAILY_LIMIT_REACHED_CODE,
    },
    429,
  );
}

export function sendAtCapacityResponse(
  response: VercelResponse,
  resetAt: number,
): unknown {
  const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  response.setHeader("Retry-After", String(retryAfter));
  return sendJson(
    response,
    {
      error: AT_CAPACITY_MESSAGE,
      code: AT_CAPACITY_CODE,
    },
    503,
  );
}
