/**
 * App activity heartbeat + notification-open attribution.
 *
 * The server only nudges people who have actually been away, and learns the
 * hour of day each person responds at. Both depend on two signals from here:
 *
 *  - a throttled "I'm using SideBy" ping (with timezone and language), and
 *  - the id of the notification the user tapped to open the app. The service
 *    worker appends `?sbn=<id>` to the deep link; it is captured before the
 *    router mounts (pages rewrite their own query strings) and sent once the
 *    user is signed in.
 */
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { safeSessionGet, safeSessionRemove, safeSessionSet } from "@/lib/safe-storage";

const PENDING_OPEN_KEY = "sideby.push.pendingOpen";
const LAST_BEAT_KEY = "sideby.push.lastBeat";
const LANG_KEY = "sideby.lang";
export const HEARTBEAT_INTERVAL_MS = 20 * 60 * 1000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Call once before React renders: stash and strip `?sbn=` from the URL. */
export function capturePendingNotificationOpen(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    const id = url.searchParams.get("sbn");
    if (id === null) return;
    if (UUID_RE.test(id)) safeSessionSet(PENDING_OPEN_KEY, id);
    url.searchParams.delete("sbn");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Attribution is best-effort.
  }
}

function readBeatTime(): number {
  try {
    return Number(window.localStorage.getItem(LAST_BEAT_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeBeatTime(value: number): void {
  try {
    window.localStorage.setItem(LAST_BEAT_KEY, String(value));
  } catch {
    // Storage blocked: the server throttles too.
  }
}

function currentLocale(): string {
  try {
    return window.localStorage.getItem(LANG_KEY) || navigator.language || "en";
  } catch {
    return navigator.language || "en";
  }
}

function currentTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/** Clears the home-screen badge the service worker sets on push (installed apps only). */
export function clearAppBadge(): void {
  try {
    const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
    void nav.clearAppBadge?.().catch(() => undefined);
  } catch {
    // Unsupported.
  }
}

/**
 * Tells the server this person is using SideBy. Throttled to once per
 * 20 minutes unless a notification open is waiting or `force` is set
 * (right after enabling notifications, so the server learns the timezone).
 */
export async function sendActivityHeartbeat(options: { force?: boolean } = {}): Promise<boolean> {
  if (typeof window === "undefined") return false;
  clearAppBadge();

  const pendingOpen = safeSessionGet(PENDING_OPEN_KEY);
  const due = Date.now() - readBeatTime() >= HEARTBEAT_INTERVAL_MS;
  if (!options.force && !pendingOpen && !due) return false;

  try {
    const response = await apiFetch(buildApiUrl("/api/push/activity"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        timezone: currentTimeZone(),
        locale: currentLocale(),
        ...(pendingOpen ? { openedNotificationId: pendingOpen } : {}),
      }),
    });
    if (!response.ok) return false;
    writeBeatTime(Date.now());
    if (pendingOpen) safeSessionRemove(PENDING_OPEN_KEY);
    return true;
  } catch {
    return false;
  }
}
