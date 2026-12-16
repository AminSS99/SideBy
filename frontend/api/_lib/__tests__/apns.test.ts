import { createVerify, generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DeviceRegistrationSchema,
  LiveActivityRegistrationSchema,
  buildApnsAlert,
  buildLiveActivityPayload,
  buildSilentSyncPayload,
  isDeadToken,
  listUserAppleDevices,
  notifyAppleDevices,
  providerToken,
  readApnsConfig,
  resetApnsTokenCacheForTests,
  sendSilentSyncPush,
  updateLiveActivities,
  type ApnsConfig,
  type ApnsRequest,
  type ApnsSendFn,
} from "../apns.js";
import { buildComparisonCompletedPayload, buildComparisonFailedPayload } from "../push.js";
import { buildAppSiteAssociation } from "../../_routes/apple-app-site-association.js";
import { buildAssetLinks } from "../../_routes/assetlinks.js";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const config: ApnsConfig = {
  keyId: "ABC123DEFG",
  teamId: "TEAM123456",
  privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  bundleId: "ink.snapsolve.sideby",
};
const TOKEN = "a".repeat(64);

/** Minimal Drizzle-shaped fake: each select() consumes the next queued result. */
function fakeDb(results: unknown[][]) {
  const deleted: unknown[] = [];
  const updated: unknown[] = [];
  const chain = (rows: unknown[]) => ({
    limit: () => Promise.resolve(rows),
    orderBy: () => Promise.resolve(rows),
    then: (resolve: (value: unknown[]) => unknown, reject?: (error: unknown) => unknown) => Promise.resolve(rows).then(resolve, reject),
  });
  const db = {
    select: () => ({ from: () => ({ where: () => chain(results.shift() ?? []) }) }),
    delete: () => ({ where: (clause: unknown) => { deleted.push(clause); return Promise.resolve(); } }),
    update: () => ({ set: (values: unknown) => ({ where: () => { updated.push(values); return Promise.resolve(); } }) }),
  };
  return { db: db as never, deleted, updated };
}

describe("APNs configuration", () => {
  it("is disabled unless every credential is present", () => {
    expect(readApnsConfig({})).toBeNull();
    expect(readApnsConfig({ APNS_KEY_ID: "k", APNS_TEAM_ID: "t", APNS_BUNDLE_ID: "b" })).toBeNull();
    const parsed = readApnsConfig({ APNS_KEY_ID: "k", APNS_TEAM_ID: "t", APNS_BUNDLE_ID: "b", APNS_PRIVATE_KEY: "line1\\nline2" });
    expect(parsed?.privateKey).toBe("line1\nline2");
  });
});

describe("APNs provider token", () => {
  beforeEach(() => resetApnsTokenCacheForTests());

  it("is an ES256 JWT signed by the configured key", () => {
    const token = providerToken(config, 1_700_000_000_000);
    const [header, claims, signature] = token.split(".");
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "ES256", kid: config.keyId });
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({ iss: config.teamId, iat: 1_700_000_000 });
    const verifier = createVerify("SHA256");
    verifier.update(`${header}.${claims}`);
    expect(verifier.verify({ key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true);
  });

  it("is reused within 50 minutes and refreshed after", () => {
    const first = providerToken(config, 1_700_000_000_000);
    expect(providerToken(config, 1_700_000_000_000 + 49 * 60_000)).toBe(first);
    expect(providerToken(config, 1_700_000_000_000 + 51 * 60_000)).not.toBe(first);
  });
});

describe("APNs payloads", () => {
  const completed = buildComparisonCompletedPayload({ comparisonId: "11111111-1111-4111-8111-111111111111", query: "Private medical question A vs B" });

  it("hides the comparison query unless the device opted in", () => {
    const hidden = buildApnsAlert(completed, false);
    expect(JSON.stringify(hidden)).not.toContain("Private medical question");
    expect(hidden.aps.category).toBe("COMPARISON_READY");
    expect(hidden.link).toBe("sideby://comparison/11111111-1111-4111-8111-111111111111");
    const shown = buildApnsAlert(completed, true);
    expect(shown.aps.alert.body).toContain("Private medical question");
  });

  it("maps failures to the retry category", () => {
    const failed = buildApnsAlert(buildComparisonFailedPayload({ comparisonId: "c", query: "q" }), false);
    expect(failed.aps.category).toBe("COMPARISON_FAILED");
  });

  it("live activity updates carry server progress only and end on terminal states", () => {
    const running = buildLiveActivityPayload({ status: "running", progress: 35, sourcesFound: 6, now: 1_700_000_000_000 });
    expect(running.aps.event).toBe("update");
    expect(running.aps["content-state"]).toMatchObject({ progress: 35, status: "running", sourcesFound: 6, headline: null });
    expect(running.aps["content-state"].updatedAt).toBe(1_700_000_000 - 978_307_200);
    const done = buildLiveActivityPayload({ status: "completed", progress: 100, now: 1_700_000_000_000 });
    expect(done.aps.event).toBe("end");
    expect(done.aps).toHaveProperty("dismissal-date");
    expect(buildLiveActivityPayload({ status: "running", progress: 140 }).aps["content-state"].progress).toBe(100);
  });

  it("builds silent background sync payloads without private query text", () => {
    const sync = buildSilentSyncPayload({ reason: "comparison.updated", comparisonId: "cmp_1" });
    expect(sync).toEqual({
      aps: { "content-available": 1 },
      type: "sync",
      reason: "comparison.updated",
      comparisonId: "cmp_1",
    });
  });
});

describe("APNs input validation", () => {
  it("accepts hex tokens only", () => {
    expect(DeviceRegistrationSchema.safeParse({ token: TOKEN, environment: "development", bundleId: "ink.snapsolve.sideby" }).success).toBe(true);
    expect(DeviceRegistrationSchema.safeParse({ token: "not-a-token", environment: "development", bundleId: "x.y" }).success).toBe(false);
    expect(DeviceRegistrationSchema.safeParse({ token: TOKEN, environment: "staging", bundleId: "x.y" }).success).toBe(false);
  });

  it("requires a UUID comparison id for Live Activities", () => {
    expect(LiveActivityRegistrationSchema.safeParse({ comparisonId: "../etc", pushToken: TOKEN, environment: "production" }).success).toBe(false);
  });
});

describe("APNs delivery & sanitized device listing", () => {
  const payload = buildComparisonCompletedPayload({ comparisonId: "c-1", query: "A vs B" });

  it("is a no-op without configuration", async () => {
    const { db } = fakeDb([]);
    expect(await notifyAppleDevices({ db, userId: "u", payload, config: null })).toBeNull();
    expect(await sendSilentSyncPush({ db, userId: "u", reason: "comparison.updated", config: null })).toBeNull();
  });

  it("respects the user's results preference", async () => {
    const sent: ApnsRequest[] = [];
    const { db } = fakeDb([[{ allowResults: false }]]);
    const send: ApnsSendFn = async (request) => { sent.push(request); return { status: 200 }; };
    expect(await notifyAppleDevices({ db, userId: "u", payload, config, send })).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it("sends to matching-bundle devices and prunes dead tokens", async () => {
    const sent: ApnsRequest[] = [];
    const { db, deleted } = fakeDb([
      [],
      [
        { token: TOKEN, environment: "production", bundleId: config.bundleId, showContent: false },
        { token: "b".repeat(64), environment: "development", bundleId: config.bundleId, showContent: true },
        { token: "c".repeat(64), environment: "production", bundleId: "other.app", showContent: false },
      ],
    ]);
    const send: ApnsSendFn = async (request) => {
      sent.push(request);
      return request.token === TOKEN ? { status: 200 } : { status: 410, reason: "Unregistered" };
    };
    expect(await notifyAppleDevices({ db, userId: "u", payload, config, send })).toEqual({ sent: 1, removed: 1 });
    expect(sent.map((request) => request.topic)).toEqual([config.bundleId, config.bundleId]);
    expect(sent[0].pushType).toBe("alert");
    expect(deleted).toHaveLength(1);
  });

  it("sends silent background sync pushes with priority 5", async () => {
    const sent: ApnsRequest[] = [];
    const { db } = fakeDb([
      [{ token: TOKEN, environment: "production", bundleId: config.bundleId }],
    ]);
    const send: ApnsSendFn = async (request) => { sent.push(request); return { status: 200 }; };
    expect(await sendSilentSyncPush({ db, userId: "u", reason: "priority_profile.updated", config, send })).toEqual({ sent: 1, removed: 0 });
    expect(sent[0]).toMatchObject({ pushType: "background", priority: 5, collapseId: "sideby-sync" });
  });

  it("sanitizes stored device tokens when listing native devices", async () => {
    const secretToken = `${"1".repeat(58)}cafe42`;
    const { db } = fakeDb([[{
      id: "dev_1",
      environment: "production",
      bundleId: config.bundleId,
      locale: "en-US",
      timezone: "America/Los_Angeles",
      showContent: false,
      token: secretToken,
      updatedAt: new Date("2026-12-16T00:00:00Z"),
    }]]);
    const devices = await listUserAppleDevices(db, "user_1");
    expect(devices).toHaveLength(1);
    expect(devices[0].tokenHint).toBe("cafe42");
    expect(JSON.stringify(devices[0])).not.toContain(secretToken);
  });

  it("skips repeated live-activity milestones but always sends the final state", async () => {
    const sent: ApnsRequest[] = [];
    const send: ApnsSendFn = async (request) => { sent.push(request); return { status: 200 }; };
    const activity = { id: "la-1", token: TOKEN, environment: "production", lastProgress: 50 };
    const repeated = fakeDb([[activity]]);
    expect(await updateLiveActivities({ db: repeated.db, comparisonId: "c", status: "running", progress: 50, config, send })).toBe(0);
    const final = fakeDb([[activity]]);
    expect(await updateLiveActivities({ db: final.db, comparisonId: "c", status: "completed", progress: 100, config, send })).toBe(1);
    expect(sent[0]).toMatchObject({ pushType: "liveactivity", topic: `${config.bundleId}.push-type.liveactivity`, priority: 10 });
    expect(final.updated[0]).toMatchObject({ lastProgress: 100 });
  });

  it("treats 410 and BadDeviceToken as permanent", () => {
    expect(isDeadToken({ status: 410 })).toBe(true);
    expect(isDeadToken({ status: 400, reason: "BadDeviceToken" })).toBe(true);
    expect(isDeadToken({ status: 429, reason: "TooManyRequests" })).toBe(false);
  });
});

describe("apple-app-site-association & assetlinks", () => {
  it("lists comparison, handoff, and collection universal link paths", () => {
    const document = buildAppSiteAssociation("TEAM123456", "ink.snapsolve.sideby");
    expect(document.applinks.details[0].appIDs).toEqual(["TEAM123456.ink.snapsolve.sideby"]);
    expect(document.applinks.details[0].components.map((component) => component["/"])).toEqual([
      "/app/comparisons/*",
      "/compare/*",
      "/handoff/*",
      "/collections/*",
    ]);
  });

  it("builds valid Android App Links statement", () => {
    const links = buildAssetLinks("ink.snapsolve.sideby", ["AA:BB:CC"]);
    expect(links[0].target).toEqual({
      namespace: "android_app",
      package_name: "ink.snapsolve.sideby",
      sha256_cert_fingerprints: ["AA:BB:CC"],
    });
  });
});
