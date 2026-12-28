/**
 * GET /api/comparisons/:id/related
 *
 * Other comparisons that share an entity with this one: the caller's own
 * history first, then publicly servable comparisons. Matching uses the
 * conservative entity matcher (model numbers must agree).
 */
import { and, desc, eq, ne, sql } from "drizzle-orm";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../../../_lib/auth.js";
import { getComparisonJob, loadPublishEvidence, sendJson } from "../../../_lib/sideby.js";
import { assessPublishEligibility } from "../../../_lib/public-eligibility.js";
import { methodNotAllowed, requireUuidParam, sendRouteError } from "../../../_lib/route-utils.js";
import { createDbClient } from "../../../../src/db/index.js";
import { comparisons } from "../../../../src/db/schema.js";
import { deriveContextualSuggestions } from "../../../../src/lib/contextualSuggestions.js";
import { entitiesMatch } from "../../../../src/lib/insights/index.js";

const CANDIDATE_LIMIT = 200;
const RESULT_LIMIT = 6;

export type RelatedCandidate = { id: string; slug: string; query: string; entityA: string | null; entityB: string | null; updatedAt: Date };

/** 2 = same pair (any order), 1 = one shared entity, 0 = unrelated. */
export const relatednessScore = (entities: [string, string], candidate: Pick<RelatedCandidate, "entityA" | "entityB">): number => {
  const others = [candidate.entityA, candidate.entityB].filter((name): name is string => Boolean(name));
  return entities.filter((name) => others.some((other) => entitiesMatch(name, other))).length;
};

const entityColumns = {
  id: comparisons.id,
  slug: comparisons.slug,
  query: comparisons.query,
  updatedAt: comparisons.updatedAt,
  entityA: sql<string | null>`${comparisons.result}->'entities'->'a'->>'name'`,
  entityB: sql<string | null>`${comparisons.result}->'entities'->'b'->>'name'`,
};

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") return methodNotAllowed(response, ["GET"]);
  try {
    const auth = await requireAuth(request);
    const id = requireUuidParam(request, "id", "Comparison");
    const job = await getComparisonJob(id, auth.userId, null, { includeActivity: false });
    const a = job.result?.entities?.a?.name;
    const b = job.result?.entities?.b?.name;
    if (!a || !b) return sendJson(response, { mine: [], public: [], suggestions: [] });
    const suggestions = job.status === "completed" ? deriveContextualSuggestions(job.result) : [];
    const entities: [string, string] = [a, b];
    const db = createDbClient();

    const rank = (rows: RelatedCandidate[]) =>
      rows
        .map((row) => ({ ...row, score: relatednessScore(entities, row) }))
        .filter((row) => row.score > 0)
        .sort((x, y) => y.score - x.score || y.updatedAt.getTime() - x.updatedAt.getTime());

    const mineRows = await db
      .select(entityColumns)
      .from(comparisons)
      .where(and(eq(comparisons.clerkUserId, auth.userId), eq(comparisons.status, "completed"), ne(comparisons.id, id)))
      .orderBy(desc(comparisons.updatedAt))
      .limit(CANDIDATE_LIMIT);
    const mine = rank(mineRows).slice(0, RESULT_LIMIT);

    const publicRows = await db
      .select(entityColumns)
      .from(comparisons)
      .where(and(eq(comparisons.visibility, "public"), eq(comparisons.status, "completed"), ne(comparisons.id, id), eq(comparisons.inputScope, "public")))
      .orderBy(desc(comparisons.updatedAt))
      .limit(CANDIDATE_LIMIT);
    const mineIds = new Set(mine.map((row) => row.id));
    const publicMatches: ReturnType<typeof rank> = [];
    for (const row of rank(publicRows)) {
      if (publicMatches.length >= RESULT_LIMIT) break;
      if (mineIds.has(row.id)) continue;
      // Same publication gate as the public comparison page.
      const [full] = await db.select({ result: comparisons.result }).from(comparisons).where(eq(comparisons.id, row.id)).limit(1);
      if (!full?.result) continue;
      const eligibility = assessPublishEligibility(full.result as Record<string, unknown>, await loadPublishEvidence(db, row.id));
      if (eligibility.eligible) publicMatches.push(row);
    }

    const shape = (row: ReturnType<typeof rank>[number]) => ({
      id: row.id,
      slug: row.slug,
      query: row.query,
      entityA: row.entityA,
      entityB: row.entityB,
      samePair: row.score === 2,
      updatedAt: row.updatedAt.toISOString(),
    });
    // Public matches open by slug on /compare/:slug; their internal ids stay private.
    const publicItems = publicMatches.map((row) => {
      const { id: _internalId, ...rest } = shape(row);
      return rest;
    });
    return sendJson(response, { mine: mine.map(shape), public: publicItems, suggestions });
  } catch (error) {
    return sendRouteError(response, error, "Unable to find related comparisons.");
  }
}
