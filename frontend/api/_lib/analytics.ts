import { PostHog } from "posthog-node";
import { waitUntil } from "@vercel/functions";
import { serverEnv as env } from "./env.js";

let posthog: PostHog | null = null;

function getPostHog(): PostHog | null {
  if (!env.posthogKey || !env.posthogHost || process.env.NODE_ENV !== "production" ||
      process.env.VERCEL_ENV !== "production") return null;
  if (!posthog) {
    posthog = new PostHog(env.posthogKey, {
      host: env.posthogHost,
      // Serverless: send immediately instead of batching in a process that may freeze.
      flushAt: 1,
      flushInterval: 0,
    });
  }
  return posthog;
}

export function captureServerEvent(
  distinctId: string,
  event: string,
  properties?: Record<string, unknown>,
) {
  const client = getPostHog();
  if (!client) return;
  client.capture({
    distinctId,
    event,
    properties: properties ?? {},
  });
  try {
    // Keep the function alive just long enough to deliver the event.
    // Analytics delivery is best-effort: a PostHog network abort must never
    // surface as an unhandled rejection on the request that triggered it.
    waitUntil(client.flush().catch(() => undefined));
  } catch {
    // Outside the Vercel runtime (tests, scripts): nothing to wait on.
  }
}

export async function shutdownAnalytics() {
  if (posthog) {
    await posthog._shutdown();
    posthog = null;
  }
}
