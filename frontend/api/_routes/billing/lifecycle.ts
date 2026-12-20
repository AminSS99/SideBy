import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createDbClient } from "../../../src/db/index.js";
import { users } from "../../../src/db/schema.js";
import { requireAuth } from "../../_lib/auth.js";
import { lookupClerkEmailVerification } from "../../_lib/clerk-email.js";
import { checkRateLimit } from "../../_lib/rate-limit.js";
import { admitOrCapacity } from "../../_lib/route-guard.js";
import { sendJson } from "../../_lib/sideby.js";
import {
  cancelSnapSolveSubscription,
  createSnapSolveLifecyclePortal,
  getSnapSolveLifecycleState,
  isSnapSolveCoreV2Enabled,
  resolveSnapSolveWorkspaceSession,
  SnapSolveCoreHttpError,
  submitSnapSolveExitFeedback,
  type SnapSolveCoreV2WorkspaceResolution,
} from "../../_lib/snapsolve-core.js";
import { isBillingConfigured } from "../../_lib/subscription.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 20,
};

const CANCEL_REASON_CODES = new Set([
  "too_expensive",
  "not_using_enough",
  "missing_features",
  "short_project",
  "switching_tool",
  "technical_issue",
  "trial_ending",
  "temporary_break",
  "other",
]);

function sanitizeLifecycleComment(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, error: "Feedback note must be text." };
  let cleaned = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code === 127 || (code < 32 && code !== 10 && code !== 9)) continue;
    cleaned += char;
  }
  const trimmed = cleaned.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > 1000) {
    return { ok: false, error: "Feedback note must be 1000 characters or fewer." };
  }
  return { ok: true, value: trimmed };
}

function getAction(request: VercelRequest): string | null {
  const fromQuery = Array.isArray(request.query?.action)
    ? request.query.action[0]
    : request.query?.action;
  if (typeof fromQuery === "string" && fromQuery.trim()) {
    return fromQuery.trim().toLowerCase();
  }
  const rawUrl = request.url ?? "";
  const match = /\/api\/billing\/lifecycle\/([a-z-]+)/i.exec(rawUrl);
  return match ? match[1].toLowerCase() : null;
}

async function resolveServerWorkspaceId(userId: string): Promise<string | null> {
  let dbEmail: string | null = null;
  try {
    const db = createDbClient();
    const [row] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    dbEmail = row?.email ?? null;
  } catch {
    // Fall back to Clerk email lookup below.
  }

  const verified = await lookupClerkEmailVerification(userId, dbEmail);
  const session = await resolveSnapSolveWorkspaceSession({
    clerkUserId: userId,
    email: dbEmail ?? verified.email,
    emailVerified: verified.emailVerified,
    autoLinkPersonal: true,
  });

  if (!session) return null;
  if ("workspaces" in session && Array.isArray(session.workspaces)) {
    const v2 = session as SnapSolveCoreV2WorkspaceResolution;
    const picked =
      v2.workspaces.find((ws) => ws.workspace_id === v2.default_workspace_id)
      ?? v2.workspaces.find((ws) => ws.role === "owner");
    return picked?.workspace_id ?? null;
  }
  return "workspace" in session ? session.workspace?.id ?? null : null;
}

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  const action = getAction(request);
  if (!action || !["state", "exit-feedback", "cancel", "portal"].includes(action)) {
    return sendJson(response, { error: "Not found" }, 404);
  }

  if (action === "state" && request.method !== "GET") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }
  if (action !== "state" && request.method !== "POST") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }

  try {
    const auth = await requireAuth(request);

    if (!isBillingConfigured().billingConfigured) {
      return sendJson(response, { error: "SnapSolve billing is not configured." }, 503);
    }

    if (!isSnapSolveCoreV2Enabled()) {
      return sendJson(response, { error: "Subscription lifecycle requires an enabled, compatible Core bridge rollout." }, 503);
    }

    if (action !== "state") {
      const admission = await admitOrCapacity(response, async () => {
        try {
          return await checkRateLimit("user", auth.userId, "billing", 10);
        } catch (storeErr) {
          throw Object.assign(new Error("Counter store unavailable."), {
            statusCode: 503,
            cause: storeErr,
          });
        }
      });
      if ("sent" in admission) return admission.sent;
      const burst = admission.result;
      if (!burst.allowed) {
        response.setHeader("Retry-After", String(Math.max(1, Math.ceil((burst.resetAt - Date.now()) / 1000))));
        return sendJson(response, { error: "Too many billing requests. Please wait a moment." }, 429);
      }
    }

    if (action === "exit-feedback") {
      const body = request.body && typeof request.body === "object"
        ? (request.body as Record<string, unknown>)
        : {};
      const reasonCode = typeof body.reasonCode === "string"
        ? body.reasonCode.trim()
        : typeof body.reason_code === "string"
          ? body.reason_code.trim()
          : "";
      if (!CANCEL_REASON_CODES.has(reasonCode)) {
        return sendJson(response, { error: "Valid cancellation reason is required." }, 400);
      }
      const commentResult = sanitizeLifecycleComment(body.comment);
      if (commentResult.ok === false) {
        return sendJson(response, { error: commentResult.error }, 400);
      }

      const workspaceId = await resolveServerWorkspaceId(auth.userId);
      if (!workspaceId) {
        return sendJson(response, { error: "SnapSolve workspace is not linked yet." }, 409);
      }

      const result = await submitSnapSolveExitFeedback({
        clerkUserId: auth.userId,
        workspaceId,
        reasonCode,
        comment: commentResult.value,
      });
      if (!result) {
        return sendJson(response, { error: "SnapSolve Core is unavailable." }, 503);
      }
      return sendJson(response, result);
    }

    const workspaceId = await resolveServerWorkspaceId(auth.userId);
    if (!workspaceId) {
      return sendJson(response, { error: "SnapSolve workspace is not linked yet." }, 409);
    }

    if (action === "state") {
      const summary = await getSnapSolveLifecycleState({
        clerkUserId: auth.userId,
        workspaceId,
      });
      if (!summary) {
        return sendJson(response, { error: "SnapSolve Core is unavailable." }, 503);
      }
      return sendJson(response, summary);
    }

    if (action === "portal") {
      const portal = await createSnapSolveLifecyclePortal({
        clerkUserId: auth.userId,
        workspaceId,
      });
      if (!portal) {
        return sendJson(response, { error: "SnapSolve Core is unavailable." }, 503);
      }
      return sendJson(response, portal);
    }

    const cancelResult = await cancelSnapSolveSubscription({
      clerkUserId: auth.userId,
      workspaceId,
    });
    if (!cancelResult) {
      return sendJson(response, { error: "SnapSolve Core is unavailable." }, 503);
    }
    return sendJson(response, cancelResult);
  } catch (error) {
    const requestId = randomUUID();
    if (error instanceof SnapSolveCoreHttpError) {
      if (error.status >= 400 && error.status < 500) {
        return sendJson(response, { error: error.message, requestId }, error.status);
      }
      return sendJson(response, { error: "SnapSolve Core is unavailable.", requestId }, 503);
    }
    const status =
      error instanceof Error && "statusCode" in error
        ? (error as Error & { statusCode: number }).statusCode
        : 500;
    return sendJson(
      response,
      status < 500 && error instanceof Error
        ? { error: error.message, requestId }
        : { error: "Unable to process subscription lifecycle request.", requestId },
      status,
    );
  }
}
