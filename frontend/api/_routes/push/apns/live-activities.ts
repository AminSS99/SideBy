/**
 * POST /api/push/apns/live-activities
 * Stores the push token of a Live Activity the app started for a comparison
 * the caller owns or belongs to via workspace membership.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../../../_lib/auth.js";
import { canAccessComparisonAsMember, ensureUserRow } from "../../../_lib/db-auth.js";
import { sendJson } from "../../../_lib/sideby.js";
import { checkRateLimit } from "../../../_lib/rate-limit.js";
import { LiveActivityRegistrationSchema, upsertLiveActivity } from "../../../_lib/apns.js";
import { createDbClient } from "../../../../src/db/index.js";

export const config = { runtime: "nodejs", maxDuration: 15 };

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "POST") return sendJson(response, { error: "Method not allowed" }, 405);
  try {
    const auth = await requireAuth(request);
    const burst = await checkRateLimit("user", auth.userId, "apns-live-activities", 30);
    if (!burst.allowed) {
      response.setHeader("Retry-After", Math.ceil((burst.resetAt - Date.now()) / 1000).toString());
      return sendJson(response, { error: "Too many requests. Try again shortly." }, 429);
    }
    const parsed = LiveActivityRegistrationSchema.safeParse(request.body);
    if (!parsed.success) return sendJson(response, { error: "A valid Live Activity registration is required." }, 400);
    const db = createDbClient();
    // Only the comparison's owner or a current workspace member may attach a Live Activity.
    const isMember = await canAccessComparisonAsMember(db, auth.userId, parsed.data.comparisonId);
    if (!isMember) return sendJson(response, { error: "Comparison not found." }, 404);
    await ensureUserRow(db, auth.userId);
    await upsertLiveActivity(db, auth.userId, parsed.data);
    return sendJson(response, { success: true });
  } catch (error) {
    const status = error instanceof Error && "statusCode" in error ? (error as Error & { statusCode: number }).statusCode : 500;
    return sendJson(response, { error: status === 500 ? "Unable to register Live Activity." : (error as Error).message }, status);
  }
}
