import type { PostHog } from "posthog-js";

let posthog: PostHog | null = null;
let sdkPromise: Promise<PostHog> | null = null;
let capturingAllowed = false;

const POSTHOG_KEY =
  import.meta.env.VITE_POSTHOG_KEY || import.meta.env.NEXT_PUBLIC_POSTHOG_KEY;
const RAW_POSTHOG_HOST =
  import.meta.env.VITE_POSTHOG_HOST ||
  import.meta.env.NEXT_PUBLIC_POSTHOG_HOST;
const POSTHOG_HOST = RAW_POSTHOG_HOST ? RAW_POSTHOG_HOST.trim().replace(/\/+$/, "") : "";

let initialized = false;
let pendingIdentity: { userId: string; traits?: Record<string, unknown> } | null = null;

function isAllowedProductionHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  if (normalized === "sideby.ink" || normalized === "www.sideby.ink") return true;

  const configuredUrl = import.meta.env.VITE_APP_URL;
  if (!configuredUrl) return false;
  try {
    const parsedHost = new URL(configuredUrl).hostname.toLowerCase();
    if (!parsedHost || parsedHost === "localhost" || parsedHost === "127.0.0.1" || parsedHost.endsWith(".vercel.app")) {
      return false;
    }
    return normalized === parsedHost;
  } catch {
    return false;
  }
}

function resolveUiHost(apiHost: string): string | undefined {
  if (apiHost.includes("eu.")) return "https://eu.posthog.com";
  if (apiHost.includes("us.")) return "https://us.posthog.com";
  return undefined;
}

export async function initPostHog(): Promise<void> {
  if (
    typeof window === "undefined" ||
    !POSTHOG_KEY ||
    !POSTHOG_HOST ||
    !import.meta.env.PROD ||
    !isAllowedProductionHost(window.location.hostname)
  ) {
    return;
  }

  capturingAllowed = true;
  if (!posthog) {
    try {
      sdkPromise ??= import("posthog-js").then((module) => module.default);
      posthog = await sdkPromise;
    } catch {
      sdkPromise = null;
      return;
    }
  }
  // Consent can be withdrawn while the SDK chunk is in flight.
  if (!capturingAllowed) return;

  if (initialized) {
    try {
      posthog.opt_in_capturing();
      if (pendingIdentity) posthog.identify(pendingIdentity.userId, pendingIdentity.traits ?? {});
      posthog.capture("$pageview");
    } catch {
      // Analytics must never interrupt UI rendering.
    }
    return;
  }

  try {
    posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      ui_host: resolveUiHost(POSTHOG_HOST),
      defaults: "2025-05-24", // SPA-aware pageviews (history_change)
      person_profiles: "identified_only",
      loaded: (ph) => {
        if (import.meta.env.DEV) {
          ph.opt_out_capturing();
        }
      },
      capture_pageview: "history_change",
      capture_pageleave: true,
      // Everything below only runs after the visitor accepted analytics in the
      // cookie banner (initPostHog is consent-gated, Global Privacy Control wins).
      autocapture: true, // clicks/submits only; input values are never captured
      capture_dead_clicks: true,
      capture_heatmaps: true,
      capture_exceptions: true,
      capture_performance: true, // web vitals + network timing
      respect_dnt: true,
      session_recording: {
        maskAllInputs: true, // typed comparisons, emails, passwords never leave the browser
        maskTextSelector: "[data-ph-mask]",
      },
    });
    initialized = true;
    const wasPreviouslyOptedOut =
      typeof (posthog as PostHog & { has_opted_out_capturing?: () => boolean })
        .has_opted_out_capturing === "function"
        ? Boolean(
            (posthog as PostHog & { has_opted_out_capturing: () => boolean }).has_opted_out_capturing(),
          )
        : false;
    posthog.opt_in_capturing();
    if (pendingIdentity) {
      posthog.identify(pendingIdentity.userId, pendingIdentity.traits ?? {});
    }
    if (wasPreviouslyOptedOut) {
      posthog.capture("$pageview");
    }
  } catch {
    initialized = false;
  }
}

export function disablePostHog() {
  capturingAllowed = false;
  if (!POSTHOG_KEY || !initialized || !posthog) return;
  try {
    posthog.opt_out_capturing();
    posthog.reset();
  } catch {
    // Ignore storage/privacy-mode errors.
  }
}

export function captureEvent(
  event: string,
  properties?: Record<string, unknown>,
) {
  if (!POSTHOG_KEY || !initialized || !capturingAllowed || !posthog) return;
  try {
    posthog.capture(event, properties ?? {});
  } catch {
    // Non-critical telemetry must never throw.
  }
}

export function identifyUser(userId: string, traits?: Record<string, unknown>) {
  pendingIdentity = { userId, traits };
  if (!POSTHOG_KEY || !initialized || !capturingAllowed || !posthog) return;
  try {
    posthog.identify(userId, traits ?? {});
  } catch {
    // Non-critical telemetry must never throw.
  }
}

export function resetPostHog() {
  pendingIdentity = null;
  if (!POSTHOG_KEY || !initialized || !posthog) return;
  try {
    posthog.reset();
  } catch {
    // Ignore storage/privacy-mode errors.
  }
}
