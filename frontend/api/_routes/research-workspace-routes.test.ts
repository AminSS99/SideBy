/**
 * Route-level authorization and validation for the research-workspace APIs.
 * Database and auth are mocked; each test asserts the guard fires before any
 * write and that strangers get 404 rather than a hint the resource exists.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

function makeRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown;
  const res = {
    setHeader: (key: string, value: string) => {
      headers[key] = value;
    },
    hasHeader: (key: string) => key in headers,
    status: (code: number) => {
      statusCode = code;
      return res;
    },
    json: (payload: unknown) => {
      body = payload;
      return res;
    },
    end: () => res,
  };
  return {
    res: res as unknown as VercelResponse,
    get status() {
      return statusCode;
    },
    get body() {
      return body as Record<string, unknown>;
    },
  };
}

const COMPARISON_ID = "6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f";
const COLLECTION_ID = "7a1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f";

/** A chainable Drizzle stand-in whose terminal calls resolve to `rows`. */
function chain(rows: unknown[]) {
  const proxy: Record<string, unknown> = {};
  const self = new Proxy(proxy, {
    get(_target, prop) {
      if (prop === "then") return (resolve: (value: unknown) => void) => resolve(rows);
      return () => self;
    },
  });
  return self;
}

const insertSpy = vi.fn();

beforeEach(() => {
  vi.resetModules();
  insertSpy.mockReset();
  vi.doMock("../_lib/auth.js", () => ({ requireAuth: vi.fn().mockResolvedValue({ userId: "user_a" }) }));
  vi.doMock("../_lib/analytics.js", () => ({ captureServerEvent: vi.fn() }));
});

describe("collections", () => {
  it("returns 404 for a collection the caller does not own, before touching items", async () => {
    vi.doMock("../../src/db/index.js", () => ({
      createDbClient: () => ({ select: () => chain([]), insert: (...args: unknown[]) => (insertSpy(...args), chain([])) }),
    }));
    const { default: handler } = await import("./collections.js");
    const r = makeRes();
    await handler({ method: "POST", query: { id: COLLECTION_ID, sub: "items" }, body: { comparisonId: COMPARISON_ID }, headers: {} } as unknown as VercelRequest, r.res);
    expect(r.status).toBe(404);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("validates collection names", async () => {
    vi.doMock("../../src/db/index.js", () => ({ createDbClient: () => ({ select: () => chain([{ value: 0 }]), insert: () => chain([]) }) }));
    const { default: handler } = await import("./collections.js");
    const r = makeRes();
    await handler({ method: "POST", query: {}, body: { name: "   " }, headers: {} } as unknown as VercelRequest, r.res);
    expect(r.status).toBe(400);
  });
});

describe("public collections", () => {
  it("rejects malformed slugs without a database read", async () => {
    const createDbClient = vi.fn();
    vi.doMock("../../src/db/index.js", () => ({ createDbClient }));
    const { default: handler } = await import("./public-collections.js");
    const r = makeRes();
    await handler({ method: "GET", query: { slug: "../../etc" }, headers: {} } as unknown as VercelRequest, r.res);
    expect(r.status).toBe(404);
    expect(createDbClient).not.toHaveBeenCalled();
  });
});

describe("comparison collaboration", () => {
  const notMember = () =>
    vi.doMock("../_lib/comparison-access.js", () => ({
      requireMemberComparison: vi.fn().mockRejectedValue(Object.assign(new Error("Comparison not found."), { statusCode: 404 })),
      comparisonTitle: () => "",
      entityName: () => "",
    }));

  it("hides votes from non-members", async () => {
    notMember();
    vi.doMock("../../src/db/index.js", () => ({ createDbClient: () => ({ insert: (...args: unknown[]) => (insertSpy(...args), chain([])) }) }));
    const { default: handler } = await import("./comparisons/[id]/votes.js");
    const r = makeRes();
    await handler({ method: "PUT", query: { id: COMPARISON_ID }, body: { choice: "a" }, headers: {} } as unknown as VercelRequest, r.res);
    expect(r.status).toBe(404);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("only flags facts that exist in the research record", async () => {
    vi.doMock("../_lib/comparison-access.js", () => ({
      requireMemberComparison: vi.fn().mockResolvedValue({
        id: COMPARISON_ID,
        clerkUserId: "user_a",
        status: "completed",
        result: { entities: { a: { name: "A" }, b: { name: "B" } }, categories: [{ name: "Battery", winner: "a", facts: [{ entity: "a", label: "Battery", value: "5000 mAh" }] }], sources: [] },
      }),
      comparisonTitle: () => "A vs B",
    }));
    vi.doMock("../_lib/db-auth.js", () => ({ canMutateComparison: vi.fn().mockResolvedValue(true) }));
    vi.doMock("../../src/db/index.js", () => ({ createDbClient: () => ({ insert: (...args: unknown[]) => (insertSpy(...args), chain([])) }) }));
    const { default: handler } = await import("./comparisons/[id]/fact-flags.js");
    const r = makeRes();
    await handler(
      { method: "POST", query: { id: COMPARISON_ID }, body: { entity: "b", factLabel: "Battery", reason: "incorrect" }, headers: {} } as unknown as VercelRequest,
      r.res,
    );
    expect(r.status).toBe(404);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("refuses an any-change price alert when no price is cited", async () => {
    vi.doMock("../_lib/comparison-access.js", () => ({
      requireMemberComparison: vi.fn().mockResolvedValue({
        id: COMPARISON_ID,
        status: "completed",
        result: { entities: { a: { name: "A" }, b: { name: "B" } }, categories: [], sources: [] },
      }),
      comparisonTitle: () => "A vs B",
      entityName: () => "A",
    }));
    vi.doMock("../../src/db/index.js", () => ({
      createDbClient: () => ({ select: () => chain([{ value: 0 }]), insert: (...args: unknown[]) => (insertSpy(...args), chain([])) }),
    }));
    const { default: handler } = await import("./price-alerts.js");
    const r = makeRes();
    await handler(
      { method: "POST", query: {}, body: { comparisonId: COMPARISON_ID, entity: "a", condition: "any_change" }, headers: {} } as unknown as VercelRequest,
      r.res,
    );
    expect(r.status).toBe(422);
    expect(r.body.code).toBe("NO_CITED_PRICE");
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("requires a target for threshold alerts", async () => {
    vi.doMock("../../src/db/index.js", () => ({ createDbClient: () => ({}) }));
    const { default: handler } = await import("./price-alerts.js");
    const r = makeRes();
    await handler(
      { method: "POST", query: {}, body: { comparisonId: COMPARISON_ID, entity: "a", condition: "below" }, headers: {} } as unknown as VercelRequest,
      r.res,
    );
    expect(r.status).toBe(400);
  });
});

describe("preferences", () => {
  it("rejects invalid currencies", async () => {
    vi.doMock("../../src/db/index.js", () => ({ createDbClient: () => ({ select: () => chain([]), insert: (...args: unknown[]) => (insertSpy(...args), chain([])) }) }));
    const { default: handler } = await import("./preferences.js");
    const r = makeRes();
    await handler({ method: "PUT", query: {}, body: { currency: "dollars" }, headers: {} } as unknown as VercelRequest, r.res);
    expect(r.status).toBe(400);
    expect(insertSpy).not.toHaveBeenCalled();
  });
});

describe("templates", () => {
  it("requires both {a} and {b} slots", async () => {
    vi.doMock("../_lib/db-auth.js", () => ({ canAccessWorkspace: vi.fn(), getAccessibleWorkspaces: vi.fn().mockResolvedValue([]) }));
    vi.doMock("../../src/db/index.js", () => ({ createDbClient: () => ({ select: () => chain([{ value: 0 }]), insert: (...args: unknown[]) => (insertSpy(...args), chain([])) }) }));
    const { default: handler } = await import("./comparison-templates.js");
    const r = makeRes();
    await handler({ method: "POST", query: {}, body: { name: "Phones", queryPattern: "{a} phones" }, headers: {} } as unknown as VercelRequest, r.res);
    expect(r.status).toBe(400);
    expect(String(r.body.error)).toContain("{a} and {b}");
    expect(insertSpy).not.toHaveBeenCalled();
  });
});
