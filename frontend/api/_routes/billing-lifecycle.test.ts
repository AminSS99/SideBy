import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  checkRateLimit: vi.fn(),
  assertRedisAvailable: vi.fn(),
  getUsageStatus: vi.fn(),
  getMonthlyUsageStatus: vi.fn(),
  resolveSubscriptionState: vi.fn(),
  isBillingConfigured: vi.fn(),
  isSnapSolveCoreV2Enabled: vi.fn(),
  lookupClerkEmailVerification: vi.fn(),
  resolveSnapSolveWorkspaceSession: vi.fn(),
  getSnapSolveLifecycleState: vi.fn(),
  submitSnapSolveExitFeedback: vi.fn(),
  cancelSnapSolveSubscription: vi.fn(),
  createSnapSolveLifecyclePortal: vi.fn(),
  dbSelect: vi.fn(),
}));

vi.mock("../_lib/auth.js", () => ({
  requireAuth: mocks.requireAuth,
}));

vi.mock("../_lib/route-guard.js", () => ({
  getClientIp: () => "127.0.0.1",
  admitOrCapacity: async (res: VercelResponse, reserve: () => Promise<unknown>) => {
    try {
      await mocks.assertRedisAvailable();
      return { ok: true, result: await reserve() };
    } catch (error) {
      if (error instanceof Error && (error as Error & { statusCode?: unknown }).statusCode === 503) {
        res.setHeader("Retry-After", "30");
        return {
          ok: false,
          sent: res.status(503).json({
            error: "SideBy is at capacity right now. Please try again later.",
            code: "AT_CAPACITY",
          }),
        };
      }
      throw error;
    }
  },
}));

vi.mock("../_lib/rate-limit.js", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getUsageStatus: mocks.getUsageStatus,
  getMonthlyUsageStatus: mocks.getMonthlyUsageStatus,
}));

vi.mock("../_lib/redis.js", () => ({
  assertRedisAvailable: mocks.assertRedisAvailable,
}));

vi.mock("../_lib/sideby.js", () => ({
  sendJson: (res: VercelResponse, payload: unknown, status = 200) =>
    res.status(status).json(payload),
}));

vi.mock("../_lib/subscription.js", () => ({
  resolveSubscriptionState: mocks.resolveSubscriptionState,
  isBillingConfigured: mocks.isBillingConfigured,
}));

vi.mock("../_lib/clerk-email.js", () => ({
  lookupClerkEmailVerification: mocks.lookupClerkEmailVerification,
}));

vi.mock("../_lib/snapsolve-core.js", () => ({
  SnapSolveCoreHttpError: class extends Error {
    status: number;
    endpoint: string;
    constructor(endpoint: string, status: number, message: string) {
      super(message);
      this.status = status;
      this.endpoint = endpoint;
    }
  },
  resolveSnapSolveWorkspaceSession: mocks.resolveSnapSolveWorkspaceSession,
  isSnapSolveCoreV2Enabled: mocks.isSnapSolveCoreV2Enabled,
  getSnapSolveLifecycleState: mocks.getSnapSolveLifecycleState,
  submitSnapSolveExitFeedback: mocks.submitSnapSolveExitFeedback,
  cancelSnapSolveSubscription: mocks.cancelSnapSolveSubscription,
  createSnapSolveLifecyclePortal: mocks.createSnapSolveLifecyclePortal,
}));

vi.mock("../../src/db/index.js", () => ({
  createDbClient: () => ({
    select: mocks.dbSelect,
  }),
}));

import checkoutHandler from "./billing/checkout.js";
import portalHandler from "./billing/portal.js";
import lifecycleHandler from "./billing/lifecycle.js";
import usageHandler from "./usage.js";

function makeRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown;
  const res = {
    setHeader: (key: string, value: string) => {
      headers[key] = value;
    },
    status: (code: number) => {
      statusCode = code;
      return res;
    },
    json: (payload: unknown) => {
      body = payload;
      return res;
    },
  };
  return {
    res: res as unknown as VercelResponse,
    get status() {
      return statusCode;
    },
    get body() {
      return body;
    },
    headers,
  };
}

describe("SideBy billing canonical origin, usage entitlement propagation, and lifecycle proxy", () => {
  const serverWorkspaceId = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue({ userId: "user_sideby_1", orgId: null, orgRole: null });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.assertRedisAvailable.mockResolvedValue(undefined);
    mocks.isBillingConfigured.mockReturnValue({ billingConfigured: true, billingProvider: "snapsolve" });
    mocks.isSnapSolveCoreV2Enabled.mockReturnValue(true);
    mocks.lookupClerkEmailVerification.mockResolvedValue({ email: "user@example.test", emailVerified: true });
    mocks.dbSelect.mockReturnValue({
      from: () => ({
        where: () => ({
          limit: async () => [{ email: "user@example.test" }],
        }),
      }),
    });
    mocks.resolveSnapSolveWorkspaceSession.mockResolvedValue({
      snapsolve_user_id: "ss_sideby_1",
      default_workspace_id: serverWorkspaceId,
      workspaces: [
        {
          workspace_id: serverWorkspaceId,
          name: "Personal Workspace",
          slug: "personal",
          role: "owner",
          plan: "pulse",
          product_enabled: true,
        },
      ],
    });
  });

  it("returns canonical apex https://snapsolve.ink URLs with sourceProduct=sideby on checkout and portal", async () => {
    const checkoutRes = makeRes();
    await checkoutHandler(
      {
        method: "POST",
        body: { plan: "core", return_to: "https://evil.example" },
        headers: {},
      } as unknown as VercelRequest,
      checkoutRes.res,
    );

    expect(checkoutRes.status).toBe(200);
    expect(checkoutRes.body).toEqual({
      checkoutUrl: "https://snapsolve.ink/cockpit/#/subscription?from=sideby&plan=core",
      billingProvider: "snapsolve",
      sourceProduct: "sideby",
      requestedPlan: "core",
    });

    const portalRes = makeRes();
    await portalHandler(
      {
        method: "POST",
        body: { return_to: "https://evil.example" },
        headers: {},
      } as unknown as VercelRequest,
      portalRes.res,
    );

    expect(portalRes.status).toBe(200);
    expect(portalRes.body).toEqual({
      url: "https://snapsolve.ink/cockpit/#/subscription?from=sideby",
      billingProvider: "snapsolve",
      sourceProduct: "sideby",
    });
  });

  it.each(["state", "cancel", "portal", "exit-feedback"])("keeps %s dormant without an enabled compatible Core rollout", async (action) => {
    mocks.isSnapSolveCoreV2Enabled.mockReturnValue(false);
    const response = makeRes();
    await lifecycleHandler({
      method: action === "state" ? "GET" : "POST",
      query: { action },
      headers: {},
      body: {},
    } as unknown as VercelRequest, response.res);
    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      error: "Subscription lifecycle requires an enabled, compatible Core bridge rollout.",
    });
    expect(mocks.resolveSnapSolveWorkspaceSession).not.toHaveBeenCalled();
    expect(mocks.cancelSnapSolveSubscription).not.toHaveBeenCalled();
    expect(mocks.getSnapSolveLifecycleState).not.toHaveBeenCalled();
    expect(mocks.submitSnapSolveExitFeedback).not.toHaveBeenCalled();
    expect(mocks.createSnapSolveLifecyclePortal).not.toHaveBeenCalled();
  });

  it("propagates subscription.entitlement and full lifecycle fields from GET /api/usage", async () => {
    mocks.resolveSubscriptionState.mockResolvedValue({
      plan: "pro",
      source: "snapsolve_workspace",
      status: "trialing",
      isUnlimited: false,
      billingConfigured: true,
      billingProvider: "snapsolve",
      trialEndsAt: "2026-12-11T00:00:00.000Z",
      currentPeriodEnd: "2026-12-20T00:00:00.000Z",
      graceEndsAt: null,
      cancelAtPeriodEnd: false,
      canManageBilling: true,
      ecosystemProducts: ["sideby", "orizonte", "rallia"],
      entitlement: {
        allowed: true,
        feature: "comparison",
        plan: "pulse",
        reason: "enabled",
        source: "subscription",
        workspaceId: serverWorkspaceId,
      },
      snapsolveWorkspace: {
        id: serverWorkspaceId,
        name: "Personal Workspace",
        slug: "personal",
        plan: "pulse",
      },
      limits: {
        comparisonsPerDay: 50,
        followUpsPerDay: 100,
        refreshesPerDay: 20,
        exportsPerDay: 50,
        watchlistsPerDay: 20,
      },
      message: "Your SnapSolve plan limits are active.",
    });
    mocks.getUsageStatus.mockResolvedValue({ comparison: { used: 1, limit: 50, remaining: 49 } });
    mocks.getMonthlyUsageStatus.mockResolvedValue({});

    const res = makeRes();
    await usageHandler(
      { method: "GET", query: {}, headers: {} } as unknown as VercelRequest,
      res.res,
    );

    expect(res.status).toBe(200);
    expect((res.body as { canonicalPlan?: string; features?: Record<string, unknown> }).canonicalPlan).toBe("pulse");
    expect((res.body as { features?: Record<string, unknown> }).features).toMatchObject({
      maxVisibleCitations: null,
      weightedSliders: true,
      exportsEnabled: true,
    });
    expect((res.body as { subscription: Record<string, unknown> }).subscription).toMatchObject({
      source: "snapsolve",
      status: "trialing",
      billingProvider: "snapsolve",
      trial_ends_at: "2026-12-11T00:00:00.000Z",
      current_period_end: "2026-12-20T00:00:00.000Z",
      cancel_at_period_end: false,
      can_manage_billing: true,
      ecosystem_products: ["sideby", "orizonte", "rallia"],
      entitlement: {
        allowed: true,
        plan: "pulse",
        workspaceId: serverWorkspaceId,
      },
      snapsolveWorkspace: {
        id: serverWorkspaceId,
        name: "Personal Workspace",
        slug: "personal",
        plan: "pulse",
      },
    });
  });

  it("proxies authenticated lifecycle state, exit-feedback, cancel, and portal using server-resolved workspaceId", async () => {
    const spoofedWorkspaceId = "99999999-9999-4999-8999-999999999999";

    mocks.getSnapSolveLifecycleState.mockResolvedValue({
      workspace_id: serverWorkspaceId,
      workspace_name: "Personal Workspace",
      plan: "pulse",
      status: "trialing",
      cancel_at_period_end: false,
    });
    const stateRes = makeRes();
    await lifecycleHandler(
      {
        method: "GET",
        query: { action: "state", workspace_id: spoofedWorkspaceId },
        headers: {},
      } as unknown as VercelRequest,
      stateRes.res,
    );
    expect(stateRes.status).toBe(200);
    expect(mocks.getSnapSolveLifecycleState).toHaveBeenCalledWith({
      clerkUserId: "user_sideby_1",
      workspaceId: serverWorkspaceId,
    });

    const badFb = makeRes();
    await lifecycleHandler(
      {
        method: "POST",
        query: { action: "exit-feedback" },
        body: { reasonCode: "invalid_code" },
        headers: {},
      } as unknown as VercelRequest,
      badFb.res,
    );
    expect(badFb.status).toBe(400);
    expect(mocks.submitSnapSolveExitFeedback).not.toHaveBeenCalled();

    mocks.submitSnapSolveExitFeedback.mockResolvedValue({ success: true, duplicate: false, feedback_id: "fb_1" });
    const goodFb = makeRes();
    await lifecycleHandler(
      {
        method: "POST",
        query: { action: "exit-feedback" },
        body: { reasonCode: "short_project", comment: "Done researching", workspace_id: spoofedWorkspaceId },
        headers: {},
      } as unknown as VercelRequest,
      goodFb.res,
    );
    expect(goodFb.status).toBe(200);
    expect(mocks.submitSnapSolveExitFeedback).toHaveBeenCalledWith({
      clerkUserId: "user_sideby_1",
      workspaceId: serverWorkspaceId,
      reasonCode: "short_project",
      comment: "Done researching",
    });

    mocks.cancelSnapSolveSubscription.mockResolvedValue({
      mode: "portal_fallback",
      portal_url: "https://portal.dodo.test/sideby",
    });
    const cancelRes = makeRes();
    await lifecycleHandler(
      {
        method: "POST",
        query: { action: "cancel" },
        body: { workspace_id: spoofedWorkspaceId, return_to: "https://evil.example" },
        headers: {},
      } as unknown as VercelRequest,
      cancelRes.res,
    );
    expect(cancelRes.status).toBe(200);
    expect(mocks.cancelSnapSolveSubscription).toHaveBeenCalledWith({
      clerkUserId: "user_sideby_1",
      workspaceId: serverWorkspaceId,
    });

    mocks.createSnapSolveLifecyclePortal.mockResolvedValue({
      portal_url: "https://portal.dodo.test/sideby-portal",
    });
    const portalRes = makeRes();
    await lifecycleHandler(
      {
        method: "POST",
        query: { action: "portal" },
        body: { workspace_id: spoofedWorkspaceId, return_to: "https://evil.example" },
        headers: {},
      } as unknown as VercelRequest,
      portalRes.res,
    );
    expect(portalRes.status).toBe(200);
    expect(mocks.createSnapSolveLifecyclePortal).toHaveBeenCalledWith({
      clerkUserId: "user_sideby_1",
      workspaceId: serverWorkspaceId,
    });
  });

  it("M-6: fails closed with 503 AT_CAPACITY when Redis fails on mutating lifecycle actions", async () => {
    mocks.checkRateLimit.mockRejectedValue(new Error("redis connection lost"));

    for (const action of ["cancel", "exit-feedback", "portal"] as const) {
      const res = makeRes();
      await lifecycleHandler(
        {
          method: "POST",
          query: { action },
          body: action === "exit-feedback" ? { reasonCode: "other" } : {},
          headers: {},
        } as unknown as VercelRequest,
        res.res,
      );
      expect(res.status, action).toBe(503);
      expect(res.body, action).toMatchObject({ code: "AT_CAPACITY" });
    }
    expect(mocks.cancelSnapSolveSubscription).not.toHaveBeenCalled();
    expect(mocks.submitSnapSolveExitFeedback).not.toHaveBeenCalled();
    expect(mocks.createSnapSolveLifecyclePortal).not.toHaveBeenCalled();
  });

  it("Low #7: sanitizes 5xx errors in portal and lifecycle and does not fall back to workspaces[0]", async () => {
    mocks.requireAuth.mockRejectedValueOnce(new Error("secret database url leaked"));
    const portalErr = makeRes();
    await portalHandler(
      { method: "POST", headers: {} } as unknown as VercelRequest,
      portalErr.res,
    );
    expect(portalErr.status).toBe(500);
    expect(portalErr.body).toMatchObject({ error: "Unable to create billing portal session." });
    expect((portalErr.body as { error: string }).error).not.toContain("secret database");
    expect((portalErr.body as { requestId?: string }).requestId).toBeTruthy();

    mocks.getSnapSolveLifecycleState.mockRejectedValueOnce(
      new (await import("../_lib/snapsolve-core.js")).SnapSolveCoreHttpError("/lifecycle", 502, "upstream postgres error"),
    );
    const coreErr = makeRes();
    await lifecycleHandler(
      { method: "GET", query: { action: "state" }, headers: {} } as unknown as VercelRequest,
      coreErr.res,
    );
    expect(coreErr.status).toBe(503);
    expect(coreErr.body).toMatchObject({ error: "SnapSolve Core is unavailable." });
    expect((coreErr.body as { error: string }).error).not.toContain("upstream postgres");
    expect((coreErr.body as { requestId?: string }).requestId).toBeTruthy();

    mocks.resolveSnapSolveWorkspaceSession.mockResolvedValueOnce({
      snapsolve_user_id: "ss_sideby_1",
      default_workspace_id: null,
      workspaces: [
        { workspace_id: "22222222-2222-4222-8222-222222222222", name: "Member Only", slug: "m", role: "member", plan: "pulse", product_enabled: true },
      ],
    });
    const noOwnerRes = makeRes();
    await lifecycleHandler(
      { method: "GET", query: { action: "state" }, headers: {} } as unknown as VercelRequest,
      noOwnerRes.res,
    );
    expect(noOwnerRes.status).toBe(409);
  });
});
