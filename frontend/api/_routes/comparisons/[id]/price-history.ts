/** GET /api/comparisons/:id/price-history — cited entry prices across research versions (members only). */
import { eq } from "drizzle-orm";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../../../_lib/auth.js";
import { sendJson } from "../../../_lib/sideby.js";
import { requireMemberComparison } from "../../../_lib/comparison-access.js";
import { loadPriceHistory } from "../../../_lib/price-alerts.js";
import { methodNotAllowed, requireUuidParam, sendRouteError } from "../../../_lib/route-utils.js";
import { createDbClient } from "../../../../src/db/index.js";
import { comparisons } from "../../../../src/db/schema.js";

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") return methodNotAllowed(response, ["GET"]);
  try {
    const auth = await requireAuth(request);
    const id = requireUuidParam(request, "id", "Comparison");
    const db = createDbClient();
    const comparison = await requireMemberComparison(db, auth.userId, id);
    const [meta] = await db.select({ updatedAt: comparisons.updatedAt }).from(comparisons).where(eq(comparisons.id, id)).limit(1);
    const points = await loadPriceHistory(db, id, { result: comparison.result, updatedAt: meta?.updatedAt ?? new Date() });
    return sendJson(response, { points });
  } catch (error) {
    return sendRouteError(response, error, "Unable to load price history.");
  }
}
