import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, createHmac, hkdfSync } from "node:crypto";

const state = vi.hoisted(() => ({
  getUser: vi.fn(),
  dbSelect: vi.fn(),
}));

vi.mock("@clerk/backend", () => ({
  createClerkClient: () => ({
    users: {
      getUser: state.getUser,
    },
  }),
}));

vi.mock("../env.js", () => ({
  serverEnv: {
    snapsolveCoreUrl: "https://core.example.test",
    snapsolveSidebySecret: "super-secret-for-hkdf-v2-tests",
  },
}));

vi.mock("../log.js", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

vi.mock("../../../src/db/index.js", () => ({
  createDbClient: () => ({
    select: state.dbSelect,
  }),
}));

import { lookupClerkEmailVerification } from "../clerk-email.js";
import {
  checkSnapSolveEntitlement,
  resolveSnapSolveWorkspaceSession,
} from "../snapsolve-core.js";
import { resolveSubscriptionState } from "../subscription.js";

describe("SideBy Core v2 parity, personal workspace auto-link & real email verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SNAPSOLVE_CORE_URL", "https://core.example.test");
    vi.stubEnv("SNAPSOLVE_SIDEBY_SECRET", "super-secret-for-hkdf-v2-tests");
    vi.stubEnv("SNAPSOLVE_CORE_BRIDGE_V2_ENABLED", "true");
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_clerk");
    vi.stubEnv("SIDEBY_COMPED_BUSINESS_USER_IDS", "");
    state.dbSelect.mockReturnValue({
      from: () => ({
        where: () => ({
          limit: async () => [{ email: "owner@example.test" }],
        }),
      }),
    });
    state.getUser.mockResolvedValue({
      primaryEmailAddressId: "em_1",
      emailAddresses: [
        { id: "em_1", emailAddress: "owner@example.test", verification: { status: "verified" } },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("never fabricates emailVerified when Clerk says unverified or throws", async () => {
    state.getUser.mockResolvedValueOnce({
      primaryEmailAddressId: "em_1",
      emailAddresses: [
        { id: "em_1", emailAddress: "owner@example.test", verification: { status: "unverified" } },
      ],
    });

    expect(await lookupClerkEmailVerification("user_123", "owner@example.test")).toEqual({
      email: "owner@example.test",
      emailVerified: false,
    });

    state.getUser.mockRejectedValueOnce(new Error("Clerk down"));
    expect(await lookupClerkEmailVerification("user_123", "owner@example.test")).toEqual({
      email: "owner@example.test",
      emailVerified: false,
    });

    expect(await lookupClerkEmailVerification("user_123", "owner@example.test")).toEqual({
      email: "owner@example.test",
      emailVerified: true,
    });
  });

  it("uses Core v2 HKDF-SHA256 signing for /api/core/v2/workspaces/resolve and never calls broken v1/workspaces/resolve", async () => {
    const calls: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown, init?: RequestInit) => {
        calls.push({
          url: String(url),
          headers: (init?.headers ?? {}) as Record<string, string>,
          body: String(init?.body ?? ""),
        });
        return new Response(
          JSON.stringify({
            snapsolve_user_id: "ss_user_1",
            default_workspace_id: "11111111-1111-4111-8111-111111111111",
            workspaces: [
              {
                workspace_id: "11111111-1111-4111-8111-111111111111",
                name: "Personal",
                slug: "personal",
                role: "owner",
                plan: "pulse",
                product_enabled: true,
              },
            ],
          }),
          { status: 200 },
        );
      }),
    );

    const session = await resolveSnapSolveWorkspaceSession({
      clerkUserId: "user_v2_1",
      email: "owner@example.test",
      emailVerified: true,
      autoLinkPersonal: true,
    });

    expect(session).toBeTruthy();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://core.example.test/api/core/v2/workspaces/resolve");
    expect(calls[0].url).not.toContain("/v1/workspaces/resolve");
    expect(calls[0].headers["x-snapsolve-signature-version"]).toBe("2");
    expect(calls[0].headers["x-snapsolve-nonce"]).toBeTruthy();

    // Verify HKDF-SHA256 signature matches SnapSolve Core v2 verifier.
    const bodyHash = createHash("sha256").update(calls[0].body, "utf8").digest("hex");
    const signingString = [
      "snapsolve-core-request-v2",
      "POST",
      "workspaces/resolve",
      "sideby",
      calls[0].headers["x-snapsolve-timestamp"],
      calls[0].headers["x-snapsolve-nonce"],
      bodyHash,
    ].join("\n");
    const requestKey = Buffer.from(
      hkdfSync(
        "sha256",
        Buffer.from("super-secret-for-hkdf-v2-tests", "utf8"),
        Buffer.from("snapsolve-core-hkdf-v2", "utf8"),
        Buffer.from("snapsolve-core/v2/request", "utf8"),
        32,
      ),
    );
    const expectedSig = `sha256=${createHmac("sha256", requestKey).update(signingString).digest("hex")}`;
    expect(calls[0].headers["x-snapsolve-signature"]).toBe(expectedSig);
  });

  it("auto-links personal SideBy workspace via /api/core/v1/workspaces and resolves trialing entitlement via Core v2", async () => {
    const workspaceId = "22222222-2222-4222-8222-222222222222";
    const urls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        urls.push(u);

        if (u.endsWith("/api/core/v1/entitlements/check")) {
          return new Response(
            JSON.stringify({
              allowed: false,
              snapsolve_user_id: "ss_u_1",
              workspace_id: null,
              product: "sideby",
              feature: "comparison",
              source: null,
              plan: null,
              reason: "workspace_required",
            }),
            { status: 200 },
          );
        }

        if (u.endsWith("/api/core/v2/workspaces/resolve")) {
          const priorResolutions = urls.filter((x) => x.endsWith("/api/core/v2/workspaces/resolve")).length;
          if (priorResolutions === 1) {
            return new Response(JSON.stringify({
              snapsolve_user_id: "ss_u_1",
              default_workspace_id: null,
              workspaces: [],
            }), { status: 200 });
          }
          return new Response(
            JSON.stringify({
              snapsolve_user_id: "ss_u_1",
              default_workspace_id: workspaceId,
              workspaces: [
                {
                  workspace_id: workspaceId,
                  name: "Personal Workspace",
                  slug: "personal",
                  role: "owner",
                  plan: "pulse",
                  product_enabled: true,
                },
              ],
            }),
            { status: 200 },
          );
        }

        if (u.endsWith("/api/core/v1/workspaces")) {
          return new Response(
            JSON.stringify({
              status: "linked",
              workspace_id: workspaceId,
              workspace_slug: "personal",
              snapsolve_user_id: "ss_u_1",
              product: "sideby",
              external_workspace_id: "user_personal_1",
              ecosystem_products: ["sideby", "orizonte"],
              created: false,
              linked: true,
            }),
            { status: 200 },
          );
        }

        if (u.endsWith("/api/core/v2/entitlements/check")) {
          return new Response(
            JSON.stringify({
              allowed: true,
              snapsolve_user_id: "ss_u_1",
              workspace_id: workspaceId,
              product: "sideby",
              feature: "comparison",
              source: "subscription",
              plan: "pulse",
              reason: "enabled",
              subscription_status: "trialing",
              cancel_at_period_end: false,
              current_period_end: "2026-12-20T00:00:00.000Z",
              trial_ends_at: "2026-12-11T00:00:00.000Z",
              grace_ends_at: null,
            }),
            { status: 200 },
          );
        }

        return new Response("Not found", { status: 404 });
      }),
    );

    const stateResult = await resolveSubscriptionState({
      userId: "user_personal_1",
      feature: "comparison",
    });

    expect(urls).toEqual([
      "https://core.example.test/api/core/v1/entitlements/check",
      "https://core.example.test/api/core/v2/workspaces/resolve",
      "https://core.example.test/api/core/v1/workspaces",
      "https://core.example.test/api/core/v2/workspaces/resolve",
      "https://core.example.test/api/core/v2/entitlements/check",
    ]);
    expect(stateResult).toMatchObject({
      plan: "pro",
      source: "snapsolve_workspace",
      status: "trialing",
      trialEndsAt: "2026-12-11T00:00:00.000Z",
      currentPeriodEnd: "2026-12-20T00:00:00.000Z",
      cancelAtPeriodEnd: false,
      canManageBilling: true,
      snapsolveWorkspace: {
        id: workspaceId,
        name: "Personal Workspace",
        plan: "pulse",
      },
      entitlement: {
        allowed: true,
        workspaceId,
      },
    });
  });

  it("calls /api/core/v2/entitlements/check directly when workspaceId is a canonical UUID", async () => {
    const workspaceId = "33333333-3333-4333-8333-333333333333";
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          allowed: false,
          snapsolve_user_id: "ss_u_2",
          workspace_id: workspaceId,
          product: "sideby",
          feature: "*",
          source: "subscription",
          plan: "flow",
          reason: "subscription_inactive",
          subscription_status: "canceled",
          cancel_at_period_end: false,
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await checkSnapSolveEntitlement({
      clerkUserId: "user_2",
      email: "owner@example.test",
      emailVerified: false,
      workspaceId,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe(
      "https://core.example.test/api/core/v2/entitlements/check",
    );
    expect(res?.subscription_status).toBe("canceled");
  });
});
