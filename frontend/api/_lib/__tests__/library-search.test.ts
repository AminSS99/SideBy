import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const embedTextMock = vi.fn();
const accessibleWorkspacesMock = vi.fn();
vi.mock("../db-auth.js", () => ({
  getAccessibleWorkspaces: (...args: unknown[]) => accessibleWorkspacesMock(...args),
}));
vi.mock("../embeddings.js", () => ({
  embedText: (...args: unknown[]) => embedTextMock(...args),
  toVectorLiteral: () => "[0.1,0.2]",
}));

import { loadComparisonDigests, MIN_SEMANTIC_SIMILARITY, searchComparisonLibrary } from "../library-search.js";
import type { DbClient } from "../../../src/db/index.js";

const dialect = new PgDialect();
beforeEach(() => accessibleWorkspacesMock.mockReset().mockResolvedValue([]));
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

  it("uses current workspace access for both search paths, not creator or token org alone", async () => {
    accessibleWorkspacesMock.mockResolvedValue([{ id: "workspace_current" }]);
    const { db, queries } = fakeDb([[], []]);
    await searchComparisonLibrary(db, { userId: "user_me", orgId: "org_stale" }, "react", 5);
    expect(accessibleWorkspacesMock).toHaveBeenCalledWith(db, "user_me");
    for (const query of queries) {
      expect(query).toContain("workspace_id is null and clerk_user_id");
      expect(query).toContain("workspace_id in (");
      expect(query).not.toContain("clerk_org_id =");
    }
  });
});

describe("loadComparisonDigests (L-3)", () => {
  type Stored = { id: string; query: string; result: unknown; clerk_user_id: string; clerk_org_id: string | null; visibility: string; input_scope: string; workspace_id?: string | null };
  const table: Stored[] = [
    { id: "own", query: "Own", result: {}, clerk_user_id: "user_me", clerk_org_id: null, visibility: "private", input_scope: "private" },
    { id: "foreign", query: "Foreign private", result: { verdict: { summary: "secret" } }, clerk_user_id: "user_other", clerk_org_id: null, visibility: "private", input_scope: "private" },
    { id: "foreign-public-derivative", query: "Derivative", result: {}, clerk_user_id: "user_other", clerk_org_id: null, visibility: "public", input_scope: "private" },
    { id: "public", query: "Public", result: {}, clerk_user_id: "user_other", clerk_org_id: null, visibility: "public", input_scope: "public" },
    { id: "team", query: "Team", result: {}, clerk_user_id: "user_other", clerk_org_id: "org_1", visibility: "team", input_scope: "private", workspace_id: "workspace_team" },
    { id: "revoked-creator", query: "Revoked", result: { verdict: { summary: "later team refresh" } }, clerk_user_id: "user_me", clerk_org_id: "org_1", visibility: "team", input_scope: "private", workspace_id: "workspace_revoked" },
  ];

  /** Evaluates the statement like Postgres would for this table: id list plus the access predicate when present. */
  function evaluatingDb() {
    const statements: { sql: string; params: unknown[] }[] = [];
    const db = {
      execute: vi.fn(async (statement: SQL) => {
        const query = dialect.sqlToQuery(statement);
        statements.push({ sql: query.sql, params: query.params });
        const idList = /id in \(([^)]*)\)/.exec(query.sql)?.[1].split(",").length ?? 0;
        const ids = query.params.slice(0, idList) as string[];
        const [userId, ...workspaceIds] = query.params.slice(idList) as string[];
        const hasFilter = query.sql.includes("visibility = 'public' and input_scope = 'public'");
        const rows = table.filter((row) => ids.includes(row.id)).filter((row) => !hasFilter
          || (row.workspace_id == null && row.clerk_user_id === userId)
          || (row.workspace_id != null && workspaceIds.includes(row.workspace_id))
          || (row.visibility === "public" && row.input_scope === "public"));
        return { rows };
      }),
    };
    return { db: db as unknown as DbClient, statements };
  }

  it("returns nothing for a foreign private id or a public derivative of private research", async () => {
    const { db, statements } = evaluatingDb();
    expect(await loadComparisonDigests(db, { userId: "user_me", orgId: null }, ["foreign", "foreign-public-derivative"])).toBe("");
    expect(statements[0].sql).toContain("clerk_user_id = $3");
    expect(statements[0].params).toEqual(["foreign", "foreign-public-derivative", "user_me"]);
  });

  it("still returns own, team and properly public rows", async () => {
    accessibleWorkspacesMock.mockResolvedValue([{ id: "workspace_team" }]);
    const { db } = evaluatingDb();
    const digest = await loadComparisonDigests(db, { userId: "user_me", orgId: "org_1" }, ["own", "team", "public", "foreign"]);
    expect(digest).toContain("[comparison: Own]");
    expect(digest).toContain("[comparison: Team]");
    expect(digest).toContain("[comparison: Public]");
    expect(digest).not.toContain("Foreign private");
    expect(digest).not.toContain("secret");
  });

  it("does not load a departed creator's workspace record even with a matching org claim", async () => {
    const { db, statements } = evaluatingDb();
    expect(await loadComparisonDigests(db, { userId: "user_me", orgId: "org_1" }, ["revoked-creator", "team"])).toBe("");
    expect(statements[0].sql).toContain("workspace_id is null and clerk_user_id");
    expect(statements[0].sql).not.toContain("clerk_org_id =");
  });

  it("skips the database for an empty id list", async () => {
    const { db, statements } = evaluatingDb();
    expect(await loadComparisonDigests(db, { userId: "user_me" }, [])).toBe("");
    expect(statements).toHaveLength(0);
  });
});
