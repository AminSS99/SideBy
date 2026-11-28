import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const embedTextMock = vi.fn();
vi.mock("../embeddings.js", () => ({
  embedText: (...args: unknown[]) => embedTextMock(...args),
  toVectorLiteral: () => "[0.1,0.2]",
}));

import { MIN_SEMANTIC_SIMILARITY, searchComparisonLibrary } from "../library-search.js";
import type { DbClient } from "../../../src/db/index.js";

const dialect = new PgDialect();
const row = (id: string, similarity: number, owner = "user_me") => ({
  id, query: `Query ${id}`, slug: id, status: "completed", source_count: 4, overall_confidence: "0.8",
  updated_at: "2026-11-01T00:00:00.000Z", clerk_user_id: owner, similarity,
});

function fakeDb(responses: unknown[][]) {
  const queries: string[] = [];
  const db = {
    execute: vi.fn(async (statement: SQL) => {
      queries.push(dialect.sqlToQuery(statement).sql);
      return { rows: responses.shift() ?? [] };
    }),
  };
  return { db: db as unknown as DbClient, queries };
}

describe("searchComparisonLibrary", () => {
  beforeEach(() => embedTextMock.mockReset().mockResolvedValue([0.1, 0.2]));

  it("only exposes public rows that were published with input_scope = 'public'", async () => {
    const { db, queries } = fakeDb([[], []]);
    await searchComparisonLibrary(db, { userId: "user_me", orgId: null }, "supabase", 5);
    expect(queries).toHaveLength(2);
    for (const query of queries) {
      expect(query).toContain("visibility = 'public' and input_scope = 'public'");
    }
  });

  it("ranks keyword hits first, drops weak semantic hits, and de-duplicates", async () => {
    const { db } = fakeDb([
      [row("kw", 1)],
      [row("kw", 0.9), row("strong", 0.6, "user_other"), row("weak", MIN_SEMANTIC_SIMILARITY - 0.01)],
    ]);
    const hits = await searchComparisonLibrary(db, { userId: "user_me" }, "react", 5);
    expect(hits.map((hit) => hit.id)).toEqual(["kw", "strong"]);
    expect(hits.find((hit) => hit.id === "strong")?.owned).toBe(false);
  });

  it("falls back to keyword results when embeddings are unavailable", async () => {
    embedTextMock.mockRejectedValueOnce(new Error("provider down"));
    const { db, queries } = fakeDb([[row("kw", 1)]]);
    const hits = await searchComparisonLibrary(db, { userId: "user_me" }, "react", 5);
    expect(hits.map((hit) => hit.id)).toEqual(["kw"]);
    expect(queries).toHaveLength(1);
  });

  it("skips paid embeddings for very short input", async () => {
    const { db } = fakeDb([[]]);
    await searchComparisonLibrary(db, { userId: "user_me" }, "go", 5);
    expect(embedTextMock).not.toHaveBeenCalled();
  });
});
