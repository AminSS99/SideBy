/**
 * Frontend Sentry setup for SideBy.
 * Only initializes when SENTRY_DSN is present.
 */

import * as Sentry from "@sentry/react";
import { shouldDropRecoveredChunkError } from "@/lib/chunk-recovery";

declare const __SENTRY_RELEASE__: string;
const release = typeof __SENTRY_RELEASE__ === "string" ? __SENTRY_RELEASE__ || undefined : undefined;
let initialized = false;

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

const SENSITIVE_QUERY_PARAM_RE =
  /token|key|secret|password|auth|code|session|email|ticket/i;
const SENSITIVE_EXTRA_KEY_RE =
  /^(?:token|secret|password|authorization|cookie|x[-_]sideby[-_]api[-_]key|x[-_]csrf[-_]token|email|ip[-_]?address)$/i;

function scrubClientUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl, "https://sideby.invalid");
    url.searchParams.forEach((_, key) => {
      if (SENSITIVE_QUERY_PARAM_RE.test(key)) {
        url.searchParams.set(key, "[REDACTED]");
      }
    });
    return rawUrl.startsWith("/") ? `${url.pathname}${url.search}${url.hash}` : url.toString();
  } catch {
    return rawUrl;
  }
}

export function scrubClientSentryEvent<T extends Sentry.Event>(event: T): T | null {
  if (isLocalEvent(event)) return null;

  if (event.request?.url) {
    event.request.url = scrubClientUrl(event.request.url);
  }
  if (event.request?.headers) {
    for (const key of Object.keys(event.request.headers)) {
      if (SENSITIVE_EXTRA_KEY_RE.test(key)) {
        event.request.headers[key] = "[REDACTED]";
      }
    }
  }

  if (event.user) {
    delete event.user.email;
    delete event.user.ip_address;
    delete event.user.username;
  }

  if (Array.isArray(event.breadcrumbs)) {
    event.breadcrumbs = event.breadcrumbs.map((crumb) => {
      if (!crumb?.data) return crumb;
      const data = { ...crumb.data };
      for (const urlKey of ["url", "from", "to"] as const) {
        if (typeof data[urlKey] === "string") {
          data[urlKey] = scrubClientUrl(data[urlKey]);
        }
      }
      return { ...crumb, data };
    });
  }

  if (event.extra) {
    const nextExtra: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(event.extra)) {
      if (!SENSITIVE_EXTRA_KEY_RE.test(key)) {
        nextExtra[key] = value;
      }
    }
    event.extra = nextExtra;
  }

  return event;
}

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
    if (typeof data[key] === "string") {
      data[key] = stripUrlQuery(data[key] as string);
    } else if (data[key] && typeof data[key] === "object" && "value" in (data[key] as object)) {
      const attr = data[key] as { value?: unknown };
      if (typeof attr.value === "string") attr.value = stripUrlQuery(attr.value);
    }
  }
  delete data["http.query"];
  delete data["http.fragment"];
  delete data["url.query"];
  delete data["url.fragment"];
  delete data["http.request.header.cookie"];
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

/** Strips query strings, fragments, and cookie attributes from Sentry v11 streamed spans. */
export function scrubClientStreamedSpan<
  T extends { name?: string; attributes?: Record<string, unknown> },
>(span: T): T {
  if (typeof span.name === "string") span.name = stripUrlQuery(span.name);
  if (span.attributes) scrubClientUrlData(span.attributes);
  return span;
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
  if (initialized) {
    return;
  }
  initialized = true;

  Sentry.init({
    dsn,
    release,
    environment: import.meta.env.MODE || "development",
    // Never infer the user IP or attach cookies, headers, bodies, or query params (M-2).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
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

      // Apply both sensitive-header/extra key filtering and query/cookie scrubbing (M-2).
      const pre = scrubClientSentryEvent(event);
      return pre ? scrubClientEvent(pre) : null;
    },
    beforeSendSpan(span) {
      return scrubClientStreamedSpan(span);
    },
    beforeBreadcrumb(breadcrumb) {
      return scrubClientBreadcrumb(breadcrumb);
    },
  });
}

export function captureFrontendException(
  error: unknown,
  context?: Parameters<typeof Sentry.captureException>[1],
) {
  if (!initialized) {
    return;
  }
  Sentry.captureException(error, context);
}

export { Sentry };
