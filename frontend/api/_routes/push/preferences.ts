/**
 * GET/PUT /api/push/preferences
 * How often SideBy may suggest comparisons, and which kinds of notification
 * this account receives. Result alerts (completed / failed) and reminders can
 * be switched off independently of suggestions.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { requireAuth } from "../../_lib/auth.js";
import { ensureUserRow } from "../../_lib/db-auth.js";
import { getPreferences, updatePreferences } from "../../_lib/engagement-engine.js";
import { getDiscoveriesEnabled, setDiscoveriesEnabled } from "../../_lib/discovery-engine.js";
import { FREQUENCIES } from "../../_lib/engagement-planner.js";
import { methodNotAllowed, sendRouteError } from "../../_lib/route-utils.js";
import { sendJson } from "../../_lib/sideby.js";
import { createDbClient } from "../../../src/db/index.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 10,
};

const PreferencesPatchSchema = z
  .object({
    frequency: z.enum(FREQUENCIES),
    allowResults: z.boolean(),
    allowSuggestions: z.boolean(),
    allowReminders: z.boolean(),
    allowDiscoveries: z.boolean(),
  })
  .partial()
  .strict();

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();

    if (request.method === "GET") {
      const [preferences, allowDiscoveries] = await Promise.all([
        getPreferences(db, auth.userId),
        getDiscoveriesEnabled(db, auth.userId),
      ]);
      return sendJson(response, { preferences: { ...preferences, allowDiscoveries } });
    }
    if (request.method === "PUT") {
      const { allowDiscoveries, ...pushPatch } = PreferencesPatchSchema.parse(request.body ?? {});
      await ensureUserRow(db, auth.userId);
      const preferences =
        Object.keys(pushPatch).length > 0
          ? await updatePreferences(db, auth.userId, pushPatch)
          : await getPreferences(db, auth.userId);
      const discoveriesEnabled =
        allowDiscoveries === undefined
          ? await getDiscoveriesEnabled(db, auth.userId)
          : await setDiscoveriesEnabled(db, auth.userId, allowDiscoveries);
      return sendJson(response, { preferences: { ...preferences, allowDiscoveries: discoveriesEnabled } });
    }
    return methodNotAllowed(response, ["GET", "PUT"]);
  } catch (error) {
    return sendRouteError(response, error, "Unable to save notification preferences.");
  }
}
