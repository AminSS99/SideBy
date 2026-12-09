/**
 * Team decision votes on a comparison (owner + workspace members only).
 *
 *   GET    /api/comparisons/:id/votes            tally, ballots, my vote
 *   PUT    /api/comparisons/:id/votes            cast or change my vote
 *   DELETE /api/comparisons/:id/votes            withdraw my vote
 *   POST   /api/comparisons/:id/votes/finalize   record the team decision
 *                                                (owner/admin) and sync it to
 *                                                the SnapSolve shared workspace
 */
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../../../_lib/auth.js";
import { canMutateComparison } from "../../../_lib/db-auth.js";
import { sendJson } from "../../../_lib/sideby.js";
import { captureServerEvent } from "../../../_lib/analytics.js";
import { createNotification } from "../../../_lib/notifications.js";
import { queueSnapSolveEvent } from "../../../_lib/snapsolve-core.js";
import { comparisonTitle, entityName, requireMemberComparison } from "../../../_lib/comparison-access.js";
import { CleanString, httpError, methodNotAllowed, queryParam, requireUuidParam, sendRouteError } from "../../../_lib/route-utils.js";
import { createDbClient } from "../../../../src/db/index.js";
import { comparisonNotes, comparisonVotes, users } from "../../../../src/db/schema.js";

const VoteSchema = z.object({
  choice: z.enum(["a", "b", "abstain"]),
  rationale: CleanString(0, 500).optional().nullable(),
});

const FinalizeSchema = z.object({
  choice: z.enum(["a", "b"]),
  summary: CleanString(0, 1000).optional().nullable(),
});

export type VoteTally = { a: number; b: number; abstain: number; total: number; leader: "a" | "b" | "tie" | null };

export const tallyVotes = (choices: Array<"a" | "b" | "abstain">): VoteTally => {
  const tally = { a: 0, b: 0, abstain: 0 };
  for (const choice of choices) tally[choice] += 1;
  const total = choices.length;
  const leader = tally.a + tally.b === 0 ? null : tally.a === tally.b ? "tie" : tally.a > tally.b ? "a" : "b";
  return { ...tally, total, leader };
};

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const id = requireUuidParam(request, "id", "Comparison");
    const db = createDbClient();
    const comparison = await requireMemberComparison(db, auth.userId, id);
    const sub = queryParam(request, "sub");

    if (sub === "finalize") {
      if (request.method !== "POST") return methodNotAllowed(response, ["POST"]);
      if (!(await canMutateComparison(db, auth.userId, id))) throw httpError(403, "Only the owner or a workspace admin can finalize the decision.");
      const body = FinalizeSchema.parse(request.body ?? {});
      const ballots = await db.select({ choice: comparisonVotes.choice }).from(comparisonVotes).where(eq(comparisonVotes.comparisonId, id));
      const tally = tallyVotes(ballots.map((ballot) => ballot.choice));
      const chosen = entityName(comparison, body.choice);
      const noteBody = [`Decision: ${chosen}.`, `Team vote ${tally.a}–${tally.b} (${tally.abstain} abstained).`, body.summary ? body.summary : null]
        .filter(Boolean)
        .join(" ")
        .slice(0, 2000);
      const [note] = await db.insert(comparisonNotes).values({ comparisonId: id, userId: auth.userId, body: noteBody, kind: "decision" }).returning();
      let syncedToSnapSolve = false;
      try {
        await queueSnapSolveEvent({
          eventType: "sideby.decision.saved",
          idempotencyKey: `team-decision:${note.id}`,
          clerkUserId: auth.userId,
          workspaceId: comparison.workspaceId,
          metadata: {
            comparison_id: id,
            decision_id: note.id,
            workspace_id: comparison.workspaceId ?? undefined,
            status: "team_decision",
            category: comparison.taxonomyCategory,
          },
        });
        syncedToSnapSolve = true;
      } catch {
        // The outbox is best-effort; the decision itself is already saved.
      }
      captureServerEvent(auth.userId, "team_decision_finalized", { comparison_id: id, votes: tally.total, agrees_with_vote: tally.leader === body.choice });
      return sendJson(response, { note: { ...note, authorName: "You" }, tally, syncedToSnapSolve }, 201);
    }
    if (sub) throw httpError(404, "Not found.");

    if (request.method === "GET") {
      const ballots = await db
        .select({
          userId: comparisonVotes.userId,
          choice: comparisonVotes.choice,
          rationale: comparisonVotes.rationale,
          updatedAt: comparisonVotes.updatedAt,
          name: users.name,
        })
        .from(comparisonVotes)
        .leftJoin(users, eq(comparisonVotes.userId, users.id))
        .where(eq(comparisonVotes.comparisonId, id))
        .orderBy(asc(comparisonVotes.createdAt));
      return sendJson(response, {
        tally: tallyVotes(ballots.map((ballot) => ballot.choice)),
        ballots: ballots.map((ballot) => ({
          isMine: ballot.userId === auth.userId,
          name: ballot.userId === auth.userId ? null : ballot.name || "Teammate",
          choice: ballot.choice,
          rationale: ballot.rationale,
          updatedAt: ballot.updatedAt.toISOString(),
        })),
        myVote: ballots.find((ballot) => ballot.userId === auth.userId)?.choice ?? null,
        canFinalize: await canMutateComparison(db, auth.userId, id),
      });
    }

    if (request.method === "PUT" || request.method === "POST") {
      const body = VoteSchema.parse(request.body ?? {});
      if (comparison.status !== "completed") throw httpError(409, "Voting opens when research has finished.");
      await db
        .insert(comparisonVotes)
        .values({ comparisonId: id, userId: auth.userId, choice: body.choice, rationale: body.rationale || null })
        .onConflictDoUpdate({
          target: [comparisonVotes.comparisonId, comparisonVotes.userId],
          set: { choice: body.choice, rationale: body.rationale || null, updatedAt: new Date() },
        });
      if (comparison.clerkUserId && comparison.clerkUserId !== auth.userId) {
        await createNotification(db, {
          userId: comparison.clerkUserId,
          kind: "team_vote",
          title: `New vote on ${comparisonTitle(comparison)}`,
          body: body.choice === "abstain" ? "A teammate abstained." : `A teammate voted for ${entityName(comparison, body.choice)}.`,
          link: `/app/comparisons/${id}`,
          metadata: { comparisonId: id },
          dedupeKey: `vote:${id}:${auth.userId}`,
        }).catch(() => false);
      }
      captureServerEvent(auth.userId, "team_vote_cast", { comparison_id: id, choice: body.choice });
      return sendJson(response, { saved: true });
    }

    if (request.method === "DELETE") {
      await db.delete(comparisonVotes).where(and(eq(comparisonVotes.comparisonId, id), eq(comparisonVotes.userId, auth.userId)));
      return sendJson(response, { removed: true });
    }
    return methodNotAllowed(response, ["GET", "PUT", "DELETE"]);
  } catch (error) {
    return sendRouteError(response, error, "Unable to manage votes.");
  }
}
