import { describe, expect, it } from "vitest";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { isUniqueViolationError } from "../sideby.js";

/**
 * SIDEBY-7: "Failed query: insert into "comparisons" …" surfaced as a 500 when
 * the same user re-submitted the same comparison while one was in flight. The
 * insert hit comparisons_intent_inflight_uniq (23505) but drizzle wrapped the
 * Postgres error, so the adopt-the-winner fallback never ran.
 */
const pgUniqueViolation = () =>
  Object.assign(new Error('duplicate key value violates unique constraint "comparisons_intent_inflight_uniq"'), {
    code: "23505",
  });

describe("isUniqueViolationError", () => {
  it("detects a 23505 wrapped by drizzle's DrizzleQueryError", () => {
    const wrapped = new DrizzleQueryError('insert into "comparisons" ("id") values ($1)', ["x"], pgUniqueViolation());
    expect(wrapped.message).toMatch(/^Failed query:/);
    expect(isUniqueViolationError(wrapped)).toBe(true);
  });

  it("detects a wrapped cause that only carries the Postgres message", () => {
    const cause = { message: 'duplicate key value violates unique constraint "x"' };
    expect(isUniqueViolationError(new DrizzleQueryError("insert", [], cause as Error))).toBe(true);
  });

  it("still detects direct driver errors", () => {
    expect(isUniqueViolationError(pgUniqueViolation())).toBe(true);
  });

  it("does not treat other wrapped failures (e.g. foreign key 23503) as duplicates", () => {
    const fk = Object.assign(new Error('insert or update on table "comparisons" violates foreign key constraint'), { code: "23503" });
    expect(isUniqueViolationError(new DrizzleQueryError("insert", [], fk))).toBe(false);
    expect(isUniqueViolationError(null)).toBe(false);
    expect(isUniqueViolationError("boom")).toBe(false);
  });

  it("stops on cyclic cause chains", () => {
    const a: Error & { cause?: unknown } = new Error("a");
    const b: Error & { cause?: unknown } = new Error("b");
    a.cause = b;
    b.cause = a;
    expect(isUniqueViolationError(a)).toBe(false);
  });
});
