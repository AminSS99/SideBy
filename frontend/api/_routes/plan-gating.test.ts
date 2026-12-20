import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  authenticateRequest: vi.fn(),
  resolveSubscriptionState: vi.fn(),
  canAccessComparison: vi.fn(),
  exportComparison: vi.fn(),
  answerFollowUp: vi.fn(),
  queueSnapSolveEvent: vi.fn(),
  withRateLimit: vi.fn(),
  dbSelect: vi.fn(),
  dbInsert: vi.fn(),
}));

vi.mock("../_lib/auth.js", () => ({
  requireAuth: mocks.requireAuth,
  authenticateRequest: mocks.authenticateRequest,
}));

vi.mock("../_lib/subscription.js", () => ({
  resolveSubscriptionState: mocks.resolveSubscriptionState,
}));

vi.mock("../_lib/db-auth.js", () => ({
  canAccessComparison: mocks.canAccessComparison,
  canAccessWorkspace: vi.fn(async () => true),
}));

vi.mock("../_lib/export-engine.js", () => ({
  exportComparison: mocks.exportComparison,
}));

vi.mock("../_lib/followup-engine.js", () => ({
  answerFollowUp: mocks.answerFollowUp,
}));

vi.mock("../_lib/snapsolve-core.js", () => ({
  queueSnapSolveEvent: mocks.queueSnapSolveEvent,
}));

vi.mock("../_lib/analytics.js", () => ({
  captureServerEvent: vi.fn(),
}));

vi.mock("../_lib/route-guard.js", () => ({
  sendGlobalBudgetResponse: vi.fn(),
  withRateLimit: mocks.withRateLimit,
}));

vi.mock("../_lib/rate-limit.js", () => ({
  checkGlobalDailyBudget: vi.fn(async () => ({ allowed: true })),
  getGlobalComparisonsDailyCap: vi.fn(() => 200),
  incrementUsage: vi.fn(async () => undefined),
  refundUsage: vi.fn(async () => undefined),
  refundMonthlyUsage: vi.fn(async () => undefined),
}));

vi.mock("../../src/db/index.js", () => ({
  createDbClient: () => ({
    select: mocks.dbSelect,
    insert: mocks.dbInsert,
  }),
}));

vi.mock("../_lib/sideby.js", () => ({
  createComparisonJob: vi.fn(),
  listComparisonHistory: vi.fn(async () => []),
  sendJobError: (res: VercelResponse, err: unknown) =>
    res.status(500).json({ error: err instanceof Error ? err.message : "error" }),
  sendJson: (res: VercelResponse, payload: unknown, status = 200) =>
    res.status(status).json(payload),
}));

import actionsHandler from "./comparisons/[id]/actions.js";
import decisionMatricesHandler from "./decision-matrices.js";
import comparisonsIndexHandler from "./comparisons/index.js";
import { applyCitationGate } from "../_lib/plan-gating.js";
import { scrubProviderError } from "../_lib/sanitize.js";
import { SNAPSOLVE_BILLING_BASE_URL } from "../../src/lib/snapsolve-plans.js";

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
    send: (payload: unknown) => {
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

describe("plan gating, SEO openness, and secret scrubbing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue({ userId: "user_flow_1", orgId: null, orgRole: null });
    mocks.authenticateRequest.mockResolvedValue({ userId: null, orgId: null, orgRole: null });
    mocks.resolveSubscriptionState.mockResolvedValue({ plan: "free" });
    mocks.canAccessComparison.mockResolvedValue(true);
    mocks.exportComparison.mockResolvedValue({ format: "json", comparison: {} });
    mocks.queueSnapSolveEvent.mockResolvedValue(undefined);
    mocks.withRateLimit.mockImplementation(async (_req, _res, _action, fn: () => Promise<unknown>) => fn());
    mocks.dbInsert.mockReturnValue({
      values: () => ({
        returning: async () => [{ id: "11111111-1111-4111-8111-111111111111", comparisonId: null }],
      }),
    });
  });

  it("blocks Flow exports server-side with HTTP 402 PLAN_LIMIT_REACHED and allows Pulse/Core/Orbit", async () => {
    const flowRes = makeRes();
    await actionsHandler(
      {
        method: "POST",
        query: { id: "cmp-1" },
        body: { action: "export", format: "json" },
        headers: {},
      } as unknown as VercelRequest,
      flowRes.res,
    );

    expect(flowRes.status).toBe(402);
    expect(flowRes.body).toMatchObject({
      code: "PLAN_LIMIT_REACHED",
      feature: "export",
      limit: 0,
      used: 0,
      requiredPlan: "pulse",
      upgradeUrl: `${SNAPSOLVE_BILLING_BASE_URL}?from=sideby&plan=pulse`,
    });
    expect(mocks.exportComparison).not.toHaveBeenCalled();

    for (const paidPlan of ["pro", "team", "business"] as const) {
      mocks.resolveSubscriptionState.mockResolvedValue({ plan: paidPlan });
      const paidRes = makeRes();
      await actionsHandler(
        {
          method: "POST",
          query: { id: "cmp-1" },
          body: { action: "export", format: "json" },
          headers: {},
        } as unknown as VercelRequest,
        paidRes.res,
      );
      expect(paidRes.status).toBe(200);
    }
    expect(mocks.exportComparison).toHaveBeenCalledTimes(3);
  });

  it("blocks Flow weighted criterion slider saves (POST /api/decision-matrices) with 402 and unlocks paid tiers", async () => {
    const flowRes = makeRes();
    await decisionMatricesHandler(
      {
        method: "POST",
        body: { name: "Custom weights", weights: { Speed: 5 }, result: { winner: "a" } },
        headers: {},
      } as unknown as VercelRequest,
      flowRes.res,
    );

    expect(flowRes.status).toBe(402);
    expect(flowRes.body).toMatchObject({
      code: "PLAN_LIMIT_REACHED",
      feature: "weightedSliders",
      limit: 0,
      used: 0,
      requiredPlan: "pulse",
    });
    expect(mocks.dbInsert).not.toHaveBeenCalled();

    for (const paidPlan of ["pro", "team", "business"] as const) {
      mocks.resolveSubscriptionState.mockResolvedValue({ plan: paidPlan });
      const paidRes = makeRes();
      await decisionMatricesHandler(
        {
          method: "POST",
          body: { name: "Custom weights", weights: { Speed: 5 }, result: { winner: "a" } },
          headers: {},
        } as unknown as VercelRequest,
        paidRes.res,
      );
      expect(paidRes.status).toBe(201);
    }
  });

  it("redacts citations #3+ server-side on Flow and preserves all citations on Pulse/Core/Orbit", () => {
    const sampleResult = {
      sources: [
        { title: "Source 1", url: "https://one.example.com/a", reliability: "Official" },
        { title: "Source 2", url: "https://two.example.com/b", reliability: "Docs" },
        { title: "Source 3", url: "https://three.example.com/secret", reliability: "Docs" },
        { title: "Source 4", url: "https://four.example.com/secret", reliability: "Review" },
      ],
      categories: [
        {
          name: "Pricing",
          facts: [
            { entity: "a", label: "Plan", value: "$10", sourceUrl: "https://one.example.com/a" },
            { entity: "b", label: "Plan", value: "$20", sourceUrl: "https://three.example.com/secret" },
          ],
        },
      ],
    };

    const flowGated = applyCitationGate(sampleResult, "free");
    expect(flowGated.planGate).toMatchObject({
      plan: "flow",
      maxVisibleCitations: 2,
      totalSources: 4,
      lockedSources: 2,
      weightedSliders: false,
      exportsEnabled: false,
      followUpPreviewTurns: 1,
    });
    expect((flowGated.result.sources as Array<{ url: string | null; locked?: boolean }>)[0].url).toBe("https://one.example.com/a");
    expect((flowGated.result.sources as Array<{ url: string | null; locked?: boolean }>)[1].url).toBe("https://two.example.com/b");
    expect((flowGated.result.sources as Array<{ url: string | null; locked?: boolean }>)[2]).toMatchObject({ url: null, locked: true });
    expect((flowGated.result.sources as Array<{ url: string | null; locked?: boolean }>)[3]).toMatchObject({ url: null, locked: true });
    const gatedFacts = (flowGated.result.categories as Array<{ facts: Array<{ sourceUrl: string | null; citationLocked?: boolean }> }>)[0].facts;
    expect(gatedFacts[0].sourceUrl).toBe("https://one.example.com/a");
    expect(gatedFacts[1]).toMatchObject({ sourceUrl: null, citationLocked: true });

    for (const paidPlan of ["pro", "team", "business"] as const) {
      const paid = applyCitationGate(sampleResult, paidPlan);
      expect(paid.planGate.lockedSources).toBe(0);
      expect((paid.result.sources as Array<{ url: string | null }>)[2].url).toBe("https://three.example.com/secret");
    }
  });

  it("keeps public /api/comparisons?action=public-directory returning 200 without auth (SEO)", async () => {
    mocks.dbSelect.mockReturnValue({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async () => [
              {
                slug: "react-vs-vue",
                query: "React vs Vue",
                result: {
                  entities: { a: { name: "React" }, b: { name: "Vue" } },
                  verdict: { bestOverall: "React" },
                  sourceCount: 8,
                },
                updatedAt: new Date("2026-12-10T00:00:00.000Z"),
              },
            ],
          }),
        }),
      }),
    });

    const res = makeRes();
    await comparisonsIndexHandler(
      {
        method: "GET",
        query: { action: "public-directory" },
        headers: {},
      } as unknown as VercelRequest,
      res.res,
    );

    expect(res.status).toBe(200);
    expect(mocks.requireAuth).not.toHaveBeenCalled();
    expect((res.body as { comparisons: Array<{ slug: string }> }).comparisons[0].slug).toBe("react-vs-vue");
  });

  it("scrubs secrets from upstream provider errors", () => {
    const raw = "Unauthorized: invalid key sk-abcdef123456789012345678 and Bearer secret.jwt.token?key=AIzaSy123456789012345";
    const cleaned = scrubProviderError(raw);
    expect(cleaned).not.toContain("sk-abcdef");
    expect(cleaned).not.toContain("secret.jwt.token");
    expect(cleaned).not.toContain("AIzaSy123456789");
    expect(cleaned).toContain("[redacted]");
  });
});
