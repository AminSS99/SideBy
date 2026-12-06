import { beforeEach, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
const state = vi.hoisted(() => ({ allowed: true, rows: [{ id: "comparison" }], values: {} as Record<string, unknown>, filter: undefined as unknown }));
vi.mock("../db-auth.js", () => ({ canMutateComparison: async () => state.allowed }));
vi.mock("../../../src/db/index.js", () => ({ createDbClient: () => ({
  select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ id: "comparison", status: "completed" }] }) }) }),
  update: () => ({ set: (values: Record<string, unknown>) => { state.values = values; return { where: (filter: unknown) => { state.filter = filter; return { returning: async () => state.rows }; } }; } }),
}) }));
import { queueComparisonRefresh } from "../refresh-engine.js";
beforeEach(() => { state.allowed = true; state.rows = [{ id: "comparison" }]; state.values = {}; state.filter = undefined; });

it("starts a newly authorized refresh with fresh retry attempts and excludes active jobs atomically", async () => {
  await queueComparisonRefresh("comparison", "owner");
  expect(state.values).toMatchObject({ retryCount: 0, status: "queued" });
  const query = new PgDialect().sqlToQuery(state.filter as SQL);
  expect(query.sql).toContain('"comparisons"."status" not in');
  expect(query.params).toContain("running");
  expect(query.params).toContain("queued");
});
it("does not reset a concurrent active job", async () => {
  state.rows = [];
  await expect(queueComparisonRefresh("comparison", "owner")).rejects.toMatchObject({ statusCode: 409 });
});
it("does not let another user refresh the record", async () => {
  state.allowed = false;
  await expect(queueComparisonRefresh("comparison", "intruder")).rejects.toMatchObject({ statusCode: 403 });
  expect(state.values).toEqual({});
});
