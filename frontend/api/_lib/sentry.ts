/**
 * Server-side Sentry setup for SideBy Vercel Functions.
 * Only initializes when SENTRY_DSN is present.
 */

import * as Sentry from "@sentry/node";
import { scrubServerBreadcrumb, scrubServerEvent } from "./sentry-scrub.js";

/** Server `beforeSend`: requester identity and bound query params never leave the function. */
export function serverBeforeSend<T>(event: T): T {
  return scrubServerEvent(event);
}

/**
 * The options production uses (exported so tests drive the real SDK pipeline
 * with exactly this configuration).
 */
export function buildServerSentryOptions(dsn: string) {
  return {
    dsn,
    environment: process.env.NODE_ENV || "development",
    tracesSampleRate: process.env.VERCEL === "1" ? 0.1 : 1.0,
    // Never attach cookies, IPs or request bodies by default (M-2). The
    // scrubber below enforces it regardless of SDK defaults.
    sendDefaultPii: false,
    // Drops cookies, bodies, query strings, user agent, client IP and Vercel
    // geo headers, plus every bound query parameter (Drizzle "params:" tails,
    // extra/contexts `params`), so no route can leak PII (M-1, M-2).
    beforeSend: serverBeforeSend,
    beforeSendTransaction: serverBeforeSend,
    beforeBreadcrumb: scrubServerBreadcrumb,
  };
}

export function initServerSentry() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) {
    return;
  }

  // Vercel's function compiler narrows Sentry.init to BaseNodeOptions even
  // though the Node SDK accepts the standard DSN-bearing NodeOptions at runtime.
  Sentry.init(buildServerSentryOptions(dsn) as unknown as Parameters<typeof Sentry.init>[0]);
}

export { Sentry };
