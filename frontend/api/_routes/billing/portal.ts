import { randomUUID } from "node:crypto";
import { requireAuth } from "../../_lib/auth.js";
import { sendJson } from "../../_lib/sideby.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = {
  runtime: "nodejs",
  maxDuration: 20,
};

import { buildSnapSolveBillingUrl } from "../../../src/lib/snapsolve-plans.js";

const CANONICAL_SNAPSOLVE_PORTAL_FALLBACK = buildSnapSolveBillingUrl();

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  if (request.method !== "POST") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }

  try {
    await requireAuth(request);

    return sendJson(response, {
      url: CANONICAL_SNAPSOLVE_PORTAL_FALLBACK,
      billingProvider: "snapsolve",
      sourceProduct: "sideby",
    });
  } catch (error) {
    const status =
      error instanceof Error && "statusCode" in error
        ? (error as Error & { statusCode: number }).statusCode
        : 500;
    const isClientError = status >= 400 && status < 500;
    const requestId = randomUUID();
    return sendJson(
      response,
      isClientError && error instanceof Error
        ? { error: error.message, requestId }
        : { error: "Unable to create billing portal session.", requestId },
      status,
    );
  }
}
