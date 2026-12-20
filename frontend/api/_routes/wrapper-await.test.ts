import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

/**
 * Round 3: v1 follow-ups, v1 export and comparison retry returned the
 * rate-limit wrapper without `await`, so any rejection inside it skipped the
 * route's own catch and became a catch-all 500 + Sentry event. Each route must
 * now resolve: handler errors go through the route's normal error path and a
 * counter-store outage is 503 AT_CAPACITY. The real route-guard runs here.
 */
const store = vi.hoisted(() => ({ down: false }));
const deps = vi.hoisted(() => ({
  checkRouteLimit: vi.fn(),
  answerFollowUp: vi.fn(),
  exportComparison: vi.fn(),
  dbSelect: vi.fn(),
}));

vi.mock("../_lib/redis.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../_lib/redis.js")>()),
  assertRedisAvailable: vi.fn(async () => {
    if (store.down) throw Object.assign(new Error("Redis is unavailable. Please try again shortly."), { statusCode: 503 });
  }),
}));
vi.mock("../_lib/auth.js", () => ({
  isAuthEnabled: () => true,
  requireAuth: vi.fn(async () => ({ userId: "user_1", orgId: null })),
  authenticateRequest: vi.fn(async () => ({ userId: "user_1", orgId: null })),
}));
vi.mock("../_lib/api-key-auth.js", () => ({
  requireApiKey: vi.fn(async () => ({ userId: "user_1", orgId: null, workspaceId: null, scopes: [] })),
  assertApiKeyScope: vi.fn(),
}));
vi.mock("../_lib/rate-limit.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../_lib/rate-limit.js")>()),
  checkRouteLimit: deps.checkRouteLimit,
}));
vi.mock("../_lib/followup-engine.js", () => ({ answerFollowUp: deps.answerFollowUp }));
vi.mock("../_lib/export-engine.js", () => ({ exportComparison: deps.exportComparison }));
vi.mock("../_lib/refresh-engine.js", () => ({ queueComparisonRefresh: vi.fn() }));
vi.mock("../_lib/job-engine.js", () => ({ runComparisonJob: vi.fn() }));
vi.mock("../_lib/db-auth.js", () => ({ canMutateComparison: vi.fn(async () => true) }));
vi.mock("../_lib/analytics.js", () => ({ captureServerEvent: vi.fn() }));
vi.mock("../_lib/subscription.js", () => ({ resolveSubscriptionState: vi.fn(async () => ({ plan: "pro" })) }));
vi.mock("../_lib/log.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../../src/db/index.js", () => ({ createDbClient: () => ({ select: deps.dbSelect }) }));
vi.mock("@vercel/functions", () => ({ waitUntil: vi.fn() }));

import followupsHandler from "./v1/comparisons/[id]/followups.js";
import exportHandler from "./v1/comparisons/[id]/export.js";
import manageHandler from "./comparisons/[id]/manage.js";

function fakeResponse() {
  return {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    hasHeader(name: string) { return name in this.headers; },
    setHeader(name: string, value: string) { this.headers[name] = value; return this; },
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
  };
}

type Handler = (req: VercelRequest, res: VercelResponse) => Promise<unknown>;
const routes: Array<{ name: string; handler: Handler; request: object; failInside: (error: Error) => void }> = [
  {
    name: "POST /api/v1/comparisons/:id/followups",
    handler: followupsHandler,
    request: { method: "POST", headers: {}, query: { id: "c1" }, body: { question: "Which one is cheaper for a small team?" } },
    failInside: (error) => deps.answerFollowUp.mockRejectedValue(error),
  },
  {
    name: "GET /api/v1/comparisons/:id/export",
    handler: exportHandler,
    request: { method: "GET", headers: {}, query: { id: "c1", format: "json" } },
    failInside: (error) => deps.exportComparison.mockRejectedValue(error),
  },
  {
    name: "POST /api/comparisons/:id/manage (retry)",
    handler: manageHandler,
    request: { method: "POST", headers: {}, query: { id: "c1" }, body: { action: "retry" } },
    failInside: (error) => deps.dbSelect.mockImplementation(() => { throw error; }),
  },
];

async function run(handler: Handler, request: object) {
  const res = fakeResponse();
  await handler(request as unknown as VercelRequest, res as unknown as VercelResponse); // must resolve, not reject
  return res;
}

describe("rate-limited routes await their wrapper", () => {
  beforeEach(() => {
    store.down = false;
    vi.clearAllMocks();
    deps.checkRouteLimit.mockResolvedValue({ allowed: true, limit: 10, remaining: 9, resetAt: Date.now() + 60_000, window: "daily" });
  });

  for (const route of routes) {
    it(`${route.name}: a handler error goes through the route's error path`, async () => {
      route.failInside(Object.assign(new Error("Comparison not found."), { statusCode: 404 }));
      const res = await run(route.handler, route.request);
      expect(res.statusCode).toBe(404);
      expect(res.body).toMatchObject({ error: "Comparison not found." });
    });

    it(`${route.name}: an unexpected handler error is a sanitized 500 from the route, not a rejection`, async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      route.failInside(new Error('Failed query: select … params: user_1'));
      const res = await run(route.handler, route.request);
      expect(res.statusCode).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain("user_1");
    });

    it(`${route.name}: a counter-store outage is 503 AT_CAPACITY`, async () => {
      store.down = true;
      const res = await run(route.handler, route.request);
      expect(res.statusCode).toBe(503);
      expect(res.body).toMatchObject({ code: "AT_CAPACITY" });
    });
  }
});
