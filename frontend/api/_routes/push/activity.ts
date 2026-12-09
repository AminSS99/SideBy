/**
 * POST /api/push/activity
 * Heartbeat from the signed-in app. Records last-active time, timezone and
 * language, and attributes a notification open (`openedNotificationId`) so the
 * engagement planner can learn when this person responds.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { requireAuth } from "../../_lib/auth.js";
import { ensureUserRow } from "../../_lib/db-auth.js";
import { recordActivity } from "../../_lib/engagement-engine.js";
import { checkRateLimit } from "../../_lib/rate-limit.js";
import { methodNotAllowed, sendRouteError } from "../../_lib/route-utils.js";
import { sendJson } from "../../_lib/sideby.js";
import { createDbClient } from "../../../src/db/index.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 10,
};

const ActivityBodySchema = z.object({
  timezone: z.string().max(64).optional(),
  locale: z.string().max(16).optional(),
  openedNotificationId: z.string().max(64).optional(),
});

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "POST") return methodNotAllowed(response, ["POST"]);

  try {
    const auth = await requireAuth(request);

    const burst = await checkRateLimit("user", auth.userId, "push-activity", 20);
    if (!burst.allowed) {
      response.setHeader("Retry-After", Math.ceil((burst.resetAt - Date.now()) / 1000).toString());
      return sendJson(response, { error: "Too many requests." }, 429);
    }

    const body = ActivityBodySchema.parse(request.body ?? {});
    const db = createDbClient();
    await ensureUserRow(db, auth.userId);
    const { opened } = await recordActivity(db, auth.userId, body);
    return sendJson(response, { ok: true, opened });
  } catch (error) {
    return sendRouteError(response, error, "Unable to record activity.");
  }
}
