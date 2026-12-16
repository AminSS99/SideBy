/**
 * SideBy native iOS push (APNs, token-based auth).
 *
 * - Credentials (.p8 key) stay server-side in env vars; the app only uploads
 *   opaque device / Live Activity tokens.
 * - Everything is a no-op until APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY and
 *   APNS_BUNDLE_ID are configured, so deploying this changes nothing by itself.
 * - Alerts are only sent for terminal comparison states (same rule as Web Push).
 *   Live Activity updates are sent on server milestone changes, never invented.
 * - Silent `background` pushes (`content-available: 1`) nudge iOS to pull the
 *   latest cross-device delta without showing a notification banner.
 */
import { createSign } from "node:crypto";
import { connect, type ClientHttp2Session } from "node:http2";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { DbClient } from "../../src/db/index.js";
import { apnsDevices, apnsLiveActivities, pushEngagementState } from "../../src/db/schema.js";
import { logger } from "./log.js";
import type { PushPayload } from "./push.js";

// ─── Configuration ──────────────────────────────────────────────────────────

export interface ApnsConfig {
  keyId: string;
  teamId: string;
  privateKey: string;
  bundleId: string;
}

export function readApnsConfig(env: NodeJS.ProcessEnv = process.env): ApnsConfig | null {
  const keyId = env.APNS_KEY_ID?.trim() ?? "";
  const teamId = env.APNS_TEAM_ID?.trim() ?? "";
  // Vercel env vars often store PEM newlines escaped.
  const privateKey = (env.APNS_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim();
  const bundleId = env.APNS_BUNDLE_ID?.trim() ?? "";
  if (!keyId || !teamId || !privateKey || !bundleId) return null;
  return { keyId, teamId, privateKey, bundleId };
}

export const isApnsConfigured = (): boolean => readApnsConfig() !== null;

export type ApnsEnvironment = "development" | "production";

export const apnsHost = (environment: ApnsEnvironment) =>
  environment === "production" ? "https://api.push.apple.com" : "https://api.sandbox.push.apple.com";

// ─── Provider token (ES256 JWT, reused for 50 minutes) ──────────────────────

const base64url = (input: Buffer | string) =>
  (typeof input === "string" ? Buffer.from(input, "utf8") : input).toString("base64url");

let cachedToken: { value: string; issuedAt: number; keyId: string } | null = null;

export function providerToken(config: ApnsConfig, now: number = Date.now()): string {
  // Apple rejects tokens older than 60 min and throttles refreshes under 20 min.
  if (cachedToken && cachedToken.keyId === config.keyId && now - cachedToken.issuedAt < 50 * 60 * 1000) {
    return cachedToken.value;
  }
  const header = base64url(JSON.stringify({ alg: "ES256", kid: config.keyId }));
  const claims = base64url(JSON.stringify({ iss: config.teamId, iat: Math.floor(now / 1000) }));
  const signer = createSign("SHA256");
  signer.update(`${header}.${claims}`);
  const signature = signer.sign({ key: config.privateKey, dsaEncoding: "ieee-p1363" });
  const value = `${header}.${claims}.${base64url(signature)}`;
  cachedToken = { value, issuedAt: now, keyId: config.keyId };
  return value;
}

export function resetApnsTokenCacheForTests() {
  cachedToken = null;
}

// ─── Payload builders (pure, unit-tested) ───────────────────────────────────

const APP_SCHEME_PATH = (comparisonId: string) => `sideby://comparison/${comparisonId}`;

/** Alert payload. Without `showContent` the query never leaves the server. */
export function buildApnsAlert(payload: PushPayload, showContent: boolean) {
  const generic = payload.type === "comparison.failed"
    ? { title: "Research needs attention", body: "A comparison couldn't finish. Open SideBy to retry." }
    : { title: "Research complete", body: "Your comparison is ready to review." };
  const text = showContent ? { title: payload.title, body: payload.body } : generic;
  const category = payload.type === "comparison.failed" ? "COMPARISON_FAILED"
    : payload.type === "price.alert" ? "PRICE_CHANGE"
    : payload.type === "comparison.completed" ? "COMPARISON_READY"
    : "SUGGESTION";
  return {
    aps: {
      alert: text,
      sound: "default",
      category,
      "thread-id": payload.comparisonId ? `comparison:${payload.comparisonId}` : "sideby",
      "interruption-level": payload.type.startsWith("engage.") ? "passive" : "active",
    },
    type: payload.type,
    comparisonId: payload.comparisonId ?? null,
    link: payload.comparisonId ? APP_SCHEME_PATH(payload.comparisonId) : null,
    path: payload.url,
    nid: payload.nid ?? null,
  };
}

export type JobStatus = "queued" | "running" | "completed" | "failed";

/**
 * Live Activity update. Field names match the app's
 * `ResearchActivityAttributes.ContentState` (Codable, dates as seconds since 2001).
 */
export function buildLiveActivityPayload(params: {
  status: JobStatus;
  progress: number;
  sourcesFound?: number | null;
  factsExtracted?: number | null;
  now?: number;
}) {
  const now = params.now ?? Date.now();
  const timestamp = Math.floor(now / 1000);
  const terminal = params.status === "completed" || params.status === "failed";
  return {
    aps: {
      timestamp,
      event: terminal ? "end" : "update",
      "content-state": {
        progress: Math.max(0, Math.min(100, Math.round(params.progress))),
        status: params.status,
        sourcesFound: params.sourcesFound ?? null,
        factsExtracted: params.factsExtracted ?? null,
        // The headline is filled on device from the authoritative result; the
        // server never pushes comparison content to the Lock Screen.
        headline: null,
        updatedAt: timestamp - 978_307_200, // Swift Date default: seconds since 2001-01-01
      },
      ...(terminal ? { "dismissal-date": timestamp + 30 * 60 } : { "stale-date": timestamp + 10 * 60 }),
    },
  };
}

/**
 * Silent background sync payload. Never carries user comparison text; only
 * wakes iOS to call `/api/sync/events` and pull authoritative state.
 */
export function buildSilentSyncPayload(params: { reason: string; comparisonId?: string | null }) {
  return {
    aps: {
      "content-available": 1,
    },
    type: "sync",
    reason: params.reason,
    comparisonId: params.comparisonId ?? null,
  };
}

// ─── Input validation ───────────────────────────────────────────────────────

const HEX_TOKEN = /^[0-9a-f]{64,200}$/i;

export const DeviceRegistrationSchema = z.object({
  token: z.string().regex(HEX_TOKEN),
  environment: z.enum(["development", "production"]),
  bundleId: z.string().min(3).max(200).regex(/^[A-Za-z0-9.-]+$/),
  locale: z.string().max(35).optional(),
  timezone: z.string().max(64).optional(),
  showContent: z.boolean().optional(),
});

export const DeviceRemovalSchema = z.union([
  z.object({ token: z.string().regex(HEX_TOKEN) }),
  z.object({ deviceId: z.string().uuid() }),
]);

export const LiveActivityRegistrationSchema = z.object({
  comparisonId: z.string().uuid(),
  pushToken: z.string().regex(HEX_TOKEN),
  environment: z.enum(["development", "production"]),
});

// ─── Storage ────────────────────────────────────────────────────────────────

export interface SanitizedAppleDevice {
  id: string;
  environment: string;
  bundleId: string;
  locale: string | null;
  timezone: string | null;
  showContent: boolean;
  tokenHint: string;
  updatedAt: string;
}

export async function listUserAppleDevices(db: DbClient, userId: string): Promise<SanitizedAppleDevice[]> {
  try {
    const rows = await db
      .select({
        id: apnsDevices.id,
        environment: apnsDevices.environment,
        bundleId: apnsDevices.bundleId,
        locale: apnsDevices.locale,
        timezone: apnsDevices.timezone,
        showContent: apnsDevices.showContent,
        token: apnsDevices.token,
        updatedAt: apnsDevices.updatedAt,
      })
      .from(apnsDevices)
      .where(eq(apnsDevices.clerkUserId, userId))
      .orderBy(desc(apnsDevices.updatedAt));

    return rows.map((row) => ({
      id: row.id,
      environment: row.environment,
      bundleId: row.bundleId,
      locale: row.locale,
      timezone: row.timezone,
      showContent: row.showContent,
      // Never return the full device token to the browser.
      tokenHint: row.token.slice(-6),
      updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : new Date().toISOString(),
    }));
  } catch {
    // Graceful fallback before migration 024 is applied.
    return [];
  }
}

export async function upsertDevice(db: DbClient, userId: string, input: z.infer<typeof DeviceRegistrationSchema>) {
  const now = new Date();
  // A token belongs to one install; re-registering under another account moves it.
  await db
    .insert(apnsDevices)
    .values({
      clerkUserId: userId,
      token: input.token.toLowerCase(),
      environment: input.environment,
      bundleId: input.bundleId,
      locale: input.locale ?? null,
      timezone: input.timezone ?? null,
      showContent: input.showContent ?? false,
    })
    .onConflictDoUpdate({
      target: apnsDevices.token,
      set: {
        clerkUserId: userId,
        environment: input.environment,
        bundleId: input.bundleId,
        locale: input.locale ?? null,
        timezone: input.timezone ?? null,
        showContent: input.showContent ?? false,
        updatedAt: now,
      },
    });
}

export async function removeDevice(db: DbClient, userId: string, token: string) {
  await db
    .delete(apnsDevices)
    .where(and(eq(apnsDevices.clerkUserId, userId), eq(apnsDevices.token, token.toLowerCase())));
}

export async function removeDeviceById(db: DbClient, userId: string, deviceId: string) {
  await db
    .delete(apnsDevices)
    .where(and(eq(apnsDevices.clerkUserId, userId), eq(apnsDevices.id, deviceId)));
}

export async function removeAllAppleDevices(db: DbClient, userId: string): Promise<number> {
  try {
    const removed = await db
      .delete(apnsDevices)
      .where(eq(apnsDevices.clerkUserId, userId))
      .returning({ id: apnsDevices.id });
    return removed.length;
  } catch {
    return 0;
  }
}

export async function upsertLiveActivity(
  db: DbClient,
  userId: string,
  input: z.infer<typeof LiveActivityRegistrationSchema>,
) {
  await db
    .insert(apnsLiveActivities)
    .values({
      clerkUserId: userId,
      comparisonId: input.comparisonId,
      pushToken: input.pushToken.toLowerCase(),
      environment: input.environment,
    })
    .onConflictDoUpdate({
      target: apnsLiveActivities.pushToken,
      set: { clerkUserId: userId, comparisonId: input.comparisonId, environment: input.environment, endedAt: null, updatedAt: new Date() },
    });
}

// ─── Delivery ───────────────────────────────────────────────────────────────

export interface ApnsRequest {
  environment: ApnsEnvironment;
  token: string;
  pushType: "alert" | "liveactivity" | "background";
  topic: string;
  priority: 5 | 10;
  collapseId?: string;
  body: unknown;
}

export interface ApnsResponse {
  status: number;
  reason?: string;
}

export type ApnsSendFn = (request: ApnsRequest, config: ApnsConfig) => Promise<ApnsResponse>;

const sessions = new Map<ApnsEnvironment, ClientHttp2Session>();

function session(environment: ApnsEnvironment): ClientHttp2Session {
  const existing = sessions.get(environment);
  if (existing && !existing.closed && !existing.destroyed) return existing;
  const created = connect(apnsHost(environment));
  created.on("error", () => sessions.delete(environment));
  created.on("close", () => sessions.delete(environment));
  created.unref();
  sessions.set(environment, created);
  return created;
}

export const sendViaHttp2: ApnsSendFn = (request, config) =>
  new Promise((resolve) => {
    const headers: Record<string, string> = {
      ":method": "POST",
      ":path": `/3/device/${request.token}`,
      authorization: `bearer ${providerToken(config)}`,
      "apns-push-type": request.pushType,
      "apns-topic": request.topic,
      "apns-priority": String(request.priority),
    };
    if (request.collapseId) headers["apns-collapse-id"] = request.collapseId.slice(0, 64);
    const stream = session(request.environment).request(headers);
    let status = 0;
    let data = "";
    stream.setTimeout(10_000, () => {
      stream.close();
      resolve({ status: 0, reason: "Timeout" });
    });
    stream.on("response", (responseHeaders) => {
      status = Number(responseHeaders[":status"] ?? 0);
    });
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => (data += chunk));
    stream.on("end", () => {
      let reason: string | undefined;
      try {
        reason = data ? (JSON.parse(data) as { reason?: string }).reason : undefined;
      } catch {
        reason = undefined;
      }
      resolve({ status, reason });
    });
    stream.on("error", (error) => resolve({ status: 0, reason: error.message }));
    stream.end(JSON.stringify(request.body));
  });

/** Responses meaning the token will never work again and should be deleted. */
export const isDeadToken = (response: ApnsResponse) =>
  response.status === 410 || response.reason === "BadDeviceToken" || response.reason === "Unregistered";

export interface DeliverableAppleDevice {
  token: string;
  environment: string;
  bundleId: string;
  showContent: boolean;
}

export async function listDeliverableAppleDevices(
  db: DbClient,
  userId: string,
): Promise<DeliverableAppleDevice[]> {
  try {
    return await db
      .select({
        token: apnsDevices.token,
        environment: apnsDevices.environment,
        bundleId: apnsDevices.bundleId,
        showContent: apnsDevices.showContent,
      })
      .from(apnsDevices)
      .where(eq(apnsDevices.clerkUserId, userId));
  } catch {
    return [];
  }
}

export async function notifyAppleDevices(params: {
  db: DbClient;
  userId: string;
  payload: PushPayload;
  send?: ApnsSendFn;
  config?: ApnsConfig | null;
  skipResultPrefCheck?: boolean;
  preloadedDevices?: DeliverableAppleDevice[];
}): Promise<{ sent: number; removed: number } | null> {
  const config = params.config === undefined ? readApnsConfig() : params.config;
  if (!config) return null;
  const send = params.send ?? sendViaHttp2;

  if (
    !params.skipResultPrefCheck &&
    ["comparison.completed", "comparison.failed", "price.alert"].includes(params.payload.type)
  ) {
    const prefs = await params.db
      .select({ allowResults: pushEngagementState.allowResults })
      .from(pushEngagementState)
      .where(eq(pushEngagementState.clerkUserId, params.userId))
      .limit(1)
      .then((rows) => rows[0])
      .catch(() => undefined);
    if (prefs && !prefs.allowResults) return null;
  }

  const devices = params.preloadedDevices ?? (await listDeliverableAppleDevices(params.db, params.userId));

  let sent = 0;
  let removed = 0;
  for (const device of devices) {
    // Only deliver to the bundle this key is configured for.
    if (device.bundleId !== config.bundleId) continue;
    const response = await send(
      {
        environment: device.environment as ApnsEnvironment,
        token: device.token,
        pushType: "alert",
        topic: config.bundleId,
        priority: 10,
        collapseId: params.payload.tag,
        body: buildApnsAlert(params.payload, device.showContent),
      },
      config,
    );
    if (response.status === 200) sent += 1;
    else if (isDeadToken(response)) {
      await params.db.delete(apnsDevices).where(eq(apnsDevices.token, device.token));
      removed += 1;
    } else {
      logger.warn("APNs alert rejected", { status: response.status, reason: response.reason });
    }
  }
  return { sent, removed };
}

/**
 * Sends a silent background sync push (`content-available: 1`) so connected iOS
 * devices refresh delta changes made on Web or another device.
 */
export async function sendSilentSyncPush(params: {
  db: DbClient;
  userId: string;
  reason: string;
  comparisonId?: string | null;
  send?: ApnsSendFn;
  config?: ApnsConfig | null;
}): Promise<{ sent: number; removed: number } | null> {
  const config = params.config === undefined ? readApnsConfig() : params.config;
  if (!config) return null;
  const send = params.send ?? sendViaHttp2;

  const devices = await params.db
    .select({ token: apnsDevices.token, environment: apnsDevices.environment, bundleId: apnsDevices.bundleId })
    .from(apnsDevices)
    .where(eq(apnsDevices.clerkUserId, params.userId));

  let sent = 0;
  let removed = 0;
  const body = buildSilentSyncPayload({ reason: params.reason, comparisonId: params.comparisonId });

  for (const device of devices) {
    if (device.bundleId !== config.bundleId) continue;
    const response = await send(
      {
        environment: device.environment as ApnsEnvironment,
        token: device.token,
        pushType: "background",
        topic: config.bundleId,
        priority: 5,
        collapseId: "sideby-sync",
        body,
      },
      config,
    );
    if (response.status === 200) sent += 1;
    else if (isDeadToken(response)) {
      await params.db.delete(apnsDevices).where(eq(apnsDevices.token, device.token));
      removed += 1;
    }
  }
  return { sent, removed };
}

/**
 * Pushes a Live Activity update for every active activity of a comparison.
 * Called from the job engine on progress milestones and terminal states.
 */
export async function updateLiveActivities(params: {
  db: DbClient;
  comparisonId: string;
  status: JobStatus;
  progress: number;
  sourcesFound?: number | null;
  factsExtracted?: number | null;
  send?: ApnsSendFn;
  config?: ApnsConfig | null;
}): Promise<number> {
  const config = params.config === undefined ? readApnsConfig() : params.config;
  if (!config) return 0;
  const send = params.send ?? sendViaHttp2;
  const activities = await params.db
    .select({ id: apnsLiveActivities.id, token: apnsLiveActivities.pushToken, environment: apnsLiveActivities.environment, lastProgress: apnsLiveActivities.lastProgress })
    .from(apnsLiveActivities)
    .where(and(eq(apnsLiveActivities.comparisonId, params.comparisonId), isNull(apnsLiveActivities.endedAt)));

  const terminal = params.status === "completed" || params.status === "failed";
  let sent = 0;
  for (const activity of activities) {
    // Milestones only move forward; skip duplicates (retries re-emit the same step).
    if (!terminal && activity.lastProgress !== null && params.progress <= activity.lastProgress) continue;
    const response = await send(
      {
        environment: activity.environment as ApnsEnvironment,
        token: activity.token,
        pushType: "liveactivity",
        topic: `${config.bundleId}.push-type.liveactivity`,
        // Priority 10 is budgeted by iOS; use it only for the final state.
        priority: terminal ? 10 : 5,
        body: buildLiveActivityPayload(params),
      },
      config,
    );
    if (response.status === 200) {
      sent += 1;
      await params.db
        .update(apnsLiveActivities)
        .set({ lastProgress: params.progress, endedAt: terminal ? new Date() : null, updatedAt: new Date() })
        .where(eq(apnsLiveActivities.id, activity.id));
    } else if (isDeadToken(response)) {
      await params.db.update(apnsLiveActivities).set({ endedAt: new Date() }).where(eq(apnsLiveActivities.id, activity.id));
    }
  }
  return sent;
}
