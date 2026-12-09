import { describe, expect, it, vi } from "vitest";
import type { DbClient } from "../../../src/db/index.js";
import { canAccessProject } from "../db-auth.js";

function fixture(projectWorkspaceId: string, ownerId = "user_owner") {
  const rows = [
    [{ id: "project", workspaceId: projectWorkspaceId }],
    [{ id: projectWorkspaceId, ownerType: "user", ownerId }],
  ];
  const limit = vi.fn(async () => rows.shift() ?? []);
  const db = { select: () => ({ from: () => ({ where: () => ({ limit }) }) }) } as unknown as DbClient;
  return { db, limit };
}

describe("project authorization within a selected workspace", () => {
  it("rejects another workspace's project even when the user owns both workspaces", async () => {
    const { db, limit } = fixture("workspace_other");
    expect(await canAccessProject(db, "user_owner", "project", "workspace_bound")).toBe(false);
    expect(limit).toHaveBeenCalledTimes(1);
  });

  it("allows a matching project when the user can access its workspace", async () => {
    const { db } = fixture("workspace_bound");
    expect(await canAccessProject(db, "user_owner", "project", "workspace_bound")).toBe(true);
  });

  it("still rejects a matching project when the workspace belongs to someone else", async () => {
    const { db } = fixture("workspace_bound", "another_user");
    expect(await canAccessProject(db, "user_owner", "project", "workspace_bound")).toBe(false);
  });

  it("preserves standalone project authorization when no workspace was selected", async () => {
    const { db } = fixture("workspace_other");
    expect(await canAccessProject(db, "user_owner", "project")).toBe(true);
  });
});
