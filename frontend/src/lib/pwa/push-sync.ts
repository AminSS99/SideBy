/**
 * Device-level Web Push helpers shared by the Settings screen, the installed
 * app prompt, and background re-sync.
 *
 * Platform rules this module encodes:
 * - Android (Chrome, Edge, Samsung Internet, Firefox): push works in the
 *   browser and in the installed app.
 * - iOS / iPadOS: push only exists inside an app added to the Home Screen
 *   (iOS 16.4+). Safari tabs never expose PushManager, so the right guidance
 *   there is "install first", not "use another browser".
 *
 * Consent is tracked per account on this device ("on" / "off"), so a user who
 * turned notifications off is never silently re-subscribed, and a different
 * account on a shared device is asked rather than inheriting the permission.
 */
import { apiFetch } from "@/lib/api";
import { buildApiUrl, envConfig } from "@/config/env";
import { sendActivityHeartbeat } from "@/lib/pwa/activity";

// ─── Platform detection ─────────────────────────────────────────────────────

export function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return (
    iosStandalone ||
    !!window.matchMedia?.("(display-mode: standalone)").matches ||
    !!window.matchMedia?.("(display-mode: fullscreen)").matches ||
    !!window.matchMedia?.("(display-mode: minimal-ui)").matches
  );
}

export function isIosDevice(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  return (
    /iPhone|iPad|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1)
  );
}

/**
 * Feature detection. Notifications require: secure context, service worker,
 * PushManager and the Notification API.
 */
export function detectPushSupport(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window &&
    window.isSecureContext
  );
}

export type PushAvailability =
  | "supported"
  /** iOS Safari tab: must Add to Home Screen and open from there. */
  | "ios-needs-install"
  /** Installed on iOS but the OS predates Web Push (iOS < 16.4). */
  | "ios-needs-update"
  | "unsupported";

export function getPushAvailability(): PushAvailability {
  if (detectPushSupport()) return "supported";
  if (isIosDevice()) return isStandaloneDisplay() ? "ios-needs-update" : "ios-needs-install";
  return "unsupported";
}

// ─── Per-account consent on this device ─────────────────────────────────────

const DEVICE_PREFS_KEY = "sideby.push.devicePrefs.v1";
const PROMPT_DISMISSED_KEY = "sideby.push.promptDismissedAt";
/** After "Not now", the installed-app prompt stays quiet for two weeks. */
export const PROMPT_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

export type DevicePushPref = "on" | "off";

function readPrefs(): Record<string, DevicePushPref> {
  try {
    const raw = window.localStorage.getItem(DEVICE_PREFS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const prefs: Record<string, DevicePushPref> = {};
    for (const [userId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === "on" || value === "off") prefs[userId] = value;
    }
    return prefs;
  } catch {
    return {};
  }
}

export function getDevicePushPref(userId: string | null | undefined): DevicePushPref | null {
  if (!userId || typeof window === "undefined") return null;
  return readPrefs()[userId] ?? null;
}

export function setDevicePushPref(userId: string | null | undefined, pref: DevicePushPref): void {
  if (!userId || typeof window === "undefined") return;
  try {
    const prefs = readPrefs();
    prefs[userId] = pref;
    window.localStorage.setItem(DEVICE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage blocked: consent simply isn't remembered; nothing breaks.
  }
}

export function isPromptSnoozed(now = Date.now()): boolean {
  try {
    const raw = window.localStorage.getItem(PROMPT_DISMISSED_KEY);
    const at = raw ? Number(raw) : NaN;
    return Number.isFinite(at) && now - at < PROMPT_SNOOZE_MS;
  } catch {
    return false;
  }
}

export function snoozePrompt(now = Date.now()): void {
  try {
    window.localStorage.setItem(PROMPT_DISMISSED_KEY, String(now));
  } catch {
    // ignore
  }
}

// ─── Subscription plumbing ──────────────────────────────────────────────────

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getServiceWorkerRegistration(
  timeoutMs = 10_000,
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    // The SW may still be installing on the very first launch.
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

export async function getCurrentSubscription(): Promise<PushSubscription | null> {
  const registration = await getServiceWorkerRegistration();
  if (!registration) return null;
  try {
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export interface NativeAppleDevice {
  id: string;
  environment: string;
  bundleId: string;
  locale: string | null;
  timezone: string | null;
  showContent: boolean;
  tokenHint: string;
  updatedAt: string;
}

export interface PushServerStatus {
  configured: boolean;
  apnsConfigured?: boolean;
  publicVapidKey: string | null;
  devices: Array<{ endpoint: string }>;
  nativeDevices?: NativeAppleDevice[];
  totalDeviceCount?: number;
}

export async function fetchPushStatus(): Promise<PushServerStatus | null> {
  try {
    const response = await apiFetch(buildApiUrl("/api/push/status"));
    if (!response.ok) return null;
    return (await response.json()) as PushServerStatus;
  } catch {
    return null;
  }
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return true; // Browser didn't expose it; assume it matches.
  const left = new Uint8Array(a);
  if (left.length !== b.length) return false;
  for (let i = 0; i < left.length; i += 1) if (left[i] !== b[i]) return false;
  return true;
}

/**
 * Returns a browser subscription bound to the current VAPID key, creating
 * one when needed. A subscription made with an older key is replaced,
 * otherwise the push service would reject every message we send to it.
 */
async function ensureBrowserSubscription(
  registration: ServiceWorkerRegistration,
  vapidKey: string,
): Promise<PushSubscription> {
  const applicationServerKey = urlBase64ToUint8Array(vapidKey);
  const existing = await registration.pushManager.getSubscription();
  if (existing && sameKey(existing.options?.applicationServerKey, applicationServerKey)) {
    return existing;
  }
  if (existing) await existing.unsubscribe().catch(() => undefined);
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey,
  });
}

async function registerOnServer(subscription: PushSubscription): Promise<void> {
  const response = await apiFetch(buildApiUrl("/api/push/subscribe"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(payload.error || "Unable to register this device.");
  }
}

async function resolveVapidKey(status?: PushServerStatus | null): Promise<string | null> {
  // The server signs every message, so its key is the one that matters. A
  // build-time key that drifted from it would subscribe this device to
  // notifications the push service then rejects. It is only the fallback.
  const resolved = status === undefined ? await fetchPushStatus() : status;
  if (resolved?.configured && resolved.publicVapidKey) return resolved.publicVapidKey;
  if (resolved && !resolved.configured) return null;
  return envConfig.vapidPublicKey || null;
}

export type EnablePushFailure =
  | "unsupported"
  | "denied"
  | "dismissed"
  | "not-configured"
  | "no-service-worker"
  | "server";

/** Flat shape: the project compiles without strictNullChecks, so unions on `ok` don't narrow. */
export interface EnablePushResult {
  ok: boolean;
  endpoint?: string;
  reason?: EnablePushFailure;
  message?: string;
}

/**
 * Explicit user intent only. Must be called straight from a tap/click:
 * iOS rejects permission requests that are not tied to a user gesture, so
 * `requestPermission` is the first awaited call.
 */
export async function enablePushOnThisDevice(userId: string | null | undefined): Promise<EnablePushResult> {
  const availability = getPushAvailability();
  if (availability === "ios-needs-install") {
    return {
      ok: false,
      reason: "unsupported",
      message: "On iPhone and iPad, add SideBy to your Home Screen and open it from there to enable notifications.",
    };
  }
  if (availability !== "supported") {
    return { ok: false, reason: "unsupported", message: "This browser does not support push notifications." };
  }

  const permission = await Notification.requestPermission();
  if (permission === "denied") {
    return {
      ok: false,
      reason: "denied",
      message: isIosDevice()
        ? "Notifications are blocked. Open iOS Settings → Notifications → SideBy and allow notifications."
        : "Notifications are blocked for this site. Allow them in your browser or app settings, then try again.",
    };
  }
  if (permission !== "granted") {
    return { ok: false, reason: "dismissed", message: "Notification permission was not granted." };
  }

  const vapidKey = await resolveVapidKey();
  if (!vapidKey) {
    return { ok: false, reason: "not-configured", message: "Notifications aren't available yet. Try again later." };
  }

  const registration = await getServiceWorkerRegistration();
  if (!registration) {
    return { ok: false, reason: "no-service-worker", message: "The app is still starting. Try again in a moment." };
  }

  try {
    const subscription = await ensureBrowserSubscription(registration, vapidKey);
    await registerOnServer(subscription);
    setDevicePushPref(userId, "on");
    // Teach the server this person's timezone and language so the first
    // suggestion lands at a sensible local time. Never blocks enabling.
    void sendActivityHeartbeat({ force: true });
    return { ok: true, endpoint: subscription.endpoint };
  } catch (error) {
    return {
      ok: false,
      reason: "server",
      message: error instanceof Error ? error.message : "Unable to enable notifications.",
    };
  }
}

export type SyncResult = "synced" | "skipped" | "failed";

/**
 * Silent, prompt-free re-registration. Runs at app start, after sign-in and
 * when the browser rotates the subscription (`pushsubscriptionchange`).
 *
 * Only acts when permission is already granted and this account has not
 * turned notifications off here. A subscription that pre-dates consent
 * tracking is adopted as "on" (it was created by an explicit Enable).
 */
export async function syncPushSubscription(userId: string | null | undefined): Promise<SyncResult> {
  if (!userId || !detectPushSupport()) return "skipped";
  if (Notification.permission !== "granted") return "skipped";

  const pref = getDevicePushPref(userId);
  if (pref === "off") return "skipped";

  const registration = await getServiceWorkerRegistration();
  if (!registration) return "skipped";

  const existing = await registration.pushManager.getSubscription().catch(() => null);
  if (pref !== "on" && !existing) return "skipped";

  const status = await fetchPushStatus();
  const vapidKey = await resolveVapidKey(status);
  if (!vapidKey) return "skipped";

  try {
    const subscription = await ensureBrowserSubscription(registration, vapidKey);
    const alreadyRegistered = !!status?.devices?.some((device) => device.endpoint === subscription.endpoint);
    if (!alreadyRegistered) await registerOnServer(subscription);
    setDevicePushPref(userId, "on");
    return "synced";
  } catch {
    return "failed";
  }
}
