import { describe, expect, it, vi } from "vitest";
import type { DbClient } from "../../../src/db/index.js";
import {
  canAccessComparison,
  canAccessComparisonAsMember,
  canMutateComparison,
} from "../db-auth.js";

function makeSequentialDb(rows: unknown[][]): DbClient {
  const queue = [...rows];
  const limit = vi.fn(async () => queue.shift() ?? []);
  return {
    select: () => ({
      from: () => ({
        where: () => ({ limit }),
      }),
    }),
  } as unknown as DbClient;
}

describe("comparison authorization with workspace and org membership", () => {
  it("denies a departed org member who created a private org-workspace comparison", async () => {
    const comp = {
      id: "cmp_org_1",
      clerkUserId: "user_creator",
      workspaceId: "ws_org_1",
      visibility: "private",
    };
    const ws = { id: "ws_org_1", ownerType: "org", ownerId: "org_1" };

    expect(
      await canAccessComparison(makeSequentialDb([[comp], [ws], []]), "user_creator", "cmp_org_1"),
    ).toBe(false);
    expect(
      await canAccessComparisonAsMember(
        makeSequentialDb([[comp], [ws], []]),
        "user_creator",
        "cmp_org_1",
      ),
    ).toBe(false);
    expect(
      await canMutateComparison(makeSequentialDb([[comp], [ws], []]), "user_creator", "cmp_org_1"),
    ).toBe(false);
  });

  it("allows a current org member who created the comparison to read and mutate it", async () => {
    const comp = {
      id: "cmp_org_1",
      clerkUserId: "user_creator",
      workspaceId: "ws_org_1",
      visibility: "private",
    };
    const ws = { id: "ws_org_1", ownerType: "org", ownerId: "org_1" };
    const mem = { userId: "user_creator", organizationId: "org_1", role: "member" };

    expect(
      await canAccessComparison(makeSequentialDb([[comp], [ws], [mem]]), "user_creator", "cmp_org_1"),
    ).toBe(true);
    expect(
      await canAccessComparisonAsMember(
        makeSequentialDb([[comp], [ws], [mem]]),
        "user_creator",
        "cmp_org_1",
      ),
    ).toBe(true);
    expect(
      await canMutateComparison(makeSequentialDb([[comp], [ws], [mem]]), "user_creator", "cmp_org_1"),
    ).toBe(true);
  });

  it("allows a current org admin who did not create the comparison to mutate it", async () => {
    const comp = {
      id: "cmp_org_1",
      clerkUserId: "user_creator",
      workspaceId: "ws_org_1",
      visibility: "private",
    };
    const ws = { id: "ws_org_1", ownerType: "org", ownerId: "org_1" };
    const adminMem = { userId: "user_admin", organizationId: "org_1", role: "admin" };

    expect(
      await canMutateComparison(makeSequentialDb([[comp], [ws], [adminMem]]), "user_admin", "cmp_org_1"),
    ).toBe(true);
  });

  it("allows a non-admin org member to read an org comparison, but blocks mutation", async () => {
    const comp = {
      id: "cmp_org_1",
      clerkUserId: "user_creator",
      workspaceId: "ws_org_1",
      visibility: "private",
    };
    const ws = { id: "ws_org_1", ownerType: "org", ownerId: "org_1" };
    const member = { userId: "user_teammate", organizationId: "org_1", role: "member" };

    expect(
      await canAccessComparison(
        makeSequentialDb([[comp], [ws], [member]]),
        "user_teammate",
        "cmp_org_1",
      ),
    ).toBe(true);
    expect(
      await canAccessComparisonAsMember(
        makeSequentialDb([[comp], [ws], [member]]),
        "user_teammate",
        "cmp_org_1",
      ),
    ).toBe(true);
    expect(
      await canMutateComparison(
        makeSequentialDb([[comp], [ws], [member]]),
        "user_teammate",
        "cmp_org_1",
      ),
    ).toBe(false);
  });

  it("allows personal workspace owner and legacy workspace-less creator", async () => {
    const personalComp = {
      id: "cmp_personal",
      clerkUserId: "user_owner",
      workspaceId: "ws_personal",
      visibility: "private",
    };
    const personalWs = { id: "ws_personal", ownerType: "user", ownerId: "user_owner" };

    expect(
      await canAccessComparison(
        makeSequentialDb([[personalComp], [personalWs]]),
        "user_owner",
        "cmp_personal",
      ),
    ).toBe(true);
    expect(
      await canMutateComparison(
        makeSequentialDb([[personalComp], [personalWs]]),
        "user_owner",
        "cmp_personal",
      ),
    ).toBe(true);

    const legacyComp = {
      id: "cmp_legacy",
      clerkUserId: "user_owner",
      workspaceId: null,
      visibility: "private",
    };
    expect(
      await canAccessComparison(makeSequentialDb([[legacyComp]]), "user_owner", "cmp_legacy"),
    ).toBe(true);
    expect(
      await canAccessComparisonAsMember(
        makeSequentialDb([[legacyComp]]),
        "user_owner",
        "cmp_legacy",
      ),
    ).toBe(true);
    expect(
      await canMutateComparison(makeSequentialDb([[legacyComp]]), "user_owner", "cmp_legacy"),
    ).toBe(true);
  });
});
