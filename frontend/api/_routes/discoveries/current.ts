/**
 * GET /api/discoveries/current?lang=en|ru|az
 * The discovery to show in the app right now ("We found something for you"),
 * or `{ discovery: null }`. Honors the user's frequency ("off" included), the
 * Discoveries switch, the daily/weekly caps and the ignored-streak dormancy.
 * Only the caller's own data and publication-gated public comparisons are used.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../../_lib/auth.js";
import { getCurrentDiscovery } from "../../_lib/discovery-engine.js";
import { normalizeLocale } from "../../_lib/engagement-planner.js";
import { checkRateLimit } from "../../_lib/rate-limit.js";
import { methodNotAllowed, queryParam, sendRouteError } from "../../_lib/route-utils.js";
import { sendJson } from "../../_lib/sideby.js";
import { createDbClient } from "../../../src/db/index.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 10,
};

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") return methodNotAllowed(response, ["GET"]);

  try {
    const auth = await requireAuth(request);

    const burst = await checkRateLimit("user", auth.userId, "discovery-current", 20);
    if (!burst.allowed) {
      response.setHeader("Retry-After", Math.ceil((burst.resetAt - Date.now()) / 1000).toString());
      return sendJson(response, { error: "Too many requests." }, 429);
    }

    const lang = queryParam(request, "lang");
    const discovery = await getCurrentDiscovery(createDbClient(), auth.userId, {
      locale: lang ? normalizeLocale(lang) : null,
    });
    response.setHeader("Cache-Control", "private, no-store");
    return sendJson(response, { discovery });
  } catch (error) {
    return sendRouteError(response, error, "Unable to load discoveries.");
  }
}
