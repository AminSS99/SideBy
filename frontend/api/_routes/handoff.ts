/**
 * Desktop <-> Native iOS Handoff API:
 *   POST /api/handoff        — mint an HMAC-signed QR/Universal-Link ticket
 *   GET  /api/handoff/:id    — poll claim status for the creator
 *   POST /api/handoff/claim  — verify + claim ticket under the same account
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { requireAuth } from "../_lib/auth.js";
import { canAccessComparisonAsMember, canAccessWorkspace } from "../_lib/db-auth.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import {
  ClaimHandoffSchema,
  CreateHandoffSchema,
  claimHandoffTicket,
  createHandoffTicket,
  getHandoffTicket,
} from "../_lib/handoff-token.js";
import { sendJson } from "../_lib/sideby.js";
import { createDbClient } from "../../src/db/index.js";

export const config = { runtime: "nodejs", maxDuration: 15 };

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const idParam = Array.isArray(request.query?.id) ? request.query.id[0] : request.query?.id;
    const subParam = Array.isArray(request.query?.sub) ? request.query.sub[0] : request.query?.sub;

    if (request.method === "GET" && idParam) {
      const parsedId = z.string().uuid().safeParse(idParam);
      if (!parsedId.success) {
        return sendJson(response, { error: "Invalid handoff ticket id." }, 400);
      }
      const ticket = await getHandoffTicket(parsedId.data, auth.userId);
      if (!ticket) {
        return sendJson(response, { error: "Handoff ticket not found or expired." }, 404);
      }
      response.setHeader("Cache-Control", "no-store");
      return sendJson(response, {
        id: ticket.id,
        status: ticket.status,
        claimedAt: ticket.claimedAt ?? null,
        claimedDevice: ticket.claimedDevice ?? null,
        expiresAt: ticket.expiresAt,
      });
    }

    if (request.method === "POST" && subParam === "claim") {
      const burst = await checkRateLimit("user", auth.userId, "handoff-claim", 30);
      if (!burst.allowed) {
        response.setHeader("Retry-After", Math.ceil((burst.resetAt - Date.now()) / 1000).toString());
        return sendJson(response, { error: "Too many handoff requests." }, 429);
      }
      const parsed = ClaimHandoffSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return sendJson(response, { error: "A valid handoff token is required." }, 400);
      }
      const result = await claimHandoffTicket({
        token: parsed.data.token,
        userId: auth.userId,
        deviceName: parsed.data.deviceName,
        platform: parsed.data.platform,
      });
      return sendJson(response, result);
    }

    if (request.method === "POST" && !idParam && !subParam) {
      const burst = await checkRateLimit("user", auth.userId, "handoff-create", 30);
      if (!burst.allowed) {
        response.setHeader("Retry-After", Math.ceil((burst.resetAt - Date.now()) / 1000).toString());
        return sendJson(response, { error: "Too many handoff requests." }, 429);
      }
      const parsed = CreateHandoffSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return sendJson(response, { error: parsed.error.issues[0]?.message || "Invalid handoff request." }, 400);
      }

      const db = createDbClient();
      if (parsed.data.comparisonId) {
        const canAccess = await canAccessComparisonAsMember(db, auth.userId, parsed.data.comparisonId);
        if (!canAccess) {
          return sendJson(response, { error: "Comparison not found." }, 404);
        }
      }
      if (parsed.data.workspaceId) {
        const canWs = await canAccessWorkspace(db, auth.userId, parsed.data.workspaceId);
        if (!canWs) {
          return sendJson(response, { error: "Workspace not found." }, 404);
        }
      }

      const created = await createHandoffTicket(auth.userId, parsed.data);
      return sendJson(response, {
        id: created.ticket.id,
        token: created.token,
        status: created.ticket.status,
        expiresAt: created.ticket.expiresAt,
        webUrl: created.webUrl,
        nativeUrl: created.nativeUrl,
      }, 201);
    }

    return sendJson(response, { error: "Method not allowed" }, 405);
  } catch (error) {
    const status =
      error instanceof Error && "statusCode" in error
        ? (error as Error & { statusCode: number }).statusCode
        : 500;
    return sendJson(
      response,
      { error: status < 500 && error instanceof Error ? error.message : "Unable to process handoff." },
      status,
    );
  }
}
