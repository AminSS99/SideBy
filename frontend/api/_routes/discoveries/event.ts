/**
 * POST /api/discoveries/event  { id, event }
 * Feedback for a discovery card/toast: shown, opened, dismissed or
 * not_interested. First write wins per event; ids are scoped to the caller.
 * "Not interested" lowers (and after repeats mutes) that kind of discovery.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { requireAuth } from "../../_lib/auth.js";
import { DISCOVERY_EVENTS, recordDiscoveryEvent } from "../../_lib/discovery-engine.js";
import { checkRateLimit } from "../../_lib/rate-limit.js";
import { methodNotAllowed, sendRouteError } from "../../_lib/route-utils.js";
import { sendJson } from "../../_lib/sideby.js";
import { createDbClient } from "../../../src/db/index.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 10,
};

const EventBodySchema = z
  .object({
    id: z.string().uuid(),
    event: z.enum(DISCOVERY_EVENTS as readonly [string, ...string[]]),
  })
  .strict();

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "POST") return methodNotAllowed(response, ["POST"]);

  try {
    const auth = await requireAuth(request);

    const burst = await checkRateLimit("user", auth.userId, "discovery-event", 30);
    if (!burst.allowed) {
      response.setHeader("Retry-After", Math.ceil((burst.resetAt - Date.now()) / 1000).toString());
      return sendJson(response, { error: "Too many requests." }, 429);
    }

    const body = EventBodySchema.parse(request.body ?? {});
    const recorded = await recordDiscoveryEvent(
      createDbClient(),
      auth.userId,
      body.id,
      body.event as (typeof DISCOVERY_EVENTS)[number],
    );
    if (!recorded) return sendJson(response, { error: "Discovery not found." }, 404);
    return sendJson(response, { ok: true });
  } catch (error) {
    return sendRouteError(response, error, "Unable to record discovery feedback.");
  }
}
