/**
 * Frontend Sentry setup for SideBy.
 * Only initializes when SENTRY_DSN is present.
 */

import * as Sentry from "@sentry/react";
import { shouldDropRecoveredChunkError } from "@/lib/chunk-recovery";

const dsn = import.meta.env.VITE_SENTRY_DSN || import.meta.env.SENTRY_DSN;
const enableInDevelopment =
  import.meta.env.VITE_SENTRY_ENABLE_IN_DEVELOPMENT === "true";

export const shouldInitializeSentry = ({
  hasDsn,
  isProduction,
  developmentOptIn,
}: {
  hasDsn: boolean;
  isProduction: boolean;
  developmentOptIn: boolean;
}) => hasDsn && (isProduction || developmentOptIn);

const isLocalEvent = (event: Sentry.Event) => {
  const urls = [
    event.request?.url,
    ...(
      event.exception?.values?.flatMap((value) =>
        value.stacktrace?.frames?.map((frame) => frame.filename) ?? [],
      ) ?? []
    ),
  ].filter((value): value is string => Boolean(value));

  return urls.some((url) => {
    try {
      const hostname = new URL(url, "https://sideby.invalid").hostname;
      return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
    } catch {
      return false;
    }
  });
};

/** Removes `?query` and `#fragment` from a URL or path. */
const stripUrlQuery = (value: string) => value.replace(/[?#][\s\S]*$/, "");

type ClientScrubbableEvent = {
  request?: {
    url?: string;
    query_string?: unknown;
    cookies?: unknown;
    data?: unknown;
    headers?: Record<string, string>;
  };
  user?: Record<string, unknown>;
  transaction?: string;
  breadcrumbs?: Array<{ data?: Record<string, unknown> }>;
  spans?: Array<{ description?: string; data?: Record<string, unknown> }>;
  contexts?: { trace?: { data?: Record<string, unknown> } };
};

/**
 * Data keys holding URLs: navigation from/to, fetch/xhr url, and the LCP
 * resource URL web-vital spans attach (`browser.web_vital.` with span streaming).
 */
const URL_DATA_KEYS = ["url", "from", "to", "http.url", "url.full", "lcp.url", "browser.web_vital.lcp.url"];

/** Fetch spans and root traces retain raw URLs independently of breadcrumbs. */
function scrubClientUrlData(data?: Record<string, unknown>) {
  if (!data) return;
  for (const key of URL_DATA_KEYS) {
    if (typeof data[key] === "string") data[key] = stripUrlQuery(data[key] as string);
  }
  delete data["http.query"];
  delete data["http.fragment"];
  delete data["url.query"];
}

/**
 * Client privacy guard (M-2): no cookies, request bodies, query strings,
 * fragments or user IP in browser events. The browser user agent stays: it is
 * needed to triage browser-specific errors and Sentry stores it as
 * browser/OS context.
 */
export function scrubClientEvent<T>(event: T): T {
  const target = event as unknown as ClientScrubbableEvent;
  if (target.request) {
    delete target.request.cookies;
    delete target.request.data;
    delete target.request.query_string;
    if (typeof target.request.url === "string") target.request.url = stripUrlQuery(target.request.url);
    const headers = target.request.headers;
    if (headers) {
      for (const key of Object.keys(headers)) {
        if (/^cookie$/i.test(key)) delete headers[key];
        else if (/^referer$/i.test(key)) headers[key] = stripUrlQuery(headers[key]);
      }
    }
  }
  if (target.user) {
    delete target.user.ip_address;
    delete target.user.geo;
  }
  if (typeof target.transaction === "string") target.transaction = stripUrlQuery(target.transaction);
  for (const crumb of target.breadcrumbs ?? []) scrubClientBreadcrumb(crumb);
  for (const span of target.spans ?? []) {
    if (typeof span.description === "string") span.description = stripUrlQuery(span.description);
    scrubClientUrlData(span.data);
  }
  scrubClientUrlData(target.contexts?.trace?.data);
  return event;
}

export function scrubClientBreadcrumb<T extends { data?: Record<string, unknown> }>(breadcrumb: T): T {
  scrubClientUrlData(breadcrumb.data);
  return breadcrumb;
}

export function initSentry() {
  if (
    !shouldInitializeSentry({
      hasDsn: Boolean(dsn),
      isProduction: import.meta.env.PROD,
      developmentOptIn: enableInDevelopment,
    })
  ) {
    return;
  }

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE || "development",
    // Never infer the user IP or attach cookies/request bodies (M-2).
    sendDefaultPii: false,
    integrations: [
      Sentry.browserTracingIntegration(),
    ],
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
    // Replay bypasses beforeSend. Re-enable only with beforeAddRecordingEvent
    // URL query/fragment scrubbing, a privacy decision for replay_event.urls
    // (not covered by that hook), and recording/envelope regression tests.
    replaysSessionSampleRate: 0.0,
    replaysOnErrorSampleRate: 0.0,
    ignoreErrors: [
      /ResizeObserver loop limit exceeded/i,
      /ResizeObserver loop completed with undelivered notifications/i,
    ],
    denyUrls: [/^chrome-extension:/i, /^moz-extension:/i, /^safari-extension:/i],
    beforeSend(event, hint) {
      // Never mix localhost/dev activity into production issue feeds, even if
      // someone accidentally builds locally with production-mode variables.
      if (isLocalEvent(event)) return null;

      // A stale-deploy chunk/CSS error that already triggered the one-time
      // recovery reload is expected after a deploy, not a defect.
      if (shouldDropRecoveredChunkError(hint?.originalException)) return null;

      // No cookies, bodies, query strings or user IP leave the browser (M-2).
      return scrubClientEvent(event);
    },
    beforeSendTransaction(event) {
      return scrubClientEvent(event);
    },
    beforeBreadcrumb(breadcrumb) {
      return scrubClientBreadcrumb(breadcrumb);
    },
  });
}

export { Sentry };
