import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../env.js", () => ({
  serverEnv: {
    snapsolveCoreUrl: "https://core.example.test",
    snapsolveSidebySecret: "compatibility-test-secret",
  },
}));
vi.mock("../log.js", () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));

import { checkSnapSolveEntitlement, resolveSnapSolveWorkspaceSession } from "../snapsolve-core.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Core bridge rollout compatibility", () => {
  it.each([undefined, "false"])("keeps v1 session resolution with auto-link disabled when flag is %s", async (flag) => {
    vi.stubEnv("SNAPSOLVE_CORE_BRIDGE_V2_ENABLED", flag);
    const session = { snapsolve_user_id: "ss_test", workspace: null, products: [], reason: null };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(session)));
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveSnapSolveWorkspaceSession({
      clerkUserId: "user_test", autoLinkPersonal: false,
    })).toEqual(session);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://core.example.test/api/core/v1/workspaces/resolve");
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty("x-snapsolve-signature-version");
  });

  it("does not auto-link on the default v1 path even when callers request it", async () => {
    vi.stubEnv("SNAPSOLVE_CORE_BRIDGE_V2_ENABLED", undefined);
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveSnapSolveWorkspaceSession({
      clerkUserId: "user_test", autoLinkPersonal: true,
    })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/core/v1/workspaces/resolve");
  });

  it("keeps v1 entitlement checks for canonical UUID workspaces by default", async () => {
    vi.stubEnv("SNAPSOLVE_CORE_BRIDGE_V2_ENABLED", undefined);
    const entitlement = { allowed: false, reason: "subscription_inactive", plan: "flow" };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(entitlement)));
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkSnapSolveEntitlement({
      clerkUserId: "user_test", workspaceId: "33333333-3333-4333-8333-333333333333",
    })).toEqual(entitlement);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/core/v1/entitlements/check");
  });

  it("uses explicit v2 opt-in without auto-linking an empty session when disabled", async () => {
    vi.stubEnv("SNAPSOLVE_CORE_BRIDGE_V2_ENABLED", "true");
    const session = { snapsolve_user_id: "ss_test", default_workspace_id: null, workspaces: [] };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(session)));
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveSnapSolveWorkspaceSession({
      clerkUserId: "user_test", autoLinkPersonal: false,
    })).toEqual(session);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/core/v2/workspaces/resolve");
    expect(fetchMock.mock.calls[0][1].headers["x-snapsolve-signature-version"]).toBe("2");
  });

  it.each([401, 403, 404, 503])("does not switch protocol or link on v2 resolution failure %s", async (status) => {
    vi.stubEnv("SNAPSOLVE_CORE_BRIDGE_V2_ENABLED", "true");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveSnapSolveWorkspaceSession({
      clerkUserId: "user_test", autoLinkPersonal: true,
    })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 404])("does not retry v2 entitlement failure %s under v1", async (status) => {
    vi.stubEnv("SNAPSOLVE_CORE_BRIDGE_V2_ENABLED", "true");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkSnapSolveEntitlement({
      clerkUserId: "user_test", workspaceId: "33333333-3333-4333-8333-333333333333",
    })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
