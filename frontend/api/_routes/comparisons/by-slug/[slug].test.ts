import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const deps = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  createDbClient: vi.fn(),
  authenticateRequest: vi.fn(),
  canAccessWorkspace: vi.fn(async () => true),
}));

vi.mock("../../../_lib/rate-limit.js", () => ({
  checkRateLimit: deps.checkRateLimit,
}));

vi.mock("../../../_lib/route-guard.js", () => ({
  getClientIp: () => "198.51.100.77",
}));

vi.mock("../../../../src/db/index.js", () => ({
  createDbClient: deps.createDbClient,
}));

vi.mock("../../../_lib/auth.js", () => ({
  authenticateRequest: deps.authenticateRequest,
}));

vi.mock("../../../_lib/db-auth.js", () => ({
  canAccessWorkspace: deps.canAccessWorkspace,
}));

vi.mock("../../../_lib/sideby.js", () => ({
  loadPublishEvidence: vi.fn(),
  sendJson: (res: VercelResponse, payload: unknown, status = 200) =>
    res.status(status).json(payload),
}));

vi.mock("../../../_lib/log.js", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import handler from "./[slug].js";

function makeRes() {
  let status = 200;
  let body: unknown;
  const headers: Record<string, string> = {};
  const res = {
    setHeader: (key: string, value: string) => {
      headers[key] = value;
    },
    status: (code: number) => {
      status = code;
      return res;
    },
    json: (payload: unknown) => {
      body = payload;
      return res;
    },
    end: () => res,
  };
  return { res: res as unknown as VercelResponse, result: () => ({ status, body, headers }) };
}

describe("GET /api/comparisons/by-slug/:slug burst protection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    deps.authenticateRequest.mockResolvedValue({ userId: null });
    deps.createDbClient.mockReturnValue({
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => ({
              limit: async () => [],
            }),
          }),
        }),
      }),
    });
  });

  it("returns 429 with Retry-After when public slug IP burst cap is exceeded", async () => {
    deps.checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      resetAt: Date.now() + 30_000,
    });

    const { res, result } = makeRes();
    const req = {
      method: "GET",
      query: { slug: "react-vs-vue" },
      headers: {},
    } as unknown as VercelRequest;

    await handler(req, res);
    const out = result();
    expect(out.status).toBe(429);
    expect(out.headers["Retry-After"]).toBeDefined();
    expect(deps.createDbClient).not.toHaveBeenCalled();
  });

  it("fails open to keep public pages readable if rate-limit store is temporarily unavailable", async () => {
    deps.checkRateLimit.mockRejectedValueOnce(new Error("KV unreachable"));

    const { res, result } = makeRes();
    const req = {
      method: "GET",
      query: { slug: "react-vs-vue" },
      headers: {},
    } as unknown as VercelRequest;

    await handler(req, res);
    expect(result().status).toBe(404);
    expect(deps.createDbClient).toHaveBeenCalled();
  });

  it("marks signed-in owner-only comparisons as not public for page metadata", async () => {
    deps.checkRateLimit.mockResolvedValueOnce({ allowed: true });
    deps.authenticateRequest.mockResolvedValueOnce({ userId: "test-owner" });
    const limit = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{
      id: "private-id",
      slug: "react-vs-vue",
      status: "completed",
      query: "React vs Vue",
      result: {},
    }]);
    deps.createDbClient.mockReturnValueOnce({
      select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit }) }) }) }),
    });

    const { res, result } = makeRes();
    await handler({ method: "GET", query: { slug: "react-vs-vue" } } as unknown as VercelRequest, res);
    expect(result().status).toBe(200);
    expect(result().body).toMatchObject({ isPublic: false });
  });

});

describe("GET /api/comparisons/by-slug/:slug private tenant isolation", () => {
  const sampleResult = {
    entities: { a: { name: "React" }, b: { name: "Vue" } },
    categories: [],
    sources: [],
    verdict: { winner: "React", summary: "Summary", confidence: 0.9 },
  };

  function mockPublicEmptyThenPrivate(privateRows: unknown[]) {
    let callCount = 0;
    deps.createDbClient.mockReturnValue({
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => ({
              limit: async () => {
                callCount += 1;
                return callCount === 1 ? [] : privateRows;
              },
            }),
          }),
        }),
      }),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    deps.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    deps.authenticateRequest.mockResolvedValue({ userId: "user_former" });
    deps.canAccessWorkspace.mockResolvedValue(true);
  });

  it("denies a departed org member reading a private org-workspace comparison by slug", async () => {
    mockPublicEmptyThenPrivate([
      {
        id: "cmp_private_org",
        slug: "secret-vs-compare",
        query: "React vs Vue",
        workspaceId: "ws_org_1",
        clerkUserId: "user_former",
        status: "completed",
        progress: 100,
        activeStep: null,
        errorMessage: null,
        result: sampleResult,
      },
    ]);
    deps.canAccessWorkspace.mockResolvedValueOnce(false);

    const { res, result } = makeRes();
    const req = {
      method: "GET",
      query: { slug: "secret-vs-compare" },
      headers: {},
    } as unknown as VercelRequest;

    await handler(req, res);
    expect(deps.canAccessWorkspace).toHaveBeenCalledWith(expect.anything(), "user_former", "ws_org_1");
    expect(result().status).toBe(404);
  });

  it("allows an active workspace member and marks private slug responses non-cacheable", async () => {
    mockPublicEmptyThenPrivate([
      {
        id: "cmp_private_org",
        slug: "secret-vs-compare",
        query: "React vs Vue",
        workspaceId: "ws_org_1",
        clerkUserId: "user_former",
        status: "completed",
        progress: 100,
        activeStep: null,
        errorMessage: null,
        result: sampleResult,
      },
    ]);
    deps.canAccessWorkspace.mockResolvedValueOnce(true);

    const { res, result } = makeRes();
    const req = {
      method: "GET",
      query: { slug: "secret-vs-compare" },
      headers: {},
    } as unknown as VercelRequest;

    await handler(req, res);
    const out = result();
    expect(out.status).toBe(200);
    expect(out.headers["Cache-Control"]).toBe("private, no-store, max-age=0, must-revalidate");
  });

  it("keeps legacy private comparisons with null workspaceId accessible to their creator", async () => {
    deps.authenticateRequest.mockResolvedValueOnce({ userId: "user_owner" });
    mockPublicEmptyThenPrivate([
      {
        id: "cmp_legacy",
        slug: "legacy-compare",
        query: "React vs Vue",
        workspaceId: null,
        clerkUserId: "user_owner",
        status: "completed",
        progress: 100,
        activeStep: null,
        errorMessage: null,
        result: sampleResult,
      },
    ]);

    const { res, result } = makeRes();
    const req = {
      method: "GET",
      query: { slug: "legacy-compare" },
      headers: {},
    } as unknown as VercelRequest;

    await handler(req, res);
    expect(deps.canAccessWorkspace).not.toHaveBeenCalled();
    expect(result().status).toBe(200);
    expect(result().headers["Cache-Control"]).toBe("private, no-store, max-age=0, must-revalidate");
  });
});
