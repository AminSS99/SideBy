import { and, desc, eq, or } from "drizzle-orm";
import { z } from "zod";
import { requireAuth } from "../_lib/auth.js";
import { canAccessComparison } from "../_lib/db-auth.js";
import { sendJson } from "../_lib/sideby.js";
import { queueSnapSolveEvent } from "../_lib/snapsolve-core.js";
import { resolveSubscriptionState } from "../_lib/subscription.js";
import { sendPlanLimitReached } from "../_lib/plan-gating.js";
import { canUseFeature } from "../../src/lib/snapsolve-plans.js";
import { createDbClient } from "../../src/db/index.js";
import { decisionMatrices } from "../../src/db/schema.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = {
  runtime: "nodejs",
  maxDuration: 15,
  api: {
    bodyParser: {
      sizeLimit: "512kb",
    },
  },
};

const BoundedNumberMapSchema = z
  .record(z.string().max(120), z.number().finite())
  .refine((record) => Object.keys(record).length <= 50, "Too many score entries.");

const BoundedWinnerMapSchema = z
  .record(z.string().max(120), z.enum(["a", "b", "tie"]))
  .refine((record) => Object.keys(record).length <= 50, "Too many category winner entries.");

const UuidParamSchema = z.string().uuid();

const SupportedChoiceEntitiesSchema = z.object({
  a: z.string().trim().min(1).max(200).optional(),
  b: z.string().trim().min(1).max(200).optional(),
}).strict();

const MatrixResultSchema = z.object({
  winner: z.enum(["a", "b", "tie"]).optional(),
  recordedAs: z.enum(["user-choice", "scenario", "matrix"]).optional(),
  rationale: z.string().trim().max(2000).optional(),
  recordedAgainst: z.string().trim().max(100).optional(),
  choiceEntities: SupportedChoiceEntitiesSchema.optional(),
  scores: BoundedNumberMapSchema.optional(),
  normalizedScores: BoundedNumberMapSchema.optional(),
  categoryWinners: BoundedWinnerMapSchema.optional(),
  scoreA: z.number().finite().optional(),
  scoreB: z.number().finite().optional(),
}).strict();

const MatrixSchema = z.object({
  comparisonId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(160),
  weights: BoundedNumberMapSchema.default({}),
  result: MatrixResultSchema.default({}),
}).strict();

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();

    if (request.method === "GET") {
      const comparisonId = Array.isArray(request.query.comparisonId)
        ? request.query.comparisonId[0]
        : request.query.comparisonId;
      if (comparisonId && !UuidParamSchema.safeParse(comparisonId).success) {
        return sendJson(response, { error: "Invalid comparisonId." }, 400);
      }
      const rows = await db
        .select()
        .from(decisionMatrices)
        .where(
          comparisonId
            ? and(eq(decisionMatrices.userId, auth.userId), eq(decisionMatrices.comparisonId, comparisonId))
            : eq(decisionMatrices.userId, auth.userId),
        )
        .orderBy(desc(decisionMatrices.updatedAt))
        .limit(50);
      return sendJson(response, { matrices: rows });
    }

    if (request.method === "POST") {
      const subscription = await resolveSubscriptionState({
        userId: auth.userId,
        orgId: auth.orgId,
        feature: "comparison",
      });
      if (!canUseFeature(subscription.plan, "weightedSliders")) {
        return sendPlanLimitReached(response, {
          feature: "weightedSliders",
          limit: 0,
          used: 0,
          requiredPlan: "pulse",
        });
      }
      const body = MatrixSchema.parse(request.body || {});
      if (body.comparisonId) {
        const hasAccess = await canAccessComparison(db, auth.userId, body.comparisonId);
        if (!hasAccess) return sendJson(response, { error: "Comparison not found." }, 404);
      }
      const [row] = await db
        .insert(decisionMatrices)
        .values({
          comparisonId: body.comparisonId || null,
          userId: auth.userId,
          name: body.name,
          weights: body.weights,
          result: body.result,
        })
        .returning();
      queueSnapSolveEvent({
        clerkUserId: auth.userId,
        eventType: "sideby.decision.saved",
        idempotencyKey: row.id,
        metadata: {
          comparison_id: row.comparisonId,
          decision_id: row.id,
          status: "saved",
        },
      }).catch((error) => {
        console.warn(JSON.stringify({
          error: error instanceof Error ? error.message : "Unknown SnapSolve outbox error",
          matrixId: row.id,
          timestamp: new Date().toISOString(),
          type: "snapsolve_outbox_enqueue_failed",
        }));
      });
      return sendJson(response, { matrix: row }, 201);
    }

    if (request.method === "DELETE") {
      const id = Array.isArray(request.query.id) ? request.query.id[0] : request.query.id;
      if (!id || !UuidParamSchema.safeParse(id).success) {
        return sendJson(response, { error: "Valid matrix id is required." }, 400);
      }
      const [row] = await db
        .delete(decisionMatrices)
        .where(and(eq(decisionMatrices.id, id), eq(decisionMatrices.userId, auth.userId)))
        .returning();
      if (!row) return sendJson(response, { error: "Matrix not found." }, 404);
      return sendJson(response, { success: true });
    }

    return sendJson(response, { error: "Method not allowed" }, 405);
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
          : error instanceof Error ? error.message : "Unable to manage decision matrices.",
      },
      status,
    );
  }
}
