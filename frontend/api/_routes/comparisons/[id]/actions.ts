/**
 * POST /api/comparisons/:id/actions
 * Export or follow-up on a comparison.
 */
import { sendJson } from "../../../_lib/sideby.js";
import { requireAuth } from "../../../_lib/auth.js";
import { withRateLimit } from "../../../_lib/route-guard.js";
import { exportComparison } from "../../../_lib/export-engine.js";
import { answerFollowUp } from "../../../_lib/followup-engine.js";
import { captureServerEvent } from "../../../_lib/analytics.js";
import { assertNoLikelySecrets } from "../../../_lib/secret-scan.js";
import { resolveSubscriptionState } from "../../../_lib/subscription.js";
import { sendPlanLimitReached } from "../../../_lib/plan-gating.js";
import { canUseFeature } from "../../../../src/lib/snapsolve-plans.js";
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = {
  runtime: "nodejs",
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: "512kb",
    },
  },
};

const ActionBodySchema = z.object({
  action: z.enum(["export", "follow-up"]).default("export"),
  format: z.enum(["markdown", "markdown-table", "json"]).default("markdown"),
  question: z.string().trim().min(1).max(1200).optional(),
  modelId: z.string().trim().max(120).optional(),
});

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  if (request.method !== "POST") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }

  try {
    const auth = await requireAuth(request);
    const id = Array.isArray(request.query.id)
      ? request.query.id[0]
      : request.query.id;
    if (!id) {
      return sendJson(response, { error: "Comparison id is required." }, 400);
    }

    const body = ActionBodySchema.parse(request.body || {});
    const action = body.action;

    if (action === "follow-up") {
      const question = body.question?.trim();
      if (!question) {
        return sendJson(response, { error: "Question is required." }, 400);
      }
      assertNoLikelySecrets(question);

      return await withRateLimit(request, response, "followUp", async () => {
        const result = await answerFollowUp(id, auth.userId, question, null, body.modelId);
        captureServerEvent(auth.userId, "follow_up_asked", {
          comparison_id: id,
          question_length: question.length,
          model_id: body.modelId || "auto",
        });
        return sendJson(response, result);
      });
    }

    // Export — locked on Flow (free)
    const subscription = await resolveSubscriptionState({
      userId: auth.userId,
      orgId: auth.orgId,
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

    return await withRateLimit(request, response, "export", async () => {
      const format = body.format || "markdown";
      const result = await exportComparison(id, auth.userId, format);
      captureServerEvent(auth.userId, "comparison_exported", {
        comparison_id: id,
        format,
      });

      if ((format === "markdown" || format === "markdown-table") && "markdown" in result) {
        const safeFilenameId = id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "export";
        response.setHeader("Content-Type", "text/markdown");
        response.setHeader(
          "Content-Disposition",
          `attachment; filename="sideby-comparison-${safeFilenameId}.md"`,
        );
        return response.status(200).send(result.markdown);
      }

      return sendJson(response, result);
    }, { resolvedPlan: subscription.plan });
  } catch (error) {
    const status =
      error instanceof z.ZodError
        ? 400
        : error instanceof Error && "statusCode" in error
        ? (error as Error & { statusCode: number }).statusCode
        : 500;
    return sendJson(
      response,
      {
        error: error instanceof z.ZodError
          ? error.issues[0]?.message || "Invalid request body."
          : error instanceof Error ? error.message : "Unable to process action.",
      },
      status,
    );
  }
}
