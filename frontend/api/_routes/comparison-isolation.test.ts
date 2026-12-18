/**
 * One person must never read or change another's private research. These run
 * the real handlers and queries against an in-memory Postgres built from
 * schema.ts, so a missing ownership condition fails here rather than in review.
 */
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema.js";

const state = vi.hoisted(() => ({ db: null as unknown, userId: "alice" }));

vi.mock("../../src/db/index.js", () => ({ createDbClient: () => state.db }));
vi.mock("../_lib/auth.js", async (original) => ({
  ...(await original<object>()),
  requireAuth: async () => ({ userId: state.userId, orgId: null }),
}));
vi.mock("../_lib/route-guard.js", () => ({
  withRateLimit: (_req: unknown, _res: unknown, _action: string, run: () => unknown) => run(),
}));
vi.mock("../_lib/analytics.js", () => ({ captureServerEvent: () => undefined }));
vi.mock("../_lib/sync-bus.js", () => ({ publishUserSyncEvent: async () => undefined }));
vi.mock("../_lib/push.js", async (original) => ({
  ...(await original<object>()),
  notifySilentDeviceSync: async () => undefined,
}));
vi.mock("@vercel/functions", () => ({ waitUntil: () => undefined }));

type Db = ReturnType<typeof drizzle<typeof schema>>;
let db: Db;
const ids: Record<string, string> = {};

beforeAll(async () => {
  const client = new PGlite({ extensions: { vector } });
  await client.exec("CREATE EXTENSION IF NOT EXISTS vector;");
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  for (const statement of statements) await client.exec(statement);
  db = drizzle(client, { schema });
  state.db = db;
}, 60_000);

beforeEach(async () => {
  await db.delete(schema.comparisons);
  await db.delete(schema.workspaces);
  await db.delete(schema.memberships);
  await db.delete(schema.organizations);
  await db.delete(schema.users);
  for (const id of ["alice", "bob", "admin", "member", "departed"]) await db.insert(schema.users).values({ id });
  await db.insert(schema.organizations).values({ id: "org", name: "Org", slug: "org" });
  await db.insert(schema.memberships).values([
    { userId: "admin", organizationId: "org", role: "admin" },
    { userId: "member", organizationId: "org", role: "member" },
  ]);

  const workspace = async (ownerId: string, ownerType: string) =>
    (await db.insert(schema.workspaces).values({ ownerId, ownerType, name: ownerId, slug: ownerId }).returning())[0].id;
  const personal = await workspace("alice", "user");
  const team = await workspace("org", "org");

  const comparison = async (key: string, values: Partial<typeof schema.comparisons.$inferInsert>) => {
    const [row] = await db
      .insert(schema.comparisons)
      .values({ query: `${key} query`, slug: key, status: "completed", ...values } as typeof schema.comparisons.$inferInsert)
      .returning();
    ids[key] = row.id;
    await db.insert(schema.comparisonSources).values({ comparisonId: row.id, url: "https://example.com", title: "Source" } as typeof schema.comparisonSources.$inferInsert);
  };
  await comparison("private", { clerkUserId: "alice", workspaceId: personal });
  await comparison("running", { clerkUserId: "alice", workspaceId: personal, status: "running" });
  await comparison("team", { clerkUserId: "member", workspaceId: team });
  await comparison("left", { clerkUserId: "departed", workspaceId: team });
});

async function manage(userId: string, comparisonId: string, body: Record<string, unknown>) {
  state.userId = userId;
  let status = 200;
  const response = {
    setHeader: () => undefined,
    hasHeader: () => false,
    status(code: number) {
      status = code;
      return this;
    },
    json() {
      return this;
    },
    end() {
      return this;
    },
  };
  const { default: handler } = await import("./comparisons/[id]/manage.js");
  await handler(
    { method: "POST", query: { id: comparisonId }, body, headers: {} } as unknown as VercelRequest,
    response as unknown as VercelResponse,
  );
  return status;
}

const stored = async (key: string) =>
  (await db.select().from(schema.comparisons).where(eq(schema.comparisons.id, ids[key])))[0];

describe("comparison isolation", () => {
  it("hides private research from other accounts", async () => {
    const { getComparisonJob, listComparisonHistory } = await import("../_lib/sideby.js");
    await expect(getComparisonJob(ids.private, "bob")).rejects.toMatchObject({ statusCode: 404 });
    await expect(getComparisonJob(ids.private, null)).rejects.toMatchObject({ statusCode: 404 });
    expect(await listComparisonHistory("bob", 50)).toEqual([]);
    expect((await listComparisonHistory("alice", 50)).map((item) => item.slug).sort()).toEqual(["private", "running"]);
    expect((await getComparisonJob(ids.private, "alice")).id).toBe(ids.private);
  });

  it.each([
    ["delete", { action: "delete" }, "private"],
    ["stop", { action: "stop" }, "running"],
    ["organize", { action: "organize", isFavorited: true, tags: ["mine"] }, "private"],
    ["retry", { action: "retry" }, "private"],
    ["refresh", { action: "refresh" }, "private"],
  ])("refuses another account's %s and changes nothing", async (_name, body, key) => {
    const before = await stored(key);
    const status = await manage("bob", ids[key], body);
    expect([403, 404]).toContain(status);
    expect(await stored(key)).toEqual(before);
    expect(await db.select().from(schema.comparisonSources).where(eq(schema.comparisonSources.comparisonId, ids[key]))).toHaveLength(1);
  });

  it("lets the owner stop and delete, removing the evidence with it", async () => {
    expect(await manage("alice", ids.running, { action: "stop" })).toBe(200);
    expect((await stored("running")).status).toBe("failed");

    expect(await manage("alice", ids.private, { action: "delete" })).toBe(200);
    expect(await stored("private")).toBeUndefined();
    expect(await db.select().from(schema.comparisonSources).where(eq(schema.comparisonSources.comparisonId, ids.private))).toEqual([]);
  });

  it("keeps deletion with the person who ran the research, even against an admin", async () => {
    expect(await manage("admin", ids.team, { action: "delete" })).toBe(404);
    expect(await stored("team")).toBeDefined();
    expect(await manage("admin", ids.team, { action: "organize", isFavorited: true })).toBe(200);
  });

  it("cuts off someone who left the organization, including from research they started", async () => {
    const { getComparisonJob } = await import("../_lib/sideby.js");
    await expect(getComparisonJob(ids.left, "departed")).rejects.toMatchObject({ statusCode: 404 });
    expect(await manage("departed", ids.left, { action: "organize", isFavorited: true })).toBe(404);
  });
});
