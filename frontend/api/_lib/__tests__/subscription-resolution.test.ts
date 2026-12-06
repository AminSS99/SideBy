import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ entitlement: vi.fn(), session: vi.fn(), select: vi.fn() }));
vi.mock("../snapsolve-core.js", () => ({ checkSnapSolveEntitlement: state.entitlement, resolveSnapSolveWorkspaceSession: state.session }));
vi.mock("../../../src/db/index.js", () => ({ createDbClient: () => ({ select: state.select }) }));
vi.mock("../log.js", () => ({ logger: { warn: vi.fn() } }));
import { resolveSubscriptionState } from "../subscription.js";

const entitlement = { allowed: true, product: "sideby", feature: "comparison", plan: "orbit", source: "billing", workspace_id: "core-ws", snapsolve_user_id: "core-user" };
const product = { slug: "sideby", name: "SideBy", tagline: null, icon_url: null, launch_url: null, status: "active", enabled: true, entitlement: { allowed: true, plan: "core", reason: null, source: "billing" } };
const session = { product: "sideby", snapsolve_user_id: "core-user", workspace: { id: "core-ws", name: "Workspace", slug: "ws", plan: "orbit" }, products: [product], reason: null };

beforeEach(() => {
  vi.stubEnv("SNAPSOLVE_CORE_URL", "https://core.example.test");
  vi.stubEnv("SNAPSOLVE_SIDEBY_SECRET", "fixture-secret");
  vi.stubEnv("SIDEBY_COMPED_BUSINESS_USER_IDS", "");
  vi.stubEnv("DODO_PRO_PRODUCT_ID", "legacy-pro");
  state.entitlement.mockReset().mockResolvedValue(null);
  state.session.mockReset().mockResolvedValue(null);
  state.select.mockReset().mockImplementation((fields: Record<string, unknown>) => ({ from: () => ({ where: () => ({ limit: async () => "email" in fields ? [{ email: "fixture@example.test" }] : [{ plan: "business", status: "active", planId: "legacy-pro" }] }) }) }));
});

describe("central subscription authority", () => {
  it("never grants legacy paid access when the bridge is absent", async () => {
    vi.stubEnv("SNAPSOLVE_CORE_URL", "");
    vi.stubEnv("SNAPSOLVE_SIDEBY_SECRET", "");
    const result = await resolveSubscriptionState({ userId: "user_fixture", orgId: "org_fixture" });
    expect(result).toMatchObject({ plan: "free", source: "free_fallback" });
    expect(state.select).not.toHaveBeenCalled();
  });
  it("a denied entitlement cannot keep paid limits or fall back to a workspace", async () => {
    state.entitlement.mockResolvedValue({ ...entitlement, allowed: false });
    state.session.mockResolvedValue(session);
    const result = await resolveSubscriptionState({ userId: "user_fixture" });
    expect(result.plan).toBe("free");
    expect(result.entitlement?.allowed).toBe(false);
    expect(result.limits.comparisonsPerDay).toBe(5);
    expect(state.session).not.toHaveBeenCalled();
  });
  it.each([
    { products: [] },
    { products: [{ ...product, enabled: false }] },
    { products: [{ ...product, entitlement: null }] },
    { products: [{ ...product, entitlement: { ...product.entitlement, allowed: false } }] },
  ])("does not infer access from a paid workspace without an enabled allowed product: %j", async override => {
    state.session.mockResolvedValue({ ...session, ...override });
    expect((await resolveSubscriptionState({ userId: "user_fixture" })).plan).toBe("free");
  });
  it("uses an allowed matching central entitlement", async () => {
    state.entitlement.mockResolvedValue(entitlement);
    expect(await resolveSubscriptionState({ userId: "user_fixture" })).toMatchObject({ plan: "business", source: "snapsolve_entitlement" });
  });
  it.each([{ product: "another-product" }, { feature: "team" }, { allowed: "false" }])("rejects a mismatched or malformed entitlement: %j", async override => {
    state.entitlement.mockResolvedValue({ ...entitlement, ...override });
    expect((await resolveSubscriptionState({ userId: "user_fixture" })).plan).toBe("free");
  });
  it("can use an explicitly allowed product entitlement from the workspace session", async () => {
    state.session.mockResolvedValue(session);
    expect(await resolveSubscriptionState({ userId: "user_fixture" })).toMatchObject({ plan: "team", source: "snapsolve_workspace" });
  });
});
