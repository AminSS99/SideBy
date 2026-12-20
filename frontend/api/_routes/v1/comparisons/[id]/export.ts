import { assertApiKeyScope, requireApiKey } from "../../../../_lib/api-key-auth.js";
import { exportComparison } from "../../../../_lib/export-engine.js";
import { sendJson } from "../../../../_lib/sideby.js";
import { resolveSubscriptionState } from "../../../../_lib/subscription.js";
import { sendPlanLimitReached } from "../../../../_lib/plan-gating.js";
import { canUseFeature } from "../../../../../src/lib/snapsolve-plans.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

import { withApiKeyRateLimit } from "../../../../_lib/route-guard.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 30,
};

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  if (request.method !== "GET") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }

  try {
    const apiKey = await requireApiKey(request, response);
    assertApiKeyScope(apiKey, "comparisons:export");
    if (!apiKey.userId) return sendJson(response, { error: "API key is not linked to a user." }, 403);
    const userId = apiKey.userId;
    const id = Array.isArray(request.query.id) ? request.query.id[0] : request.query.id;
    const formatValue = Array.isArray(request.query.format) ? request.query.format[0] : request.query.format;
    const format =
      formatValue === "json"
        ? "json"
        : formatValue === "markdown-table"
          ? "markdown-table"
          : "markdown";
    if (!id) return sendJson(response, { error: "Comparison id is required." }, 400);

    const subscription = await resolveSubscriptionState({
      userId,
      orgId: apiKey.orgId,
      feature: "export",
    });
    if (!canUseFeature(subscription.plan, "export")) {
      return sendPlanLimitReached(response, {
        feature: "export",
        limit: 0,
        used: 0,
        requiredPlan: "pulse",
      });
    }

    // Awaited so wrapper and handler rejections reach the catch below instead
    // of escaping to the catch-all as a 500 + Sentry event.
    return await withApiKeyRateLimit(request, response, "export", apiKey, async () => {
      const result = await exportComparison(id, userId, format, apiKey.workspaceId || null);
      return sendJson(response, result);
    });
  } catch (error) {
    const status =
      error instanceof Error && "statusCode" in error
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
      { error: error instanceof Error ? error.message : "Unable to export comparison." },
      status,
    );
  }
}
