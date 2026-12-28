/**
 * GET /api/comparisons/:id/insights[?profileId=]
 *
 * Deterministic analysis of a completed comparison (specs, cited prices,
 * value for money, credibility, corroboration, transparency ledger,
 * weighted ranking and recommendation). Costs no AI tokens. When the caller
 * has a default priority profile (or names one), its weights, budget and
 * must-haves personalize the ranking.
 */
import { and, eq } from "drizzle-orm";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../../../_lib/auth.js";
import { getComparisonJob, sendJson } from "../../../_lib/sideby.js";
import { httpError, isUuid, methodNotAllowed, queryParam, requireUuidParam, sendRouteError } from "../../../_lib/route-utils.js";
import { createDbClient } from "../../../../src/db/index.js";
import { priorityProfiles } from "../../../../src/db/schema.js";
import { analyzeComparison, recommend, type InsightResult } from "../../../../src/lib/insights/index.js";

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") return methodNotAllowed(response, ["GET"]);
  try {
    const auth = await requireAuth(request);
    const id = requireUuidParam(request, "id", "Comparison");
    const job = await getComparisonJob(id, auth.userId, null, { includeActivity: false });
    if (job.status !== "completed" || !job.result) throw httpError(409, "Insights are available once research has finished.", "NOT_READY");

    const db = createDbClient();
    const profileId = queryParam(request, "profileId");
    const [profile] = await db
      .select()
      .from(priorityProfiles)
      .where(
        profileId && isUuid(profileId)
          ? and(eq(priorityProfiles.userId, auth.userId), eq(priorityProfiles.id, profileId))
          : and(eq(priorityProfiles.userId, auth.userId), eq(priorityProfiles.isDefault, true)),
      )
      .limit(1);
    if (profileId && !profile) throw httpError(404, "Profile not found.");

    const result = job.result as unknown as InsightResult;
    const insights = analyzeComparison(result, { weights: profile?.weights ?? {} });
    const recommendation = recommend({
      result,
      ranking: insights.ranking,
      pricing: insights.pricing,
      budget: profile?.budget ?? null,
      mustHaves: profile?.mustHaves ?? [],
    });
    return sendJson(response, {
      comparisonId: id,
      profile: profile ? { id: profile.id, name: profile.name } : null,
      insights,
      recommendation,
      disclaimer:
        "Computed deterministically from this comparison's cited facts, scores and sources. No values are estimated; missing data is reported as unavailable.",
    });
  } catch (error) {
    return sendRouteError(response, error, "Unable to analyze this comparison.");
  }
}
