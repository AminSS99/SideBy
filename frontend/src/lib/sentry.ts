/**
 * Frontend Sentry setup for SideBy.
 * Only initializes when SENTRY_DSN is present.
 */

import * as Sentry from "@sentry/react";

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
  // Never mix localhost/dev activity into production issue feeds, even if
  // someone accidentally builds locally with production-mode variables.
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
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({
        maskAllText: true,
        blockAllMedia: true,
      }),
    ],
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
    replaysSessionSampleRate: 0.0,
    replaysOnErrorSampleRate: 1.0,
    ignoreErrors: [
      /ResizeObserver loop limit exceeded/i,
      /ResizeObserver loop completed with undelivered notifications/i,
    ],
    denyUrls: [/^chrome-extension:/i, /^moz-extension:/i, /^safari-extension:/i],
    beforeSend(event) {
      return scrubClientSentryEvent(event);
    },
    beforeSendTransaction(event) {
      return scrubClientSentryEvent(event);
    },
  });
}

export { Sentry };
