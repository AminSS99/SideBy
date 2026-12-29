import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const deps = vi.hoisted(() => ({ auth: vi.fn(), getJob: vi.fn(), db: vi.fn() }));
vi.mock("../../../_lib/auth.js", () => ({ requireAuth: deps.auth }));
vi.mock("../../../_lib/sideby.js", () => ({
  getComparisonJob: deps.getJob, loadPublishEvidence: vi.fn(),
  sendJson: (res: VercelResponse, body: unknown, status = 200) => res.status(status).json(body),
}));
vi.mock("../../../../src/db/index.js", () => ({ createDbClient: deps.db }));
import handler from "./related.js";

const ID = "6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f";
const request = (method = "GET", id = ID) => ({ method, query: { id }, headers: {} }) as unknown as VercelRequest;
function response() {
  const res = { setHeader: vi.fn(), status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  return res;
}
function emptyRows(rows: unknown[] = []) {
  const chain = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn(async () => rows) };
  chain.from.mockReturnValue(chain); chain.where.mockReturnValue(chain); chain.orderBy.mockReturnValue(chain);
  return chain;
}
beforeEach(() => {
  vi.resetAllMocks();
  deps.auth.mockResolvedValue({ userId: "user_a" });
  deps.getJob.mockResolvedValue({ status: "completed", result: { entities: { a: { name: "Paris" }, b: { name: "Tokyo" } }, taxonomy: { category: "place" } } });
  deps.db.mockReturnValue({ select: vi.fn(() => emptyRows()) });
});

describe("related comparison suggestions endpoint", () => {
  it("returns actionable suggestions even without saved matches, without database writes", async () => {
    const res = response();
    await handler(request(), res as unknown as VercelResponse);
    expect(deps.getJob).toHaveBeenCalledWith(ID, "user_a", null, { includeActivity: false });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ mine: [], public: [], suggestions: expect.arrayContaining([expect.objectContaining({ relationType: "scope_refinement", focus: "transport" })]) }));
  });
  it("retains matching saved comparisons alongside the new prompts", async () => {
    const select = vi.fn().mockReturnValueOnce(emptyRows([{ id: "mine", slug: "paris-rome", query: "Paris vs Rome", entityA: "Paris", entityB: "Rome", updatedAt: new Date("2026-12-01T00:00:00Z") }])).mockReturnValue(emptyRows());
    deps.db.mockReturnValue({ select });
    const res = response();
    await handler(request(), res as unknown as VercelResponse);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ mine: [expect.objectContaining({ id: "mine", entityA: "Paris", samePair: false })], suggestions: expect.any(Array) }));
  });

  it("enforces authorization before deriving private context", async () => {
    deps.getJob.mockRejectedValue(Object.assign(new Error("Comparison not found."), { statusCode: 404 }));
    const res = response();
    await handler(request(), res as unknown as VercelResponse);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(deps.db).not.toHaveBeenCalled();
  });
  it("rejects malformed ids before loading results", async () => {
    const res = response();
    await handler(request("GET", "../../private"), res as unknown as VercelResponse);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(deps.getJob).not.toHaveBeenCalled();
  });
  it("rejects creation through the read endpoint", async () => {
    const res = response();
    await handler(request("POST"), res as unknown as VercelResponse);
    expect(res.status).toHaveBeenCalledWith(405);
    expect(deps.auth).not.toHaveBeenCalled();
  });
  it("does not suggest follow-up research from incomplete jobs", async () => {
    deps.getJob.mockResolvedValue({ status: "failed", result: { entities: { a: { name: "Paris" }, b: { name: "Tokyo" } } } });
    const res = response();
    await handler(request(), res as unknown as VercelResponse);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ suggestions: [] }));
  });
});
