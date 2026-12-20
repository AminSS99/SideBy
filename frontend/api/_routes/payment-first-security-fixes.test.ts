import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const mocks = vi.hoisted(() => ({
  verifyDodoWebhookSignature: vi.fn(),
  readRawBody: vi.fn(),
  dbInsertValues: vi.fn(),
  dbSelectResult: [] as Array<{ id: string }>,
  txExecute: vi.fn(),
  txInsertCalls: [] as Array<unknown>,
  withRateLimit: vi.fn(),
  checkGlobalDailyBudget: vi.fn(),
  refundUsage: vi.fn(),
  refundMonthlyUsage: vi.fn(),
  createComparisonJob: vi.fn(),
  requireAuth: vi.fn(),
}));

vi.mock("../_lib/dodo.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../_lib/dodo.js")>();
  return {
    ...actual,
    verifyDodoWebhookSignature: mocks.verifyDodoWebhookSignature,
    readRawBody: mocks.readRawBody,
  };
});

vi.mock("../../src/db/index.js", () => ({
  createDbClient: () => ({
    insert: () => ({ values: mocks.dbInsertValues }),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        execute: mocks.txExecute,
        select: () => ({
          from: () => ({
            where: () => ({
              limit: async () => mocks.dbSelectResult,
              for: async () => [],
            }),
          }),
        }),
        insert: () => ({
          values: (val: unknown) => {
            mocks.txInsertCalls.push(val);
            return { onConflictDoUpdate: async () => undefined };
          },
        }),
        update: () => ({
          set: () => ({ where: async () => undefined }),
        }),
      };
      return fn(tx);
    },
  }),
}));

vi.mock("../_lib/auth.js", () => ({
  requireAuth: mocks.requireAuth,
}));

vi.mock("../_lib/route-guard.js", () => ({
  withRateLimit: mocks.withRateLimit,
  sendGlobalBudgetResponse: (res: VercelResponse) => res.status(429).json({ code: "DAILY_LIMIT_REACHED" }),
}));

vi.mock("../_lib/rate-limit.js", () => ({
  checkGlobalDailyBudget: mocks.checkGlobalDailyBudget,
  getGlobalComparisonsDailyCap: () => 200,
  refundUsage: mocks.refundUsage,
  refundMonthlyUsage: mocks.refundMonthlyUsage,
}));

vi.mock("../_lib/sideby.js", () => ({
  createComparisonJob: mocks.createComparisonJob,
  listComparisonHistory: vi.fn(),
  sendJobError: (res: VercelResponse, _err: unknown, fallback: string) => res.status(500).json({ error: fallback }),
  sendJson: (res: VercelResponse, payload: unknown, status = 200) => res.status(status).json(payload),
}));

vi.mock("../_lib/analytics.js", () => ({
  captureServerEvent: vi.fn(),
}));

vi.mock("../_lib/email.js", () => ({
  sendBillingAlert: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@vercel/functions", () => ({
  waitUntil: vi.fn(),
}));

import webhookHandler from "./webhooks/dodo.js";
import comparisonsHandler from "./comparisons/index.js";
import { getDodoProductId } from "../_lib/dodo.js";
import { RESEARCH_DEPTH } from "../../src/lib/research.js";

function makeRes() {
  let statusCode = 200;
  let body: unknown;
  const res = {
    setHeader: vi.fn(),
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
    get status() { return statusCode; },
    get body() { return body; },
  };
}

describe("SideBy payment-first security fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.dbSelectResult = [];
    mocks.txInsertCalls.length = 0;
    mocks.requireAuth.mockResolvedValue({ userId: "user_1", orgId: null, orgRole: null });
    mocks.checkGlobalDailyBudget.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.withRateLimit.mockImplementation(
      async (_req: unknown, _res: unknown, _action: unknown, fn: () => Promise<unknown>) => fn(),
    );
  });

  it("H-3: invalid webhook signature returns generic 401 with zero DB inserts", async () => {
    mocks.readRawBody.mockResolvedValue('{"evil":"payload"}');
    mocks.verifyDodoWebhookSignature.mockImplementation(() => {
      throw new Error("secret svix internal detail");
    });

    const res = makeRes();
    await webhookHandler(
      { method: "POST", headers: { "webhook-id": "evt_bad" } } as unknown as VercelRequest,
      res.res,
    );

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Invalid webhook signature." });
    expect(mocks.dbInsertValues).not.toHaveBeenCalled();
    expect(mocks.txInsertCalls).toHaveLength(0);
  });

  it("H-3: duplicate webhook-id is acknowledged with 200 duplicate:true without re-applying", async () => {
    mocks.readRawBody.mockResolvedValue(JSON.stringify({ type: "subscription.active", data: { subscription_id: "sub_1" } }));
    mocks.verifyDodoWebhookSignature.mockReturnValue(undefined);
    mocks.dbSelectResult = [{ id: "existing-event-row" }];

    const res = makeRes();
    await webhookHandler(
      { method: "POST", headers: { "webhook-id": "evt_dup_1" } } as unknown as VercelRequest,
      res.res,
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true, duplicate: true });
    expect(mocks.txInsertCalls).toHaveLength(0);
  });

  it("M-5: POST /comparisons reserves full deep-research credits up front and refunds exact cost on job error", async () => {
    const deepCredits = RESEARCH_DEPTH.deep.credits;
    mocks.createComparisonJob.mockRejectedValueOnce(new Error("queue down"));

    const res = makeRes();
    await comparisonsHandler(
      {
        method: "POST",
        body: { query: "Stripe vs Adyen", depth: "deep" },
        headers: {},
      } as unknown as VercelRequest,
      res.res,
    );

    expect(mocks.withRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      "comparison",
      expect.any(Function),
      { cost: deepCredits },
    );
    expect(res.status).toBe(500);
    expect(mocks.refundUsage).toHaveBeenCalledWith("user", "user_1", "comparison", deepCredits);
    expect(mocks.refundMonthlyUsage).toHaveBeenCalledWith("user_1", "comparison", deepCredits);
  });

  it("M-7: getDodoProductId returns null when env var is unset (including orbit)", () => {
    const saved = {
      pulse: process.env.DODO_PULSE_PRODUCT_ID,
      core: process.env.DODO_CORE_PRODUCT_ID,
      orbit: process.env.DODO_ORBIT_PRODUCT_ID,
    };
    delete process.env.DODO_PULSE_PRODUCT_ID;
    delete process.env.DODO_CORE_PRODUCT_ID;
    delete process.env.DODO_ORBIT_PRODUCT_ID;
    try {
      expect(getDodoProductId("pulse")).toBeNull();
      expect(getDodoProductId("core")).toBeNull();
      expect(getDodoProductId("orbit")).toBeNull();

      process.env.DODO_ORBIT_PRODUCT_ID = "pdt_env_orbit";
      expect(getDodoProductId("orbit")).toBe("pdt_env_orbit");
    } finally {
      if (saved.pulse === undefined) delete process.env.DODO_PULSE_PRODUCT_ID;
      else process.env.DODO_PULSE_PRODUCT_ID = saved.pulse;
      if (saved.core === undefined) delete process.env.DODO_CORE_PRODUCT_ID;
      else process.env.DODO_CORE_PRODUCT_ID = saved.core;
      if (saved.orbit === undefined) delete process.env.DODO_ORBIT_PRODUCT_ID;
      else process.env.DODO_ORBIT_PRODUCT_ID = saved.orbit;
    }
  });
});
