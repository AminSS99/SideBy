/**
 * GET /api/comparisons/:id/activity — members-only timeline merging notes,
 * decisions, votes, fact flags and research versions, newest first.
 */
import { desc, eq } from "drizzle-orm";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../../../_lib/auth.js";
import { sendJson } from "../../../_lib/sideby.js";
import { requireMemberComparison } from "../../../_lib/comparison-access.js";
import { methodNotAllowed, requireUuidParam, sendRouteError } from "../../../_lib/route-utils.js";
import { createDbClient } from "../../../../src/db/index.js";
import { comparisonNotes, comparisonVersions, comparisonVotes, factFlags, users } from "../../../../src/db/schema.js";

export type ActivityEvent = {
  id: string;
  type: "note" | "decision" | "vote" | "flag" | "flag_resolved" | "version";
  actor: string | null;
  isMine: boolean;
  summary: string;
  at: string;
};

const LIMIT = 40;

export const mergeActivity = (groups: ActivityEvent[][], limit = LIMIT): ActivityEvent[] =>
  groups
    .flat()
    .sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
    .slice(0, limit);

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") return methodNotAllowed(response, ["GET"]);
  try {
    const auth = await requireAuth(request);
    const id = requireUuidParam(request, "id", "Comparison");
    const db = createDbClient();
    await requireMemberComparison(db, auth.userId, id, { includeResult: false });

    const [notes, votes, flags, versions] = await Promise.all([
      db
        .select({ id: comparisonNotes.id, userId: comparisonNotes.userId, kind: comparisonNotes.kind, body: comparisonNotes.body, at: comparisonNotes.createdAt, name: users.name })
        .from(comparisonNotes)
        .leftJoin(users, eq(comparisonNotes.userId, users.id))
        .where(eq(comparisonNotes.comparisonId, id))
        .orderBy(desc(comparisonNotes.createdAt))
        .limit(LIMIT),
      db
        .select({ userId: comparisonVotes.userId, choice: comparisonVotes.choice, at: comparisonVotes.updatedAt, name: users.name })
        .from(comparisonVotes)
        .leftJoin(users, eq(comparisonVotes.userId, users.id))
        .where(eq(comparisonVotes.comparisonId, id))
        .orderBy(desc(comparisonVotes.updatedAt))
        .limit(LIMIT),
      db
        .select({ id: factFlags.id, userId: factFlags.userId, label: factFlags.factLabel, reason: factFlags.reason, status: factFlags.status, at: factFlags.createdAt, resolvedAt: factFlags.resolvedAt, name: users.name })
        .from(factFlags)
        .leftJoin(users, eq(factFlags.userId, users.id))
        .where(eq(factFlags.comparisonId, id))
        .orderBy(desc(factFlags.createdAt))
        .limit(LIMIT),
      db
        .select({ id: comparisonVersions.id, number: comparisonVersions.versionNumber, sourceCount: comparisonVersions.sourceCount, at: comparisonVersions.createdAt })
        .from(comparisonVersions)
        .where(eq(comparisonVersions.comparisonId, id))
        .orderBy(desc(comparisonVersions.createdAt))
        .limit(LIMIT),
    ]);

    const actor = (userId: string | null, name: string | null) => (userId === auth.userId ? null : name || "Teammate");
    const events = mergeActivity([
      notes.map((note) => ({
        id: `note:${note.id}`,
        type: note.kind === "decision" ? ("decision" as const) : ("note" as const),
        actor: actor(note.userId, note.name),
        isMine: note.userId === auth.userId,
        summary: note.body.slice(0, 240),
        at: note.at.toISOString(),
      })),
      votes.map((vote) => ({
        id: `vote:${vote.userId}`,
        type: "vote" as const,
        actor: actor(vote.userId, vote.name),
        isMine: vote.userId === auth.userId,
        summary: vote.choice,
        at: vote.at.toISOString(),
      })),
      flags.flatMap((flag) => [
        {
          id: `flag:${flag.id}`,
          type: "flag" as const,
          actor: actor(flag.userId, flag.name),
          isMine: flag.userId === auth.userId,
          summary: `${flag.label} · ${flag.reason}`,
          at: flag.at.toISOString(),
        },
        ...(flag.status === "resolved" && flag.resolvedAt
          ? [{ id: `flag-resolved:${flag.id}`, type: "flag_resolved" as const, actor: null, isMine: false, summary: flag.label, at: flag.resolvedAt.toISOString() }]
          : []),
      ]),
      versions.map((version) => ({
        id: `version:${version.id}`,
        type: "version" as const,
        actor: null,
        isMine: false,
        summary: `v${version.number} · ${version.sourceCount}`,
        at: version.at.toISOString(),
      })),
    ]);
    return sendJson(response, { events });
  } catch (error) {
    return sendRouteError(response, error, "Unable to load activity.");
  }
}
