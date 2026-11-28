import { z } from "zod";
import { requireAuth } from "../_lib/auth.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { searchComparisonLibrary } from "../_lib/library-search.js";
import { sendJson } from "../_lib/sideby.js";
import { createDbClient } from "../../src/db/index.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = {
  runtime: "nodejs",
  maxDuration: 30,
};

const SearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(500),
  limit: z.coerce.number().int().min(1).max(25).default(10),
});

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  if (request.method !== "GET") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }

  try {
    const auth = await requireAuth(request);
    const parsed = SearchQuerySchema.parse(request.query);
    // Each search embeds the query with a paid provider, so cap it per user.
    const burst = await checkRateLimit("user", auth.userId, "library-search", 20);
    if (!burst.allowed) {
      response.setHeader("Retry-After", String(Math.max(1, Math.ceil((burst.resetAt - Date.now()) / 1000))));
      return sendJson(response, { error: "Too many searches. Please wait a moment." }, 429);
    }
    const db = createDbClient();
    const results = await searchComparisonLibrary(db, auth, parsed.q, parsed.limit);
    return sendJson(response, { results });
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
          ? error.errors[0]?.message || "Invalid search query."
          : error instanceof Error ? error.message : "Unable to search comparisons.",
      },
      status,
    );
  }
}
