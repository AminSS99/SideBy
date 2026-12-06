/**
 * GET/PUT /api/preferences — research preferences (currency, persona, units,
 * TCO horizon, seats, transparency labels). Merged into
 * user_settings.preferences.research without touching other preference keys.
 */
import { eq } from "drizzle-orm";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth.js";
import { sendJson } from "../_lib/sideby.js";
import { methodNotAllowed, sendRouteError } from "../_lib/route-utils.js";
import { createDbClient } from "../../src/db/index.js";
import { userSettings } from "../../src/db/schema.js";
import { ResearchPreferencesSchema, readResearchPreferences } from "../../src/lib/researchPreferences.js";

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();
    const [row] = await db.select({ preferences: userSettings.preferences }).from(userSettings).where(eq(userSettings.userId, auth.userId)).limit(1);
    const stored = (row?.preferences ?? {}) as Record<string, unknown>;

    if (request.method === "GET") {
      return sendJson(response, { preferences: readResearchPreferences(stored.research) });
    }
    if (request.method === "PUT") {
      const merged = ResearchPreferencesSchema.parse({ ...readResearchPreferences(stored.research), ...(request.body ?? {}) });
      const preferences = { ...stored, research: merged };
      await db
        .insert(userSettings)
        .values({ userId: auth.userId, preferences })
        .onConflictDoUpdate({ target: userSettings.userId, set: { preferences, updatedAt: new Date() } });
      return sendJson(response, { preferences: merged });
    }
    return methodNotAllowed(response, ["GET", "PUT"]);
  } catch (error) {
    return sendRouteError(response, error, "Unable to save preferences.");
  }
}
