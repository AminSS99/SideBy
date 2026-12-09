import { z } from "zod";
import { assertApiKeyScope, requireApiKey } from "../../../../_lib/api-key-auth.js";
import { answerFollowUp } from "../../../../_lib/followup-engine.js";
import { assertNoLikelySecrets } from "../../../../_lib/secret-scan.js";
import { sendJson } from "../../../../_lib/sideby.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

import { withApiKeyRateLimit } from "../../../../_lib/route-guard.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: "512kb",
    },
  },
};

const BodySchema = z.object({
  question: z.string().trim().min(1).max(1200),
});

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  if (request.method !== "POST") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }

  try {
    const apiKey = await requireApiKey(request, response);
    assertApiKeyScope(apiKey, "comparisons:followups");
    if (!apiKey.userId) return sendJson(response, { error: "API key is not linked to a user." }, 403);
    const userId = apiKey.userId;
    const id = Array.isArray(request.query.id) ? request.query.id[0] : request.query.id;
    if (!id) return sendJson(response, { error: "Comparison id is required." }, 400);

    const body = BodySchema.parse(request.body || {});
    assertNoLikelySecrets(body.question);

    // Awaited so wrapper and handler rejections reach the catch below instead
    // of escaping to the catch-all as a 500 + Sentry event.
    return await withApiKeyRateLimit(request, response, "followUp", apiKey, async () => {
      return sendJson(
        response,
        await answerFollowUp(id, userId, body.question, apiKey.workspaceId || null),
      );
    });
  } catch (error) {
    const status =
      error instanceof z.ZodError
        ? 400
        : error instanceof Error && "statusCode" in error
          ? (error as Error & { statusCode: number }).statusCode
          : 500;
    const retryAfter =
      error instanceof Error && "retryAfter" in error
        ? (error as Error & { retryAfter: unknown }).retryAfter
        : undefined;
    if (typeof retryAfter === "number" && Number.isFinite(retryAfter) && retryAfter > 0) {
      response.setHeader("Retry-After", String(Math.ceil(retryAfter)));
    }
    return sendJson(
      response,
      {
        error: error instanceof z.ZodError
          ? error.issues[0]?.message || "Invalid request body."
          : error instanceof Error ? error.message : "Unable to answer follow-up.",
      },
      status,
    );
  }
}
