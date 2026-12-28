/**
 * GET /api/comparisons - list comparisons
 * POST /api/comparisons - create comparison
 */
import { createComparisonJob, listComparisonHistory, sendJobError, sendJson } from "../../_lib/sideby.js";
import { requireAuth } from "../../_lib/auth.js";
import { canAccessWorkspace } from "../../_lib/db-auth.js";
import { sendGlobalBudgetResponse, withRateLimit } from "../../_lib/route-guard.js";
import { checkGlobalDailyBudget, getGlobalComparisonsDailyCap, refundMonthlyUsage, refundUsage } from "../../_lib/rate-limit.js";
import { RESEARCH_DEPTH, toResearchDepth } from "../../../src/lib/research.js";
import { captureServerEvent } from "../../_lib/analytics.js";
import {
  SUPPORTED_COMPARISON_CATEGORIES,
  analyzeComparisonQuery,
} from "../../../src/lib/comparisonTaxonomy.js";
import { createDbClient } from "../../../src/db/index.js";
import { comparisons, queryAnalytics } from "../../../src/db/schema.js";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { normalizeQuery } from "../../_lib/query-normalizer.js";
import { waitUntil } from "@vercel/functions";
import { z } from "zod";
import { assertNoLikelySecrets } from "../../_lib/secret-scan.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = {
  runtime: "nodejs",
  maxDuration: 120,
  api: {
    bodyParser: {
      sizeLimit: "1mb",
    },
  },
};

const CreateComparisonBodySchema = z.object({
  query: z.string().trim().min(1, "Query is required.").max(800, "Query is too long."),
  workspaceId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  depth: z.enum(["standard", "deep"]).optional(),
});

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  if (request.method === "GET") {
    try {
      const action = Array.isArray(request.query.action)
        ? request.query.action[0]
        : request.query.action;
      if (action === "taxonomy") {
        return sendJson(response, {
          categories: SUPPORTED_COMPARISON_CATEGORIES.map((category) => ({
            id: category.id,
            label: category.label,
            shortLabel: category.shortLabel,
            description: category.description,
            examples: category.examples,
            blockedExamples: category.blockedExamples,
            dimensions: category.defaultDimensions,
            sourceRequirements: category.sourceRequirements,
            disclaimer: category.disclaimer,
            safetyLevel: category.safetyLevel,
            freshnessClass: category.freshnessClass,
          })),
        });
      }

      if (action === "public-directory") {
        const db = createDbClient();
        const rows = await db
          .select({
            slug: comparisons.slug,
            query: comparisons.query,
            entityAName: sql<string | null>`${comparisons.result} #>> '{entities,a,name}'`,
            entityBName: sql<string | null>`${comparisons.result} #>> '{entities,b,name}'`,
            taxonomyCategory: sql<string | null>`${comparisons.result} #>> '{taxonomy,category}'`,
            bestOverall: sql<string | null>`${comparisons.result} #>> '{verdict,bestOverall}'`,
            sourceCountRaw: sql<string | null>`CASE WHEN jsonb_typeof(${comparisons.result}->'sourceCount') = 'number' THEN ${comparisons.result}->>'sourceCount' ELSE NULL END`,
            updatedAt: comparisons.updatedAt,
          })
          .from(comparisons)
          .where(
            and(
              eq(comparisons.visibility, "public"),
              eq(comparisons.status, "completed"),
              isNotNull(comparisons.slug),
              sql`${comparisons.inputScope} = 'public'`,
            ),
          )
          .orderBy(desc(comparisons.updatedAt))
          .limit(60);

        const publicComparisons = rows
          .filter((row): row is typeof row & { slug: string } => Boolean(row.slug))
          .map((row) => {
            const analyzed = analyzeComparisonQuery(row.query);
            return {
              slug: row.slug,
              query: row.query,
              entityA: row.entityAName ?? analyzed.entityA ?? "",
              entityB: row.entityBName ?? analyzed.entityB ?? "",
              category: row.taxonomyCategory ?? analyzed.category,
              bestOverall: row.bestOverall ?? null,
              sourceCount: (() => {
                if (row.sourceCountRaw === null) return 0;
                const parsed = Number(row.sourceCountRaw);
                return Number.isFinite(parsed) ? parsed : 0;
              })(),
              updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : undefined,
            };
          });

        response.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=600");
        return sendJson(response, { comparisons: publicComparisons });
      }

      const auth = await requireAuth(request);
      const limitParam = Array.isArray(request.query.limit)
        ? request.query.limit[0]
        : request.query.limit;
      const limit = Number(limitParam || 12);

      const workspaceIdParam = Array.isArray(request.query.workspaceId)
        ? request.query.workspaceId[0]
        : request.query.workspaceId;
      let workspaceId: string | null = null;
      if (workspaceIdParam && workspaceIdParam.trim()) {
        const parsedWs = z.string().uuid().safeParse(workspaceIdParam.trim());
        if (!parsedWs.success) {
          return sendJson(response, { error: "Invalid workspaceId." }, 400);
        }
        const db = createDbClient();
        const allowed = await canAccessWorkspace(db, auth.userId, parsedWs.data);
        if (!allowed) {
          return sendJson(response, { error: "Workspace not found." }, 404);
        }
        workspaceId = parsedWs.data;
      }

      const sinceParam = Array.isArray(request.query.since)
        ? request.query.since[0]
        : request.query.since;
      let since: Date | null = null;
      if (sinceParam && sinceParam.trim()) {
        const parsedDate = new Date(sinceParam.trim());
        if (!Number.isFinite(parsedDate.getTime())) {
          return sendJson(response, { error: "Invalid since timestamp." }, 400);
        }
        since = parsedDate;
      }

      return sendJson(response, {
        comparisons: await listComparisonHistory(
          auth.userId,
          Number.isFinite(limit) ? limit : 12,
          workspaceId,
          since,
        ),
      });
    } catch (error) {
      const status =
        error instanceof Error && "statusCode" in error
          ? (error as Error & { statusCode: number }).statusCode
          : 500;
      return sendJson(
        response,
        { error: status < 500 && error instanceof Error ? error.message : "Unable to load comparisons." },
        status,
      );
    }
  }

  if (request.method === "POST") {
    try {
      const body = CreateComparisonBodySchema.parse(request.body);
      const query = body.query;
      assertNoLikelySecrets(query);

      const auth = await requireAuth(request);
      const intent = analyzeComparisonQuery(query);
      if (!intent.canStart) {
        const normalized = normalizeQuery(query);
        const db = createDbClient();
        await db.insert(queryAnalytics).values({
          rawQuery: query,
          normalizedQuery: normalized.normalizedQuery,
          canonicalSlug: normalized.canonicalSlug,
          detectedEntities: JSON.stringify([
            { name: intent.entityA, type: null },
            { name: intent.entityB, type: null },
          ].filter((entity) => entity.name)),
          queryCategory: intent.category,
          taxonomyStatus: intent.status,
          safetyLevel: intent.safetyLevel,
          taxonomyConfidence: String(intent.confidence),
          policyNote: intent.policyNote || intent.signals[0]?.label || null,
          policySignals: intent.signals,
          sourceStrategy: {
            requirements: intent.sourceRequirements,
            disclaimer: intent.disclaimer,
          },
          isVague: intent.status === "needs_entities" || intent.status === "needs_context",
          searchesUsed: 0,
          sourcesFound: 0,
          cacheHits: 0,
        });

        captureServerEvent(auth.userId, "comparison_rejected", {
          query,
          category: intent.category,
          status: intent.status,
          safety_level: intent.safetyLevel,
          policy_note: intent.policyNote,
        });

        return sendJson(
          response,
          {
            error: intent.message,
            code: intent.status === "sensitive" ? "QUERY_SENSITIVE" : "QUERY_NOT_COMPARABLE",
            intent,
          },
          422,
        );
      }

      // Reserve the full credit cost (base + deep research) atomically during admission.
      const credits = RESEARCH_DEPTH[toResearchDepth(body.depth)].credits;

      return await withRateLimit(request, response, "comparison", async () => {
        const globalCap = getGlobalComparisonsDailyCap();
        const globalBudget = await checkGlobalDailyBudget("comparisons", globalCap);
        if (!globalBudget.allowed) {
          await refundUsage("user", auth.userId, "comparison", credits);
          await refundMonthlyUsage(auth.userId, "comparison", credits);
          return sendGlobalBudgetResponse(response, globalBudget);
        }

        let result;
        try {
          result = await createComparisonJob({
            query,
            depth: body.depth,
            userId: auth.userId,
            orgId: auth.orgId,
            workspaceId: body.workspaceId,
            projectId: body.projectId,
          }, waitUntil);
        } catch (jobError) {
          await refundUsage("user", auth.userId, "comparison", credits);
          await refundMonthlyUsage(auth.userId, "comparison", credits);
          throw jobError;
        }

        captureServerEvent(auth.userId, "comparison_created", {
          query,
          workspace_id: body.workspaceId,
          project_id: body.projectId,
          org_id: auth.orgId,
        });

        return sendJson(response, result);
      }, { cost: credits });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return sendJson(
          response,
          { error: error.issues[0]?.message || "Invalid request body." },
          400,
        );
      }
      return sendJobError(response, error, "Unable to create comparison.");
    }
  }

  return sendJson(response, { error: "Method not allowed" }, 405);
}
