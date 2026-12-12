import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const deps = vi.hoisted(() => ({
  auth: vi.fn(), access: vi.fn(), lock: vi.fn(), resolve: vi.fn(), select: vi.fn(), update: vi.fn(),
  rows: [] as unknown[][],
}));
vi.mock("../../../_lib/auth.js", () => ({ requireAuth: deps.auth }));
vi.mock("../../../_lib/db-auth.js", () => ({ canAccessComparison: deps.access }));
vi.mock("../../../_lib/redis.js", () => ({ redisAcquireLock: deps.lock }));
vi.mock("../../../_lib/entity-images/index.js", () => ({ imagesEnabled: () => true, resolveEntityImages: deps.resolve }));
vi.mock("../../../_lib/route-guard.js", () => ({
  withRateLimit: (_req: unknown, _res: unknown, _action: unknown, handler: () => Promise<unknown>) => handler(),
}));
vi.mock("../../../_lib/sideby.js", () => ({
  sendJson: (res: VercelResponse, body: unknown, status = 200) => res.status(status).json(body),
}));
vi.mock("../../../../src/db/index.js", () => ({
  createDbClient: () => ({
    select: deps.select,
    update: () => ({ set: (value: unknown) => { deps.update(value); return { where: async () => [] }; } }),
  }),
}));
import handler from "./images.js";

const request = { method: "POST", query: { id: "6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f" }, headers: {} } as unknown as VercelRequest;
const entities = { a: { name: "Vue" }, b: { name: "React" } };
function response() {
  const res = { setHeader: vi.fn(), status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  return res;
}
beforeEach(() => {
  vi.resetAllMocks();
  deps.rows.length = 0;
  deps.auth.mockResolvedValue({ userId: "owner" });
  deps.access.mockResolvedValue(true);
  deps.lock.mockResolvedValue(true);
  deps.resolve.mockResolvedValue([[], []]);
  deps.select.mockImplementation(() => {
    const rows = deps.rows.shift() ?? [];
    const chain = {
      from: () => chain, where: () => chain, limit: async () => rows,
      then: (done: (value: unknown[]) => unknown) => Promise.resolve(rows).then(done),
    };
    return chain;
  });
});

describe("typed image backfill", () => {
  it("passes persisted entity types unchanged to the same resolver/cache context", async () => {
    deps.rows.push([{ status: "completed", result: {
      entities: { a: { name: "Vue", type: "JavaScript framework" }, b: { name: "React", type: "JavaScript library" } },
      taxonomy: { category: "developer_tool" },
    } }]);
    const res = response();
    await handler(request, res as unknown as VercelResponse);
    expect(deps.resolve).toHaveBeenCalledWith({
      entities: [
        { name: "Vue", type: "JavaScript framework", category: "developer_tool" },
        { name: "React", type: "JavaScript library", category: "developer_tool" },
      ],
      userId: "owner",
    });
    expect(deps.select).toHaveBeenCalledTimes(1);
  });

  it("recovers legacy detected types by matching names, not row order", async () => {
    deps.rows.push([{ status: "completed", result: { entities } }], [
      { name: "React", metadata: { detectedType: "JavaScript library" } },
      { name: "Vue", metadata: { detectedType: "JavaScript framework" } },
    ]);
    const res = response();
    await handler(request, res as unknown as VercelResponse);
    expect(deps.resolve).toHaveBeenCalledWith(expect.objectContaining({ entities: [
      { name: "Vue", type: "JavaScript framework", category: undefined },
      { name: "React", type: "JavaScript library", category: undefined },
    ] }));
    expect(deps.update).toHaveBeenCalledTimes(1);
  });

  it("never performs an untyped lookup when legacy metadata is unavailable or belongs to another entity", async () => {
    deps.rows.push([{ status: "completed", result: { entities } }], [{ name: "Other", metadata: { detectedType: "city" } }]);
    const res = response();
    await handler(request, res as unknown as VercelResponse);
    expect(deps.resolve).not.toHaveBeenCalled();
    expect(deps.update).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: "resolved", images: { a: [], b: [] } }));
  });

  it("only fetches the missing side and preserves an existing photo", async () => {
    const photo = {
      url: "https://example.com/vue.jpg", role: "product", alt: "Vue image",
      source: "Commons", sourceUrl: "https://example.com/vue", fetchedAt: "2026-12-12",
    };
    deps.rows.push([{ status: "completed", result: { entities: {
      a: { name: "Vue", type: "framework", images: [photo] },
      b: { name: "React", type: "library" },
    } } }]);
    const res = response();
    await handler(request, res as unknown as VercelResponse);
    expect(deps.resolve).toHaveBeenCalledWith(expect.objectContaining({ entities: [
      { name: "React", type: "library", category: undefined },
    ] }));
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ images: { a: [photo], b: [] } }));
  });

  it("does not re-run a completed image check that returned none", async () => {
    deps.rows.push([{ status: "completed", result: { entities, imagesCheckedAt: "2026-12-10T20:00:00Z" } }]);
    const res = response();
    await handler(request, res as unknown as VercelResponse);
    expect(deps.resolve).not.toHaveBeenCalled();
    expect(deps.lock).not.toHaveBeenCalled();
    expect(deps.update).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: "skipped" }));
  });

  it("authorizes before reading entity metadata or dispatching lookups", async () => {
    deps.access.mockResolvedValue(false);
    const res = response();
    await handler(request, res as unknown as VercelResponse);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(deps.select).not.toHaveBeenCalled();
    expect(deps.resolve).not.toHaveBeenCalled();
  });
});
