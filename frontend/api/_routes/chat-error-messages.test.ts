import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

/**
 * SnapSecurity Info (chat.ts error echo): a status-carrying error thrown inside
 * /api/chat must never send provider or internal text to the client. Only
 * app-owned texts (knowledge access, auth, CSRF, burst limit) are echoed;
 * everything else gets a generic message for its status code.
 */
const store = vi.hoisted(() => ({ down: false }));
const deps = vi.hoisted(() => ({
  checkRouteLimit: vi.fn(),
  checkGlobalDailyBudget: vi.fn(),
  createComparisonJob: vi.fn(),
  llmChat: vi.fn(),
  requireAuth: vi.fn(),
}));

vi.mock("../_lib/redis.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../_lib/redis.js")>()),
  assertRedisAvailable: vi.fn(async () => {
    if (store.down) throw Object.assign(new Error("Redis is unavailable. Please try again shortly."), { statusCode: 503 });
  }),
}));
vi.mock("../_lib/auth.js", () => ({
  isAuthEnabled: () => true,
  requireAuth: deps.requireAuth,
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

import chatHandler, { clientSafeChatError } from "./chat.js";
import { KnowledgeApiError } from "../_lib/knowledge.js";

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
const PROVIDER_TEXT = "upstream said: org-acme key sk-live-123 over quota for model gpt-x";

async function run() {
  const res = fakeResponse();
  await chatHandler(chatRequest as unknown as VercelRequest, res as unknown as VercelResponse);
  return res;
}

describe("chat never echoes provider/internal error text", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    deps.requireAuth.mockResolvedValue({ userId: "user_1", orgId: null });
    deps.checkRouteLimit.mockResolvedValue({ allowed: true, limit: 10, remaining: 9, resetAt: Date.now() + 60_000, window: "daily" });
    deps.checkGlobalDailyBudget.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
  });

  it.each([
    [400, "Invalid request."],
    [402, "Invalid request."],
    [403, "You don't have access to this in the current workspace."],
    [404, "That record no longer exists or isn't shared with you."],
    [429, "Too many requests. Please slow down."],
  ])("a %i from inside the turn gets a generic message", async (status, expected) => {
    deps.llmChat.mockRejectedValue(Object.assign(new Error(PROVIDER_TEXT), { statusCode: status }));
    const res = await run();
    expect(res.statusCode).toBe(status);
    expect(res.body).toEqual({ error: expected });
  });

  it("a 5xx or non-HTTP status from inside the turn is a generic 500/5xx", async () => {
    deps.llmChat.mockRejectedValue(Object.assign(new Error(PROVIDER_TEXT), { statusCode: 200 }));
    let res = await run();
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "Chat request failed." });

    deps.llmChat.mockRejectedValue(Object.assign(new Error(PROVIDER_TEXT), { statusCode: 502 }));
    res = await run();
    expect(res.statusCode).toBe(502);
    expect(res.body).toEqual({ error: "Chat request failed." });
  });

  it("a status-carrying admission error outside the turn is generic too", async () => {
    deps.checkRouteLimit.mockRejectedValue(Object.assign(new Error(PROVIDER_TEXT), { statusCode: 409 }));
    const res = await run();
    expect(res.statusCode).toBe(409);
    expect(JSON.stringify(res.body)).not.toContain("upstream");
  });

  it("an auth error keeps only app-owned texts", async () => {
    deps.requireAuth.mockRejectedValue(Object.assign(new Error("CSRF token missing or invalid."), { statusCode: 403 }));
    let res = await run();
    expect(res.body).toEqual({ error: "CSRF token missing or invalid." });

    deps.requireAuth.mockRejectedValue(Object.assign(new Error(`Clerk: ${PROVIDER_TEXT}`), { statusCode: 401 }));
    res = await run();
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: "Authentication required." });
  });

  it("keeps app-owned knowledge access texts", () => {
    expect(clientSafeChatError(403, new KnowledgeApiError("Not authorized to access this workspace.", 403)))
      .toBe("Not authorized to access this workspace.");
    expect(clientSafeChatError(500, new KnowledgeApiError("internal", 500))).toBe("Chat request failed.");
  });
});
