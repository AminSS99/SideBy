/**
 * POST /api/comparisons/:id/manage
 * Refresh, retry, stop, delete or organize a comparison.
 */
import { sendJson } from "../../../_lib/sideby.js";
import { requireAuth } from "../../../_lib/auth.js";
import { withRateLimit } from "../../../_lib/route-guard.js";
import { queueComparisonRefresh } from "../../../_lib/refresh-engine.js";
import { logger } from "../../../_lib/log.js";
import { createDbClient } from "../../../../src/db/index.js";
import {
  aiRuns,
  comparisonDimensions,
  comparisonEntities,
  comparisonFacts,
  comparisonScores,
  comparisonSources,
  comparisonVerdicts,
  comparisons,
} from "../../../../src/db/schema.js";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { RESEARCH_STOPPED_MESSAGE } from "../../../../src/lib/research.js";
import { runComparisonJob } from "../../../_lib/job-engine.js";
import { captureServerEvent } from "../../../_lib/analytics.js";
import { canMutateComparison } from "../../../_lib/db-auth.js";
import { publishUserSyncEvent } from "../../../_lib/sync-bus.js";
import { notifySilentDeviceSync } from "../../../_lib/push.js";
import { waitUntil } from "@vercel/functions";
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = {
  runtime: "nodejs",
  maxDuration: 120,
  api: {
    bodyParser: {
      sizeLimit: "256kb",
    },
  },
};

const ManageBodySchema = z.object({
  action: z.enum(["refresh", "retry", "organize", "stop", "delete"]).default("refresh"),
  isFavorited: z.boolean().optional(),
  folder: z.string().trim().max(80).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(8).optional(),
}).superRefine((body, ctx) => {
  if (body.action === "organize" && body.isFavorited === undefined && body.folder === undefined && body.tags === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Choose a favorite, folder, or tag to update." });
  }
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

    const body = ManageBodySchema.parse(request.body || {});
    const action = body.action;

    if (action === "stop") {
      const db = createDbClient();
      if (!(await canMutateComparison(db, auth.userId, id))) {
        return sendJson(response, { error: "Comparison not found." }, 404);
      }
      // Only first-time research can be stopped: stopping a refresh would leave
      // a finished comparison without the evidence behind it.
      const stopped = await db
        .update(comparisons)
        .set({ status: "failed", errorMessage: RESEARCH_STOPPED_MESSAGE, updatedAt: new Date() })
        .where(and(
          eq(comparisons.id, id),
          inArray(comparisons.status, ["queued", "running"]),
          isNull(comparisons.result),
        ))
        .returning({ id: comparisons.id });
      if (stopped.length === 0) {
        return sendJson(response, { error: "This research can no longer be stopped." }, 409);
      }
      captureServerEvent(auth.userId, "comparison_stopped", { comparison_id: id });
      waitUntil(
        publishUserSyncEvent(auth.userId, { type: "comparison.updated", entityId: id }).catch(() => undefined),
      );
      return sendJson(response, { success: true });
    }

    if (action === "delete") {
      const db = createDbClient();
      // Stricter than editing: only the person who ran the research can delete
      // it, not every member of a shared workspace.
      const removed = await db
        .delete(comparisons)
        .where(and(eq(comparisons.id, id), eq(comparisons.clerkUserId, auth.userId)))
        .returning({ id: comparisons.id });
      if (removed.length === 0) {
        return sendJson(response, { error: "Comparison not found." }, 404);
      }
      captureServerEvent(auth.userId, "comparison_deleted", { comparison_id: id });
      waitUntil(
        Promise.all([
          publishUserSyncEvent(auth.userId, { type: "comparison.updated", entityId: id }),
          notifySilentDeviceSync(auth.userId, "comparison.updated", id, db),
        ]).catch(() => undefined),
      );
      return sendJson(response, { success: true });
    }

    if (action === "organize") {
      const db = createDbClient();
      const canMutate = await canMutateComparison(db, auth.userId, id);
      if (!canMutate) {
        return sendJson(response, { error: "Comparison not found." }, 404);
      }

      const updates: {
        isFavorited?: boolean;
        folder?: string | null;
        tags?: string[];
        updatedAt: Date;
      } = { updatedAt: new Date() };
      if (body.isFavorited !== undefined) updates.isFavorited = body.isFavorited;
      if (body.folder !== undefined) updates.folder = body.folder || null;
      if (body.tags !== undefined) {
        updates.tags = [...new Set(body.tags.map((tag) => tag.trim().toLowerCase()))];
      }

      const [comparison] = await db
        .update(comparisons)
        .set(updates)
        .where(eq(comparisons.id, id))
        .returning({
          isFavorited: comparisons.isFavorited,
          folder: comparisons.folder,
          tags: comparisons.tags,
          updatedAt: comparisons.updatedAt,
        });

      captureServerEvent(auth.userId, "comparison_organized", {
        comparison_id: id,
        is_favorited: comparison?.isFavorited,
        has_folder: Boolean(comparison?.folder),
        tag_count: comparison?.tags.length ?? 0,
      });
      waitUntil(
        Promise.all([
          publishUserSyncEvent(auth.userId, {
            type: "comparison.updated",
            entityId: id,
            meta: { isFavorited: comparison?.isFavorited ?? null },
          }),
          notifySilentDeviceSync(auth.userId, "comparison.updated", id, db),
        ]).catch(() => undefined),
      );
      return sendJson(response, { success: true, comparison });
    }

    if (action === "retry") {
      // Retry failed comparison (with rate limit)
      // Awaited so rejections reach the catch below, not the catch-all (500 + Sentry).
      return await withRateLimit(request, response, "refresh", async () => {
        const db = createDbClient();
        const rows = await db
          .select({ clerkUserId: comparisons.clerkUserId, query: comparisons.query, status: comparisons.status })
          .from(comparisons)
          .where(eq(comparisons.id, id))
          .limit(1);

        if (rows.length === 0) {
          return sendJson(response, { error: "Comparison not found." }, 404);
        }

        const comp = rows[0];
        const canMutate = await canMutateComparison(db, auth.userId, id);
        if (!canMutate) {
          return sendJson(response, { error: "Comparison not found." }, 404);
        }

        if (comp.status !== "failed") {
          return sendJson(response, { error: "Only failed comparisons can be retried." }, 400);
        }

        await db.delete(comparisonFacts).where(eq(comparisonFacts.comparisonId, id));
        await db.delete(comparisonScores).where(eq(comparisonScores.comparisonId, id));
        await db.delete(comparisonVerdicts).where(eq(comparisonVerdicts.comparisonId, id));
        await db.delete(comparisonSources).where(eq(comparisonSources.comparisonId, id));
        await db.delete(comparisonDimensions).where(eq(comparisonDimensions.comparisonId, id));
        await db.delete(comparisonEntities).where(eq(comparisonEntities.comparisonId, id));
        await db.delete(aiRuns).where(eq(aiRuns.comparisonId, id));

        await db
          .update(comparisons)
          .set({
            status: "queued",
            progress: 0,
            activeStep: 0,
            retryCount: 0,
            errorMessage: null,
            updatedAt: new Date(),
          })
          .where(eq(comparisons.id, id));

        if (process.env.DISABLE_IN_PROCESS_JOBS === "true") {
          logger.info("Comparison retry queued for external worker", { comparisonId: id });
        } else {
          waitUntil(runComparisonJob(id, auth.userId, comp.query, auth.orgId).catch((err) => {
            logger.error("Comparison retry failed", err instanceof Error ? err : undefined, { comparisonId: id });
          }));
        }

        captureServerEvent(auth.userId, "comparison_retried", { comparison_id: id });
        waitUntil(
          publishUserSyncEvent(auth.userId, {
            type: "comparison.progress",
            entityId: id,
            meta: { progress: 0, activeStep: 0 },
          }).catch(() => undefined),
        );
        return sendJson(response, { success: true, message: "Comparison research restarted." });
      });
    }

    // Refresh comparison (with rate limit)
    return await withRateLimit(request, response, "refresh", async () => {
      const result = await queueComparisonRefresh(id, auth.userId);
      captureServerEvent(auth.userId, "comparison_refreshed", { comparison_id: id });
      waitUntil(
        publishUserSyncEvent(auth.userId, {
          type: "comparison.updated",
          entityId: id,
        }).catch(() => undefined),
      );
      return sendJson(response, result, 202);
    });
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
          : error instanceof Error ? error.message : "Unable to manage comparison.",
      },
      status,
    );
  }
}
