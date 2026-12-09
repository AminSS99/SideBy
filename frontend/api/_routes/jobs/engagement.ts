/**
 * POST|GET /api/jobs/engagement — one pass of the push engagement cycle
 * (welcome / suggestion / win-back nudges and "comparison is waiting"
 * reminders). Triggered every 15 minutes by the Cloudflare cron worker, with
 * a daily Vercel cron as a safety net. Protected by CRON_SECRET.
 */
import { timingSafeEqual } from "crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createDbClient } from "../../../src/db/index.js";
import { runEngagementCycle } from "../../_lib/engagement-engine.js";
import { logger } from "../../_lib/log.js";
import { isPushConfigured } from "../../_lib/push.js";
import { sendJson } from "../../_lib/sideby.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 30,
};

function isProductionRuntime() {
  return process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
}

function isAuthorized(request: VercelRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return !isProductionRuntime();

  const header = request.headers.authorization;
  const raw = Array.isArray(header) ? header[0] : header;
  const token = raw?.startsWith("Bearer ") ? raw.slice("Bearer ".length) : "";
  const tokenBuf = Buffer.from(token);
  const secretBuf = Buffer.from(secret);
  if (tokenBuf.length !== secretBuf.length) return false;
  return timingSafeEqual(tokenBuf, secretBuf);
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET" && request.method !== "POST") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }
  if (!isAuthorized(request)) {
    return sendJson(response, { error: "Not found." }, 404);
  }
  if (!isPushConfigured()) {
    return sendJson(response, { ok: true, skipped: "push-not-configured" });
  }

  try {
    const stats = await runEngagementCycle(createDbClient());
    logger.info("Engagement cycle complete", { ...stats });
    return sendJson(response, { ok: true, ...stats });
  } catch (error) {
    logger.error("Engagement cycle failed", error instanceof Error ? error : undefined);
    return sendJson(response, { ok: false, error: "Engagement cycle failed." }, 500);
  }
}
