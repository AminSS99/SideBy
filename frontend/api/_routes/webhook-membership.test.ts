import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const state = vi.hoisted(() => ({ member: false, orgId: "org_team" as string | null, mutate: vi.fn() }));
vi.mock("../_lib/auth.js", () => ({ requireAuth: async () => ({ userId: "user_creator" }) }));
vi.mock("../_lib/sideby.js", () => ({
  sendJson: (res: VercelResponse, body: unknown, status = 200) => res.status(status).json(body),
}));
vi.mock("../../src/db/index.js", () => ({
  createDbClient: () => ({
    select: () => ({ from: (table: unknown) => ({ where: () => ({ limit: async () => {
      const tableName = (table as { [key: symbol]: unknown })[Symbol.for("drizzle:Name")];
      if (tableName === "memberships") return state.member ? [{ id: "membership" }] : [];
      return [{ id: "sub", userId: "user_creator", organizationId: state.orgId }];
    } }) }) }),
    delete: () => ({ where: state.mutate }),
  }),
}));
import handler from "./webhooks/subscriptions/[id].js";

async function removeWebhook(method = "DELETE") {
  const res = {
    statusCode: 200,
    status(code: number) { this.statusCode = code; return this; },
    json: vi.fn(),
  };
  await handler({ method, query: { id: "sub" }, body: { url: "https://example.com/new-hook" } } as unknown as VercelRequest, res as unknown as VercelResponse);
  return res.statusCode;
}

describe("organization webhook creator authorization", () => {
  beforeEach(() => { state.member = false; state.orgId = "org_team"; state.mutate.mockClear(); });

  it.each(["DELETE", "PATCH"])("denies %s by a removed organization member even when they created the webhook", async (method) => {
    expect(await removeWebhook(method)).toBe(403);
    expect(state.mutate).not.toHaveBeenCalled();
  });

  it("allows the creator while they remain a member of the webhook's organization", async () => {
    state.member = true;
    expect(await removeWebhook()).toBe(200);
    expect(state.mutate).toHaveBeenCalledOnce();
  });

  it("preserves personal-webhook ownership without organization membership", async () => {
    state.orgId = null;
    expect(await removeWebhook()).toBe(200);
    expect(state.mutate).toHaveBeenCalledOnce();
  });
});
