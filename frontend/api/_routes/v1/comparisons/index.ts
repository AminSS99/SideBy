import { waitUntil } from "@vercel/functions";
import { z } from "zod";
import { assertApiKeyScope, requireApiKey } from "../../../_lib/api-key-auth.js";
import { createComparisonJob, listComparisonHistory, sendJobError, sendJson } from "../../../_lib/sideby.js";
import { assertNoLikelySecrets } from "../../../_lib/secret-scan.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

import { sendGlobalBudgetResponse, withApiKeyRateLimit } from "../../../_lib/route-guard.js";
import { checkGlobalDailyBudget, getGlobalComparisonsDailyCap, refundUsage } from "../../../_lib/rate-limit.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: "1mb",
    },
  },
};

const CreateBodySchema = z.object({
  query: z.string().trim().min(1).max(800),
  workspaceId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
});

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  try {
    const apiKey = await requireApiKey(request, response);
    if (!apiKey.userId) {
      return sendJson(response, { error: "API key is not linked to a user." }, 403);
    }
    const userId = apiKey.userId;

    if (request.method === "GET") {
      assertApiKeyScope(apiKey, "comparisons:read");
      return sendJson(response, {
        comparisons: await listComparisonHistory(userId, 50, apiKey.workspaceId || null),
      });
    }

    if (request.method === "POST") {
      assertApiKeyScope(apiKey, "comparisons:write");
      const body = CreateBodySchema.parse(request.body || {});
      assertNoLikelySecrets(body.query);

      // A workspace-scoped API key must never write outside its bound workspace.
      if (apiKey.workspaceId && body.workspaceId && body.workspaceId !== apiKey.workspaceId) {
        return sendJson(
          response,
          { error: "API key is restricted to a different workspace." },
          403,
        );
      }
      const effectiveWorkspaceId = apiKey.workspaceId || body.workspaceId || undefined;

      // Awaited so a rejection reaches the catch below (sendJobError) instead
      // of escaping to the catch-all as a 500 + Sentry event.
      return await withApiKeyRateLimit(request, response, "comparison", apiKey, async () => {
        const globalCap = getGlobalComparisonsDailyCap();
        const globalBudget = await checkGlobalDailyBudget("comparisons", globalCap);
        if (!globalBudget.allowed) {
          if (userId) {
            await refundUsage("user", userId, "comparison");
          }
          return sendGlobalBudgetResponse(response, globalBudget);
        }

        const job = await createComparisonJob({
          query: body.query,
          userId,
          orgId: apiKey.orgId || undefined,
          workspaceId: effectiveWorkspaceId,
          projectId: body.projectId,
        }, waitUntil);

        return sendJson(response, job, 202);
      });
    }

    return sendJson(response, { error: "Method not allowed" }, 405);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendJson(
        response,
        { error: error.issues[0]?.message || "Invalid request body." },
        400,
      );
    }
    return sendJobError(response, error, "Unable to process API request.");
  }
}
