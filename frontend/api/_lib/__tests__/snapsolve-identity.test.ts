import { afterEach, expect, it, vi } from "vitest";
vi.mock("../env.js", () => ({ serverEnv: { snapsolveCoreUrl: "https://core.example.test", snapsolveSidebySecret: "fixture-signature-secret" } }));
vi.mock("../log.js", () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));
import { checkSnapSolveEntitlement, resolveSnapSolveWorkspaceSession, createOrLinkSnapSolveWorkspace } from "../snapsolve-core.js";
afterEach(() => vi.unstubAllGlobals());

it.each([undefined, false, true])("sends only explicitly verified identity claims (verified=%s)", async emailVerified => {
  const bodies: Array<{ email_verified: boolean }> = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: unknown, request: RequestInit) => {
    bodies.push(JSON.parse(String(request.body)));
    return new Response(JSON.stringify({}));
  }));
  const identity = { clerkUserId: "user_fixture", email: "unverified@example.test", emailVerified };
  await checkSnapSolveEntitlement(identity);
  await resolveSnapSolveWorkspaceSession(identity);
  await createOrLinkSnapSolveWorkspace({ ...identity, externalWorkspaceId: "ws_fixture", workspaceName: "Fixture" });
  expect(bodies).toHaveLength(3);
  for (const body of bodies) expect(body.email_verified).toBe(emailVerified === true);
});
