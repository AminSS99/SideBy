/**
 * SideBy service worker (vite-plugin-pwa injectManifest strategy).
 *
 * Caching policy (production-safe):
 * - App shell (index.html + hashed assets) is revisioned via workbox precache.
 * - /api/* requests are ALWAYS network-only. Comparison results must never be
 *   served from a cache, otherwise an offline page could display stale data
 *   as current.
 * - Static assets use stale-while-revalidate / cache-first with expirations.
 * - SPA navigations use fresh network HTML, with a precached offline fallback.
 *
 * Push: notifications are only shown for validated payloads carrying an
 * explicit type; clicking opens the deep-linked URL on the same origin and
 * tags it (?sbn=<id>) so the app can attribute the open. Action buttons,
 * haptics and the home-screen badge are progressive enhancements.
 */
/// <reference lib="webworker" />

import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst, NetworkOnly, StaleWhileRevalidate } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";
import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { clientsClaim } from "workbox-core";

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: ReadonlyArray<{ url: string; revision: string | null }>;
};

// ─── Push payload contract ──────────────────────────────────────────────────

const NOTIFICATION_TYPES = [
  "comparison.completed",
  "comparison.failed",
  "comparison.reminder",
  "price.alert",
  "engage.welcome",
  "engage.suggest",
  "engage.winback",
  "engage.discovery",
  "test",
] as const;

type NotificationType = (typeof NOTIFICATION_TYPES)[number];

interface SideByPushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  type: NotificationType;
  comparisonId?: string;
  /** Delivery-log id so the app can attribute the open. */
  nid?: string;
}

/**
 * Notification fields that the TypeScript DOM/worker libs omit but Chrome,
 * Edge, Firefox (Android) and Safari honour. Unsupported fields are ignored.
 */
interface RichNotificationOptions extends NotificationOptions {
  actions?: Array<{ action: string; title: string }>;
  renotify?: boolean;
  vibrate?: number[];
  timestamp?: number;
}

const ACTION_LABELS = {
  en: { open: "Open", compare: "Compare now", view: "View results", retry: "Retry", later: "Not now" },
  ru: { open: "Открыть", compare: "Сравнить", view: "Смотреть", retry: "Повторить", later: "Не сейчас" },
  az: { open: "Aç", compare: "Müqayisə et", view: "Bax", retry: "Yenidən", later: "İndi yox" },
} as const;

function actionLabels() {
  const lang = (self.navigator.language || "en").slice(0, 2).toLowerCase();
  return lang === "ru" || lang === "az" ? ACTION_LABELS[lang] : ACTION_LABELS.en;
}

function actionsFor(type: NotificationType): Array<{ action: string; title: string }> {
  const label = actionLabels();
  switch (type) {
    case "comparison.completed":
    case "comparison.reminder":
      return [{ action: "open", title: label.view }];
    case "comparison.failed":
      return [{ action: "open", title: label.retry }];
    case "engage.discovery":
      return [
        { action: "open", title: label.open },
        { action: "later", title: label.later },
      ];
    case "engage.welcome":
    case "engage.suggest":
    case "engage.winback":
      return [
        { action: "open", title: label.compare },
        { action: "later", title: label.later },
      ];
    default:
      return [];
  }
}

/** Gentle haptics: a double tap for results, a single tap for suggestions. */
const vibrationFor = (type: NotificationType): number[] =>
  type === "comparison.completed" || type === "comparison.failed" ? [80, 60, 80] : [60];

const isNotificationType = (value: unknown): value is NotificationType =>
  typeof value === "string" && (NOTIFICATION_TYPES as readonly string[]).includes(value);

/**
 * Defensive validation — the SW never trusts raw push JSON. Returns null for
 * anything that is not a well-formed SideBy payload pointing at this origin.
 */
function parseSideByPushPayload(raw: unknown): SideByPushPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<Record<keyof SideByPushPayload, unknown>>;

  if (typeof candidate.title !== "string" || candidate.title.trim().length === 0) return null;
  if (candidate.title.length > 200) return null;
  if (typeof candidate.body !== "string" || candidate.body.trim().length === 0) return null;
  if (candidate.body.length > 500) return null;
  if (!isNotificationType(candidate.type)) return null;
  if (typeof candidate.url !== "string" || candidate.url.length === 0) return null;

  // Only allow same-origin targets: relative paths or absolute URLs on this origin.
  try {
    const target = new URL(candidate.url, self.location.origin);
    if (target.origin !== self.location.origin) return null;
    if (target.protocol !== "https:" && target.protocol !== "http:") return null;
  } catch {
    return null;
  }

  const payload: SideByPushPayload = {
    title: candidate.title,
    body: candidate.body,
    url: candidate.url,
    type: candidate.type,
  };

  if (typeof candidate.tag === "string" && candidate.tag.length > 0 && candidate.tag.length <= 120) {
    payload.tag = candidate.tag;
  }
  if (typeof candidate.nid === "string" && /^[0-9a-f-]{36}$/i.test(candidate.nid)) {
    payload.nid = candidate.nid;
  }
  if (
    typeof candidate.comparisonId === "string" &&
    candidate.comparisonId.length > 0 &&
    candidate.comparisonId.length <= 64
  ) {
    payload.comparisonId = candidate.comparisonId;
  }

  return payload;
}

// ─── Precache + routing ─────────────────────────────────────────────────────

// Register navigations before precache routes, which can also match "/" via
// the directory index. An older worker must not mask a newer network document
// or turn Refresh into a reload of the same stale hashed assets.
registerRoute(
  new NavigationRoute(async (options) => {
    try {
      // Don't runtime-cache navigation responses (in particular redirects or
      // personalized HTML). Preserve real HTTP errors.
      return await fetch(options.request, { cache: "no-store" });
    } catch {
      return createHandlerBoundToURL("index.html")(options);
    }
  }, {
    denylist: [
      /^\/api(?:$|[/?])/,
      /^\/auth\/callback/,
      /^\/auth\/.*-callback/,
      /^\/webhooks(?:$|[/?])/,
    ],
  }),
);

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// ─── Runtime caching ────────────────────────────────────────────────────────

// API responses (both relative and cross-origin) are strictly network-only.
// Comparison results, user research, and mutations must NEVER be cached by the service worker.
registerRoute(
  ({ url }) => url.pathname.startsWith("/api/") || url.pathname === "/api",
  new NetworkOnly(),
);

// Same-origin static assets (hashed bundles, icons): serve from cache when
// available, refresh in the background.
registerRoute(
  ({ request, url }) =>
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/assets/") ||
      /\.(png|ico|svg|woff2?)$/.test(url.pathname)) &&
    request.method === "GET",
  new StaleWhileRevalidate({
    cacheName: "sideby-static-assets",
    plugins: [
      new ExpirationPlugin({ maxEntries: 120, purgeOnQuotaError: true }),
      new CacheableResponsePlugin({ statuses: [200] }),
    ],
  }),
);

// Cross-origin public images and font files (Google Fonts, static CDN assets):
// Cache-first with expiration. Exclude signed or authenticated asset URLs.
registerRoute(
  ({ request, url }) => {
    if (url.origin === self.location.origin) return false;
    if (request.method !== "GET") return false;
    if (
      url.searchParams.has("token") ||
      url.searchParams.has("signature") ||
      url.searchParams.has("sig") ||
      url.searchParams.has("auth")
    ) {
      return false;
    }
    const isFont = url.hostname.endsWith("fonts.gstatic.com") || /\.(woff2?)$/.test(url.pathname);
    const isPublicImage = /\.(png|jpe?g|webp|gif|svg)$/.test(url.pathname);
    return isFont || isPublicImage;
  },
  new CacheFirst({
    cacheName: "sideby-cross-origin-assets",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 60,
        maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
        purgeOnQuotaError: true,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);

// ─── Lifecycle ──────────────────────────────────────────────────────────────

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Remove caches left behind by the legacy hand-rolled service worker.
      const cacheKeys = await caches.keys();
      await Promise.all(
        cacheKeys
          .filter((key) => key.startsWith("sideby-cache-"))
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    void self.skipWaiting();
  }
});

// ─── Web Push ───────────────────────────────────────────────────────────────

self.addEventListener("push", (event) => {
  let rawPayload: unknown = null;
  try {
    rawPayload = event.data ? event.data.json() : null;
  } catch {
    rawPayload = null;
  }

  const payload = parseSideByPushPayload(rawPayload);
  if (!payload) {
    // Unknown or malformed payloads are dropped silently instead of showing
    // a broken notification.
    return;
  }

  const targetUrl = new URL(payload.url, self.location.origin).toString();

  event.waitUntil(
    (async () => {
      const options: RichNotificationOptions = {
        body: payload.body,
        icon: "/icon-192.png",
        // Android draws the badge as an alpha mask in the status bar, so it
        // must be a white silhouette on transparency.
        badge: "/notification-badge.png",
        tag: payload.tag ?? `sideby:${payload.type}`,
        // Same-tag replacements (completed → reminder) should still alert.
        renotify: true,
        vibrate: vibrationFor(payload.type),
        timestamp: Date.now(),
        actions: actionsFor(payload.type),
        data: {
          url: targetUrl,
          type: payload.type,
          comparisonId: payload.comparisonId ?? null,
          nid: payload.nid ?? null,
        },
      };
      await self.registration.showNotification(payload.title, options);

      // Open tabs catch up now instead of waiting for their next poll.
      const openWindows = await self.clients.matchAll({ type: "window" }).catch(() => []);
      for (const client of openWindows) client.postMessage({ type: "sideby:push-received" });

      // Home-screen badge (installed apps): number of notifications still waiting.
      try {
        const nav = self.navigator as Navigator & { setAppBadge?: (count?: number) => Promise<void> };
        if (nav.setAppBadge) {
          const waiting = await self.registration.getNotifications();
          await nav.setAppBadge(Math.max(1, waiting.length));
        }
      } catch {
        // Badging is cosmetic and unsupported on many platforms.
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  // "Not now" just dismisses; everything else opens the deep link.
  if (event.action === "later") return;

  const data = event.notification.data as { url?: unknown; nid?: unknown } | undefined;
  const base =
    typeof data?.url === "string" && data.url.length > 0
      ? data.url
      : "/app";

  // Tag the open so the signed-in app can attribute it (see lib/pwa/activity.ts).
  const target = (() => {
    if (typeof data?.nid !== "string" || data.nid.length === 0) return base;
    try {
      const url = new URL(base, self.location.origin);
      url.searchParams.set("sbn", data.nid);
      return url.toString();
    } catch {
      return base;
    }
  })();

  event.waitUntil(
    (async () => {
      try {
        const nav = self.navigator as Navigator & { clearAppBadge?: () => Promise<void> };
        await nav.clearAppBadge?.();
      } catch {
        // Cosmetic.
      }

      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      // Focus an existing window when possible; navigate it to the target so
      // the notification deep-link still lands on the right comparison.
      for (const client of windowClients) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client && client.url !== target) {
            try {
              await client.navigate(target);
            } catch {
              await self.clients.openWindow(target);
            }
          }
          return;
        }
      }

      await self.clients.openWindow(target);
    })(),
  );
});

// When the push service drops or rotates a subscription, create the
// replacement right away (no prompt is shown: permission is already granted),
// then tell open clients to register it. With no client open, the next launch
// does that from `syncPushSubscription`.
self.addEventListener("pushsubscriptionchange", (event) => {
  const change = event as ExtendableEvent & {
    oldSubscription?: PushSubscription | null;
    newSubscription?: PushSubscription | null;
  };
  change.waitUntil(
    (async () => {
      const options = change.oldSubscription?.options;
      if (!change.newSubscription && options?.applicationServerKey) {
        await self.registration.pushManager
          .subscribe({ userVisibleOnly: true, applicationServerKey: options.applicationServerKey })
          .catch(() => undefined);
      }
      const windowClients = await self.clients.matchAll({ type: "window" });
      await Promise.all(
        windowClients.map((client) =>
          client.postMessage({ type: "push-subscription-changed" }),
        ),
      );
    })(),
  );
});

export {};
