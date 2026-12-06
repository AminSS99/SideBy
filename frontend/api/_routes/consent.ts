import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth.js";
import { ensureUserRow } from "../_lib/db-auth.js";
import { getClientIp } from "../_lib/route-guard.js";
import { createDbClient } from "../../src/db/index.js";
import { consentRecords } from "../../src/db/schema.js";
import { sendJson } from "../_lib/sideby.js";
import { Sentry } from "../_lib/sentry.js";
import { toSanitizedDbError } from "../_lib/sentry-scrub.js";

const ConsentBodySchema = z.object({
  analytics: z.boolean(),
  policyVersion: z.literal("2026-07-14"),
  source: z.enum(["banner", "settings"]),
  globalPrivacyControl: z.boolean(),
});

function getHeader(request: VercelRequest, name: string): string | null {
  const value = request.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] || null : value || null;
}

function getConsentClientIp(request: VercelRequest): string | null {
  return getClientIp(request)?.slice(0, 64) || null;
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();

    if (request.method === "GET") {
      const [latest] = await db
        .select()
        .from(consentRecords)
        .where(eq(consentRecords.clerkUserId, auth.userId))
        .orderBy(desc(consentRecords.createdAt))
        .limit(1);
      return sendJson(response, { consent: latest || null });
    }

    if (request.method === "POST") {
      const body = ConsentBodySchema.parse(request.body || {});
      // New sign-ups can reach the cookie banner before the Clerk webhook
      // creates their users row; the FK would otherwise fail with a 500.
      await ensureUserRow(db, auth.userId);
      const [record] = await db
        .insert(consentRecords)
        .values({
          clerkUserId: auth.userId,
          analytics: body.analytics,
          policyVersion: body.policyVersion,
          source: body.source,
          globalPrivacyControl: body.globalPrivacyControl,
          ipAddress: getConsentClientIp(request),
          userAgent: getHeader(request, "user-agent")?.slice(0, 1024) || null,
        })
        .returning();
      return sendJson(response, { consent: record }, 201);
    }

    return sendJson(response, { error: "Method not allowed" }, 405);
  } catch (error) {
    const status = error instanceof z.ZodError
      ? 400
      : error instanceof Error && "statusCode" in error
        ? (error as Error & { statusCode: number }).statusCode
        : 500;
    if (status >= 500) {
      // The client only ever sees the sanitized generic message, so the real
      // cause (e.g. a database error) must reach server-side Sentry; without
      // this, 167 consent 500s (SIDEBY-6) left no server trace at all.
      // Never capture the raw error: a DrizzleQueryError message embeds the
      // bound params (Clerk user id, client IP, user agent). Only a fixed
      // label, the SQLSTATE and the constraint name are sent (M-1).
      const sanitized = toSanitizedDbError("consent_db_error", error);
      Sentry.captureException(sanitized.error, {
        tags: { route: "consent", method: request.method || "unknown", ...sanitized.tags },
      });
      await Sentry.flush(2000).catch(() => false);
    }
    return sendJson(response, {
      error: error instanceof z.ZodError
        ? error.issues[0]?.message || "Invalid consent record."
        : error instanceof Error ? error.message : "Unable to save consent.",
    }, status);
  }
}
