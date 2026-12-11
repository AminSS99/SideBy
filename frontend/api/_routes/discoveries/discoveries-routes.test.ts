import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAuth = vi.fn();
const checkRateLimit = vi.fn();
const getCurrentDiscovery = vi.fn();
const recordDiscoveryEvent = vi.fn();
const getDiscoveriesEnabled = vi.fn();
const setDiscoveriesEnabled = vi.fn();
const getPreferences = vi.fn();
const updatePreferences = vi.fn();

vi.mock("../../_lib/auth.js", () => ({ requireAuth }));
vi.mock("../../_lib/db-auth.js", () => ({ ensureUserRow: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../../_lib/rate-limit.js", () => ({ checkRateLimit }));
vi.mock("../../_lib/discovery-engine.js", () => ({
  DISCOVERY_EVENTS: ["shown", "opened", "dismissed", "not_interested"],
  getCurrentDiscovery,
  recordDiscoveryEvent,
  getDiscoveriesEnabled,
  setDiscoveriesEnabled,
}));
vi.mock("../../_lib/engagement-engine.js", () => ({ getPreferences, updatePreferences }));
vi.mock("../../../src/db/index.js", () => ({ createDbClient: () => ({}) }));

const makeResponse = () => {
  const headers: Record<string, string> = {};
  return {
    statusCode: 200,
    body: undefined as unknown,
    headers,
    setHeader(key: string, value: string) {
      headers[key] = value;
    },
    hasHeader: (key: string) => key in headers,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
};

const run = async (module: string, request: { method: string; body?: unknown; query?: Record<string, string> }) => {
  const { default: handler } = await import(module);
  const response = makeResponse();
  await handler({ headers: {}, query: {}, ...request } as never, response as never);
  return response;
};

const ID = "6f1f3f0c-1c3e-4a52-9d52-0a8f4c6f9a11";

beforeEach(() => {
  vi.resetAllMocks();
  requireAuth.mockResolvedValue({ userId: "user_1" });
  checkRateLimit.mockResolvedValue({ allowed: true, limit: 20, remaining: 19, resetAt: Date.now() + 1000, window: "1m" });
});

describe("GET /api/discoveries/current", () => {
  it("returns the discovery for the caller in the requested language, uncached", async () => {
    getCurrentDiscovery.mockResolvedValue({ id: ID, title: "t" });
    const res = await run("./current.js", { method: "GET", query: { lang: "ru" } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ discovery: { id: ID, title: "t" } });
    expect(res.headers["Cache-Control"]).toBe("private, no-store");
    expect(getCurrentDiscovery).toHaveBeenCalledWith({}, "user_1", { locale: "ru" });
  });

  it("falls back to the stored language when none is sent and maps unknown languages to English", async () => {
    getCurrentDiscovery.mockResolvedValue(null);
    await run("./current.js", { method: "GET" });
    expect(getCurrentDiscovery).toHaveBeenLastCalledWith({}, "user_1", { locale: null });
    await run("./current.js", { method: "GET", query: { lang: "fr" } });
    expect(getCurrentDiscovery).toHaveBeenLastCalledWith({}, "user_1", { locale: "en" });
  });

  it("requires auth and is rate limited", async () => {
    requireAuth.mockRejectedValueOnce(Object.assign(new Error("Unauthorized"), { statusCode: 401 }));
    expect((await run("./current.js", { method: "GET" })).statusCode).toBe(401);
    expect(getCurrentDiscovery).not.toHaveBeenCalled();

    checkRateLimit.mockResolvedValueOnce({ allowed: false, limit: 20, remaining: 0, resetAt: Date.now() + 5000, window: "1m" });
    const limited = await run("./current.js", { method: "GET" });
    expect(limited.statusCode).toBe(429);
    expect(limited.headers["Retry-After"]).toBeDefined();
  });

  it("rejects other methods", async () => {
    expect((await run("./current.js", { method: "POST" })).statusCode).toBe(405);
  });
});

describe("POST /api/discoveries/event", () => {
  it("records each feedback event for the caller only", async () => {
    recordDiscoveryEvent.mockResolvedValue(true);
    for (const event of ["shown", "opened", "dismissed", "not_interested"]) {
      const res = await run("./event.js", { method: "POST", body: { id: ID, event } });
      expect(res.statusCode).toBe(200);
      expect(recordDiscoveryEvent).toHaveBeenLastCalledWith({}, "user_1", ID, event);
    }
  });

  it("returns 404 for a discovery that is not the caller's", async () => {
    recordDiscoveryEvent.mockResolvedValue(false);
    expect((await run("./event.js", { method: "POST", body: { id: ID, event: "opened" } })).statusCode).toBe(404);
  });

  it("validates the body strictly", async () => {
    for (const body of [{}, { id: "nope", event: "opened" }, { id: ID, event: "deleted" }, { id: ID, event: "opened", extra: 1 }]) {
      expect((await run("./event.js", { method: "POST", body })).statusCode).toBe(400);
    }
    expect(recordDiscoveryEvent).not.toHaveBeenCalled();
  });

  it("requires auth, rate limits, and rejects other methods", async () => {
    requireAuth.mockRejectedValueOnce(Object.assign(new Error("Unauthorized"), { statusCode: 401 }));
    expect((await run("./event.js", { method: "POST", body: { id: ID, event: "opened" } })).statusCode).toBe(401);
    checkRateLimit.mockResolvedValueOnce({ allowed: false, limit: 30, remaining: 0, resetAt: Date.now() + 5000, window: "1m" });
    expect((await run("./event.js", { method: "POST", body: { id: ID, event: "opened" } })).statusCode).toBe(429);
    expect((await run("./event.js", { method: "GET" })).statusCode).toBe(405);
  });
});

describe("/api/push/preferences allowDiscoveries", () => {
  const PREFS = { frequency: "balanced", allowResults: true, allowSuggestions: true, allowReminders: true };

  it("returns the Discoveries switch next to the push preferences", async () => {
    getPreferences.mockResolvedValue(PREFS);
    getDiscoveriesEnabled.mockResolvedValue(false);
    const res = await run("../push/preferences.js", { method: "GET" });
    expect(res.body).toEqual({ preferences: { ...PREFS, allowDiscoveries: false } });
  });

  it("saves only the Discoveries switch without touching push scheduling", async () => {
    getPreferences.mockResolvedValue(PREFS);
    setDiscoveriesEnabled.mockResolvedValue(false);
    const res = await run("../push/preferences.js", { method: "PUT", body: { allowDiscoveries: false } });
    expect(setDiscoveriesEnabled).toHaveBeenCalledWith({}, "user_1", false);
    expect(updatePreferences).not.toHaveBeenCalled();
    expect(res.body).toEqual({ preferences: { ...PREFS, allowDiscoveries: false } });
  });

  it("keeps saving push preferences exactly as before", async () => {
    updatePreferences.mockResolvedValue({ ...PREFS, frequency: "light" });
    getDiscoveriesEnabled.mockResolvedValue(true);
    const res = await run("../push/preferences.js", { method: "PUT", body: { frequency: "light" } });
    expect(updatePreferences).toHaveBeenCalledWith({}, "user_1", { frequency: "light" });
    expect(setDiscoveriesEnabled).not.toHaveBeenCalled();
    expect(res.body).toEqual({ preferences: { ...PREFS, frequency: "light", allowDiscoveries: true } });
  });

  it("rejects unknown fields", async () => {
    expect((await run("../push/preferences.js", { method: "PUT", body: { frequency: "light", bogus: 1 } })).statusCode).toBe(400);
  });
});
