import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

/**
 * SnapTestFlow finding 1: with the counter store fully down, /api/chat
 * (withRateLimit outside the try) and /api/v1/comparisons (withApiKeyRateLimit
 * not awaited) rejected out of the handler, so the catch-all answered
 * 500 "Internal Server Error" and reported to Sentry. Contract: a store outage
 * is 503 AT_CAPACITY and the handler resolves. The real route-guard runs here;
 * only the store, auth and providers are faked.
 */
const store = vi.hoisted(() => ({ down: false }));
const deps = vi.hoisted(() => ({
  checkRouteLimit: vi.fn(),
  checkGlobalDailyBudget: vi.fn(),
  createComparisonJob: vi.fn(),
  llmChat: vi.fn(),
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
  requireApiKey: vi.fn(async () => ({ userId: "user_1", orgId: null, workspaceId: null, scopes: ["comparisons:write"] })),
  assertApiKeyScope: vi.fn(),
}));
vi.mock("../_lib/rate-limit.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../_lib/rate-limit.js")>()),
  checkRouteLimit: deps.checkRouteLimit,
  checkGlobalDailyBudget: deps.checkGlobalDailyBudget,
  refundUsage: vi.fn(async () => undefined),
}));
vi.mock("../_lib/sideby.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../_lib/sideby.js")>()),
  createComparisonJob: deps.createComparisonJob,
}));
vi.mock("../_lib/llm.js", () => ({ llmChat: deps.llmChat, llmChatStream: vi.fn() }));
vi.mock("../_lib/providers/index.js", () => ({ listSelectableModels: () => [] }));
vi.mock("../_lib/analytics.js", () => ({ captureServerEvent: vi.fn() }));
vi.mock("../_lib/log.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../_lib/library-search.js", () => ({ searchComparisonLibrary: vi.fn(async () => []), loadComparisonDigests: vi.fn(async () => "") }));
vi.mock("../../src/db/index.js", () => ({ createDbClient: () => ({}) }));
vi.mock("@vercel/functions", () => ({ waitUntil: vi.fn() }));

import chatHandler from "./chat.js";
import v1ComparisonsHandler from "./v1/comparisons/index.js";

function fakeResponse() {
  return {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    headersSent: false,
    hasHeader(name: string) { return name in this.headers; },
    setHeader(name: string, value: string) { this.headers[name] = value; return this; },
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
  };
}

const chatRequest = { method: "POST", headers: {}, body: { messages: [{ role: "user", content: "hello" }] } };
const v1Request = { method: "POST", headers: { "x-api-key": "sk_test" }, body: { query: "Neon vs Supabase" } };

async function run(handler: (req: VercelRequest, res: VercelResponse) => Promise<unknown>, request: object) {
  const res = fakeResponse();
  await handler(request as unknown as VercelRequest, res as unknown as VercelResponse); // must resolve, not reject
  return res;
}

describe("counter-store outage stays 503 AT_CAPACITY", () => {
  beforeEach(() => {
    store.down = false;
    vi.clearAllMocks();
    deps.checkRouteLimit.mockResolvedValue({ allowed: true, limit: 10, remaining: 9, resetAt: Date.now() + 60_000, window: "daily" });
    deps.checkGlobalDailyBudget.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    deps.llmChat.mockResolvedValue({ content: "{\"answer\":\"hi\"}", model: "m", provider: "p" });
    deps.createComparisonJob.mockResolvedValue({ id: "c1", status: "queued" });
  });

  it("POST /api/chat answers 503 AT_CAPACITY when the store is down", async () => {
    store.down = true;
    const res = await run(chatHandler, chatRequest);
    expect(res.statusCode).toBe(503);
    expect(res.body).toMatchObject({ code: "AT_CAPACITY" });
    expect(res.headers["Retry-After"]).toBeDefined();
    expect(deps.llmChat).not.toHaveBeenCalled();
  });

  it("POST /api/chat answers 503 AT_CAPACITY when the limit reservation fails mid-outage", async () => {
    deps.checkRouteLimit.mockRejectedValue(Object.assign(new Error("Redis is unavailable."), { statusCode: 503 }));
    const res = await run(chatHandler, chatRequest);
    expect(res.statusCode).toBe(503);
    expect(res.body).toMatchObject({ code: "AT_CAPACITY" });
  });

  it("POST /api/v1/comparisons answers 503 AT_CAPACITY when the store is down", async () => {
    store.down = true;
    const res = await run(v1ComparisonsHandler, v1Request);
    expect(res.statusCode).toBe(503);
    expect(res.body).toMatchObject({ code: "AT_CAPACITY" });
    expect(deps.createComparisonJob).not.toHaveBeenCalled();
  });

  it("POST /api/v1/comparisons maps a job error inside the wrapper through sendJobError (awaited)", async () => {
    deps.createComparisonJob.mockRejectedValue(Object.assign(new Error("Comparison already running."), { statusCode: 409, code: "COMPARISON_IN_PROGRESS" }));
    const res = await run(v1ComparisonsHandler, v1Request);
    expect(res.statusCode).toBe(409);
    expect(res.body).toMatchObject({ code: "COMPARISON_IN_PROGRESS" });
  });

  it("still serves both routes normally when the store is up", async () => {
    expect((await run(chatHandler, chatRequest)).statusCode).toBe(200);
    expect((await run(v1ComparisonsHandler, v1Request)).statusCode).toBe(202);
  });

  it("still propagates unexpected (status-less) admission bugs", async () => {
    deps.checkRouteLimit.mockRejectedValue(new TypeError("bug"));
    await expect(chatHandler(chatRequest as unknown as VercelRequest, fakeResponse() as unknown as VercelResponse)).rejects.toThrow("bug");
  });
});
