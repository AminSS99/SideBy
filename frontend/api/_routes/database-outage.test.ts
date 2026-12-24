import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

/**
 * When the database refuses to run queries, Neon answers HTTP 402. That must
 * reach clients as 503 DATABASE_UNAVAILABLE, not as an anonymous 500.
 * The real driver, Drizzle and handler run here; only the network is faked.
 */
vi.hoisted(() => {
  process.env.DATABASE_URL_UNPOOLED = "postgres://user:pass@db.invalid/test";
});
vi.mock("../_lib/auth.js", () => ({
  isAuthEnabled: () => true,
  requireAuth: vi.fn(async () => ({ userId: "user_1", orgId: null })),
  authenticateRequest: vi.fn(async () => ({ userId: "user_1", orgId: null })),
}));

import { currentDatabaseOutage, runWithDatabaseScope } from "../../src/db/availability.js";
import workspaceHandler from "./workspace.js";

const neonReplies = (status: number, message: string) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message }), { status })));

async function getWorkspaces() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    hasHeader(name: string) { return name in this.headers; },
    setHeader(name: string, value: string) { this.headers[name] = value; return this; },
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
  };
  const request = { method: "GET", headers: {}, query: { resource: "workspaces" } };
  await runWithDatabaseScope(() => workspaceHandler(request as unknown as VercelRequest, res as unknown as VercelResponse));
  return res;
}

describe("database outage", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([402, 429, 503])("answers 503 with a code and a wait when Neon answers %i", async (status) => {
    neonReplies(status, "Your account or project has exceeded the quota.");
    const res = await getWorkspaces();
    expect(res.statusCode).toBe(503);
    expect(res.body).toMatchObject({ code: "DATABASE_UNAVAILABLE" });
    expect(JSON.stringify(res.body)).not.toMatch(/quota|select|user_1/i);
    expect(Number(res.headers["Retry-After"])).toBeGreaterThan(30);
  });

  it("answers 503 when the database host cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect((await getWorkspaces()).statusCode).toBe(503);
  });

  it("keeps a rejected query a 500, because that one is our bug", async () => {
    neonReplies(400, 'column "nope" does not exist');
    const res = await getWorkspaces();
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toHaveProperty("code");
  });

  it("does not leak one request's outage into the next", async () => {
    neonReplies(402, "quota");
    await getWorkspaces();
    expect(currentDatabaseOutage()).toBeNull();
    neonReplies(400, "syntax error");
    expect((await getWorkspaces()).statusCode).toBe(500);
  });
});
