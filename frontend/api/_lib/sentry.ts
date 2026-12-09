/**
 * Server-side Sentry setup for SideBy Vercel Functions.
 * Only initializes when SENTRY_DSN is present.
 */

import * as Sentry from "@sentry/node";
import { scrubServerBreadcrumb, scrubServerEvent, scrubServerSpan } from "./sentry-scrub.js";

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
    // Never collect user IP, cookies, request headers, request/response bodies,
    // or URL query parameters (Sentry v11 replaces sendDefaultPii).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [] as Array<
        "incomingRequest" | "outgoingRequest" | "incomingResponse" | "outgoingResponse"
      >,
      urlQueryParams: false,
    },
    // Drops cookies, bodies, query strings, user agent, client IP and Vercel
    // geo headers, plus every bound query parameter (Drizzle "params:" tails,
    // extra/contexts `params`), across events, transactions, and streamed spans (M-1, M-2).
    beforeSend: serverBeforeSend,
    beforeSendSpan: scrubServerSpan,
    beforeBreadcrumb: scrubServerBreadcrumb,
  };
}

const PARAMS_TAIL = /\bparams:[\s\S]*$/i;
const BEARER_TOKEN = /\bbearer\s+[^\s"',]+/gi;
const SENSITIVE_HEADER_RE =
  /authorization|cookie|x-api-key|x-sideby-api-key|x-csrf-token|secret|token|x-forwarded-for|x-real-ip|cf-connecting-ip|x-vercel-ip/i;
const SENSITIVE_KEY_RE =
  /^(?:params|password|secret|token|cookie|cookies|authorization|api[-_]?key|x[-_]sideby[-_]api[-_]key|x[-_]csrf[-_]token|email|ip[-_]?address|user[-_]?agent|query[-_]?string)$/i;
const MAX_SCRUB_DEPTH = 6;

export function stripSensitiveText(text: string): string {
  const withoutParams = text.replace(PARAMS_TAIL, "");
  const trimmed =
    withoutParams.length === text.length ? text : withoutParams.trimEnd();
  return trimmed.replace(BEARER_TOKEN, "Bearer [REDACTED]");
}

function stripUrlQuery(value: string): string {
  return value.replace(/[?#][\s\S]*$/, "");
}

function scrubRecord(value: unknown, depth = 0): unknown {
  if (typeof value === "string") {
    return stripSensitiveText(value);
  }
  if (!value || typeof value !== "object" || depth >= MAX_SCRUB_DEPTH) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubRecord(item, depth + 1));
  }
  const obj = value as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(obj)) {
    if (SENSITIVE_KEY_RE.test(key) || SENSITIVE_HEADER_RE.test(key)) {
      continue;
    }
    const next = scrubRecord(entry, depth + 1);
    cleaned[key] =
      typeof next === "string" && /^(?:url|from|to|target)$/i.test(key)
        ? stripUrlQuery(next)
        : next;
  }
  return cleaned;
}

export function scrubServerSentryEvent<T extends Record<string, unknown>>(event: T): T {
  const mutable = event as Record<string, unknown>;

  if (typeof mutable.message === "string") {
    mutable.message = stripSensitiveText(mutable.message);
  }

  const req = mutable.request as Record<string, unknown> | undefined;
  if (req && typeof req === "object") {
    if (req.headers && typeof req.headers === "object") {
      const headers = req.headers as Record<string, unknown>;
      for (const key of Object.keys(headers)) {
        if (SENSITIVE_HEADER_RE.test(key)) {
          headers[key] = "[REDACTED]";
        }
      }
    }
    if (typeof req.url === "string") {
      req.url = stripUrlQuery(req.url);
    }
    delete req.cookies;
    delete req.query_string;
    delete req.data;
  }

  const user = mutable.user as Record<string, unknown> | undefined;
  if (user && typeof user === "object") {
    delete user.email;
    delete user.ip_address;
    delete user.username;
  }

  const exception = mutable.exception as
    | { values?: Array<{ value?: unknown }> }
    | undefined;
  if (exception?.values && Array.isArray(exception.values)) {
    for (const item of exception.values) {
      if (item && typeof item.value === "string") {
        item.value = stripSensitiveText(item.value);
      }
    }
  }

  if (Array.isArray(mutable.breadcrumbs)) {
    mutable.breadcrumbs = mutable.breadcrumbs.map((crumb) => {
      if (!crumb || typeof crumb !== "object") return crumb;
      const copy = { ...(crumb as Record<string, unknown>) };
      if (typeof copy.message === "string") {
        copy.message = stripSensitiveText(copy.message);
      }
      if (copy.data && typeof copy.data === "object") {
        copy.data = scrubRecord(copy.data, 0);
      }
      return copy;
    });
  }

  if (mutable.extra && typeof mutable.extra === "object") {
    mutable.extra = scrubRecord(mutable.extra, 0);
  }
  if (mutable.contexts && typeof mutable.contexts === "object") {
    mutable.contexts = scrubRecord(mutable.contexts, 0);
  }

  return event;
}

let initialized = false;

export function initServerSentry() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) {
    return;
  }
  if (initialized) {
    return;
  }
  initialized = true;

  // Vercel's function compiler narrows Sentry.init to BaseNodeOptions even
  // though the Node SDK accepts the standard DSN-bearing NodeOptions at runtime.
  Sentry.init(buildServerSentryOptions(dsn) as unknown as Parameters<typeof Sentry.init>[0]);
}

export { Sentry };
