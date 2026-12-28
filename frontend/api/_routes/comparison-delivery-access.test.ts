import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import type { DbClient } from "../../src/db/index.js";
import type { priceAlerts } from "../../src/db/schema.js";

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  member: vi.fn(),
  push: vi.fn(),
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  set: vi.fn(),
}));
vi.mock("../_lib/db-auth.js", () => ({ canAccessComparisonAsMember: mocks.access }));
vi.mock("../_lib/auth.js", () => ({ requireAuth: async () => ({ userId: "user_member" }) }));
vi.mock("../_lib/comparison-access.js", () => ({
  requireMemberComparison: mocks.member,
  comparisonTitle: () => "A vs B",
  entityName: () => "A",
}));
vi.mock("../_lib/push.js", () => ({ notifyUserOfComparisonEvent: mocks.push }));
vi.mock("../_lib/log.js", () => ({ logger: { warn: vi.fn() } }));
vi.mock("../_lib/analytics.js", () => ({ captureServerEvent: vi.fn() }));
vi.mock("../_lib/sideby.js", () => ({
  sendJson: (res: VercelResponse, data: unknown, status = 200) => res.status(status).json(data),
}));
vi.mock("../../src/db/index.js", () => ({
  createDbClient: () => ({ select: mocks.select, insert: mocks.insert, update: mocks.update }),
}));

import { evaluateAlerts } from "../_lib/price-alerts.js";
import { createNotification } from "../_lib/notifications.js";
import priceAlertsHandler from "./price-alerts.js";

function chain(rows: unknown[]) {
  const result: Record<string, unknown> = {};
  const proxy = new Proxy(result, {
    get(_target, prop) {
      if (prop === "then") return (resolve: (value: unknown) => void) => resolve(rows);
      return () => proxy;
    },
  });
  return proxy;
}

const comparisonId = "11111111-1111-4111-8111-111111111111";
const alert = {
  id: "22222222-2222-4222-8222-222222222222",
  userId: "user_member",
  comparisonId,
  entity: "a",
  entityName: "A",
  condition: "below",
  targetAmount: "20.00",
  currency: "USD",
  baselineAmount: "30.00",
  lastSeenAmount: "30.00",
  lastSeenCurrency: "USD",
  lastSeenPeriod: "month",
  lastCheckedAt: null,
  triggeredAt: null,
  status: "active",
  createdAt: new Date("2026-12-01"),
  updatedAt: new Date("2026-12-01"),
} as typeof priceAlerts.$inferSelect;

const db = () => ({ select: mocks.select, insert: mocks.insert, update: mocks.update }) as unknown as DbClient;
function response() {
  let status = 200;
  let body: unknown;
  const res = {
    status: (code: number) => { status = code; return res; },
    json: (value: unknown) => { body = value; return res; },
  };
  return { res: res as unknown as VercelResponse, status: () => status, body: () => body };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.access.mockResolvedValue(false);
  mocks.select.mockReturnValue(chain([]));
  mocks.insert.mockReturnValue(chain([{ id: "notification_test" }]));
  mocks.set.mockReturnValue(chain([]));
  mocks.update.mockReturnValue({ set: mocks.set });
  mocks.member.mockRejectedValue(Object.assign(new Error("Comparison not found."), { statusCode: 404 }));
});

describe("current comparison access for alerts and notification recipients", () => {
  it("pauses inaccessible alerts before loading current research or sending notifications", async () => {
    mocks.select.mockReturnValueOnce(chain([{ id: comparisonId, clerkUserId: "other_user", workspaceId: null }]));
    expect(await evaluateAlerts(db(), [alert])).toEqual({ checked: 0, triggered: 0 });
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ status: "paused" }));
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("still evaluates cited prices and delivers alerts for current members", async () => {
    mocks.access.mockResolvedValue(true);
    mocks.select
      .mockReturnValueOnce(chain([{ id: comparisonId, clerkUserId: "user_member", workspaceId: null }]))
      .mockReturnValueOnce(chain([{
        id: comparisonId,
        result: {
          entities: { a: { name: "A" }, b: { name: "B" } },
          categories: [{ name: "Pricing", facts: [{ entity: "a", label: "Price", value: "$10 per month", sourceUrl: "https://vendor.example/pricing" }] }],
          sources: [],
        },
      }]));
    expect(await evaluateAlerts(db(), [alert])).toEqual({ checked: 1, triggered: 1 });
    expect(mocks.insert).toHaveBeenCalledTimes(1);
    expect(mocks.push).toHaveBeenCalledTimes(1);
  });

  it.each(["team_vote", "fact_flag"] as const)("does not persist %s notifications for a departed recipient", async kind => {
    expect(await createNotification(db(), {
      userId: "departed_creator", kind, title: "Updated team comparison", metadata: { comparisonId },
    })).toBe(false);
    expect(mocks.access).toHaveBeenCalledWith(expect.anything(), "departed_creator", comparisonId);
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("still stores comparison notifications for authorized recipients", async () => {
    mocks.access.mockResolvedValue(true);
    expect(await createNotification(db(), {
      userId: "current_member", kind: "team_vote", title: "Updated team comparison", metadata: { comparisonId },
    })).toBe(true);
    expect(mocks.insert).toHaveBeenCalledTimes(1);
  });

  it("omits inaccessible alert titles and refreshed prices from listing", async () => {
    mocks.select.mockReturnValue(chain([{ alert, query: "Private updated query", result: { entities: { a: { name: "Private A" }, b: { name: "Private B" } } } }]));
    const r = response();
    await priceAlertsHandler({ method: "GET", query: {}, headers: {} } as unknown as VercelRequest, r.res);
    expect(r.status()).toBe(200);
    expect(r.body()).toEqual({ alerts: [] });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("does not reactivate an alert whose comparison is no longer accessible", async () => {
    mocks.select.mockReturnValue(chain([alert]));
    const r = response();
    await priceAlertsHandler({
      method: "PATCH", query: { id: alert.id }, body: { status: "active" }, headers: {},
    } as unknown as VercelRequest, r.res);
    expect(r.status()).toBe(404);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
