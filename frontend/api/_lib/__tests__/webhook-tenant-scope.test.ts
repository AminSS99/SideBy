import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { DbClient } from "../../../src/db/index.js";

vi.mock("../webhook-delivery.js", () => ({ deliverWebhook: vi.fn() }));
import { triggerWebhooks } from "../webhook-notifier.js";

const dialect = new PgDialect();

async function subscriptionScope(workspace: { ownerType: string; ownerId: string } | null) {
  const comp = {
    id: "comparison", clerkUserId: "user_personal", clerkOrgId: "org_active",
    workspaceId: "workspace_selected", query: "React vs Vue", slug: "react-vue",
  };
  let subscriptionFilter: SQL | undefined;
  const db = {
    select: () => ({ from: (table: unknown) => ({ where: (condition: SQL) => {
      const tableName = (table as { [key: symbol]: unknown })[Symbol.for("drizzle:Name")];
      if (tableName === "comparisons") return { limit: async () => [comp] };
      if (tableName === "workspaces") return { limit: async () => workspace ? [workspace] : [] };
      subscriptionFilter = condition;
      return Promise.resolve([]);
    } }) }),
  } as unknown as DbClient;
  await triggerWebhooks(db, "comparison", "comparison.completed", {});
  return subscriptionFilter ? dialect.sqlToQuery(subscriptionFilter) : null;
}

describe("webhook comparison ownership", () => {
  beforeEach(() => vi.clearAllMocks());

  it("never sends personal-workspace events to the user's active organization", async () => {
    const scope = await subscriptionScope({ ownerType: "user", ownerId: "user_personal" });
    expect(scope).not.toBeNull();
    expect(scope?.params).toContain("user_personal");
    expect(scope?.params).not.toContain("org_active");
    expect(scope?.sql).toContain('"organization_id" is null');
  });

  it("routes team-workspace events to the workspace's organization", async () => {
    const scope = await subscriptionScope({ ownerType: "org", ownerId: "org_workspace" });
    expect(scope?.params).toContain("org_workspace");
    expect(scope?.params).not.toContain("org_active");
  });

  it("does not dispatch when the workspace's ownership can no longer be resolved", async () => {
    expect(await subscriptionScope(null)).toBeNull();
  });
});
