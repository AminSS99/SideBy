import { PostHog } from "posthog-node";
import { waitUntil } from "@vercel/functions";
import { serverEnv as env } from "./env.js";
import { logger } from "./log.js";

let posthog: PostHog | null = null;
let lastPosthogConfigKey: string | null = null;

/**
 * Normalizes the PostHog ingestion host so UI domains or trailing slashes do
 * not break server-side capture, defaulting to US Cloud when only a key is set.
 */
export function normalizeServerPostHogHost(rawHost?: string): string {
  const trimmed = rawHost?.trim().replace(/\/+$/, "");
  if (!trimmed) return "https://us.i.posthog.com";
  if (/^https:\/\/eu\.posthog\.com$/i.test(trimmed)) return "https://eu.i.posthog.com";
  if (/^https:\/\/(us|app)\.posthog\.com$/i.test(trimmed)) return "https://us.i.posthog.com";
  return trimmed;
}

function getPostHog(): PostHog | null {
  const isVercelNonProd = Boolean(process.env.VERCEL_ENV) && process.env.VERCEL_ENV !== "production";
  if (!env.posthogKey || process.env.NODE_ENV !== "production" || isVercelNonProd) {
    return null;
  }

  const host = normalizeServerPostHogHost(env.posthogHost);
  const configKey = `${env.posthogKey}::${host}`;
  if (!posthog || lastPosthogConfigKey !== configKey) {
    posthog = new PostHog(env.posthogKey, {
      host,
      // Serverless: send immediately instead of batching in a process that may freeze.
      flushAt: 1,
      flushInterval: 0,
      waitUntil: (promise) => {
        try {
          waitUntil(
            promise.catch((err) => {
              logger.warn("PostHog server flush failed", {
                error: err instanceof Error ? err.message : String(err),
              });
            }),
          );
        } catch {
          // Outside the Vercel runtime (tests, local scripts): nothing to wait on.
        }
      },
    });
    lastPosthogConfigKey = configKey;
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
  try {
    client.capture({
      distinctId,
      event,
      properties: properties ?? {},
    });
  } catch (err) {
    logger.warn("PostHog server capture failed", {
      event,
      error: err instanceof Error ? err.message : String(err),
    });
    return;
  }
  try {
    // Keep the serverless invocation alive until delivery completes.
    waitUntil(
      client.flush().catch((err) => {
        logger.warn("PostHog server flush failed", {
          event,
          error: err instanceof Error ? err.message : String(err),
        });
      }),
    );
  } catch {
    // Outside the Vercel runtime (tests, scripts): nothing to wait on.
  }
}

export async function shutdownAnalytics() {
  if (!posthog) return;
  const instance = posthog as PostHog & {
    shutdown?: (shutdownTimeoutMs?: number) => Promise<void> | void;
    _shutdown?: (shutdownTimeoutMs?: number) => Promise<void>;
  };
  posthog = null;
  lastPosthogConfigKey = null;
  try {
    if (typeof instance.shutdown === "function") {
      await instance.shutdown();
    } else if (typeof instance._shutdown === "function") {
      await instance._shutdown();
    }
  } catch (err) {
    logger.warn("PostHog server shutdown failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
