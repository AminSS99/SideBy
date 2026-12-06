/**
 * Comparison Refresh Engine
 * Queues comparison re-runs in the background.
 */
import { and, eq, notInArray } from "drizzle-orm";
import { createDbClient } from "../../src/db/index.js";
import { comparisons } from "../../src/db/schema.js";
import { canMutateComparison } from "./db-auth.js";

export async function queueComparisonRefresh(
  comparisonId: string,
  userId: string,
) {
  const db = createDbClient();

  const canMutate = await canMutateComparison(db, userId, comparisonId);
  if (!canMutate) {
    throw Object.assign(new Error("Not authorized to refresh this comparison."), { statusCode: 403 });
  }

  const [comp] = await db
    .select({ id: comparisons.id, status: comparisons.status })
    .from(comparisons)
    .where(eq(comparisons.id, comparisonId))
    .limit(1);

  if (!comp) {
    throw Object.assign(new Error("Comparison not found."), { statusCode: 404 });
  }

  const refreshed = await db
    .update(comparisons)
    .set({
      status: "queued",
      progress: 0,
      activeStep: 0,
      errorMessage: null,
      retryCount: 0,
      updatedAt: new Date(),
    })
    .where(and(eq(comparisons.id, comparisonId), notInArray(comparisons.status, ["queued", "running"])))
    .returning({ id: comparisons.id });

  if (!refreshed.length) {
    throw Object.assign(new Error("This comparison is already queued or running."), { statusCode: 409 });
  }

  return {
    comparisonId,
    status: "queued",
    message: "Refresh queued. The comparison will update in the background.",
  };
}
