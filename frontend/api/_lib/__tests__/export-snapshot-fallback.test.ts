import { beforeEach, describe, expect, it, vi } from "vitest";

describe("Export engine snapshot fallback (G3)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("exports full Markdown and Markdown table when normalized tables are empty on hot-cached records", async () => {
    const selectResults = [
      [{
        id: "cmp_cached",
        query: "PostgreSQL vs MongoDB",
        slug: "postgresql-vs-mongodb",
        status: "completed",
        visibility: "private",
        clerkUserId: "user_owner",
        clerkOrgId: null,
        workspaceId: "ws_1",
        sourceCount: 2,
        factsCount: 2,
        dimensionsCount: 2,
        overallConfidence: "0.91",
        freshnessClass: "medium",
        taxonomyCategory: "software",
        result: {
          entities: {
            a: { name: "PostgreSQL" },
            b: { name: "MongoDB" },
          },
          dimensions: [
            { subject: "Consistency", a: 94, b: 78, fullMark: 100 },
            { subject: "Schema Flexibility", a: 72, b: 92, fullMark: 100 },
          ],
          categories: [
            {
              name: "Transactions",
              facts: [
                { label: "ACID", value: "Full serializable ACID support", confidence: 0.95 },
              ],
            },
          ],
          sources: [
            { title: "PostgreSQL Docs", url: "https://www.postgresql.org/docs/", reliability: "Official" },
          ],
          verdict: {
            bestOverall: "PostgreSQL",
            summary: "PostgreSQL wins for relational consistency.",
          },
        },
        createdAt: new Date("2026-12-10T00:00:00Z"),
        updatedAt: new Date("2026-12-10T00:00:00Z"),
      }],
      [], // entities empty
      [], // dimensions empty
      [], // sources empty
      [], // facts empty
      [], // scores empty
      [], // verdicts empty
      [], // questions empty
    ];

    let idx = 0;
    const mockDb = {
      select: () => ({
        from: () => ({
          where: () => {
            const rows = selectResults[idx++] ?? [];
            return Object.assign(Promise.resolve(rows), {
              limit: async () => rows,
            });
          },
        }),
      }),
    };

    vi.doMock("../db-auth.js", () => ({
      canAccessComparison: vi.fn().mockResolvedValue(true),
      canAccessWorkspace: vi.fn().mockResolvedValue(true),
    }));
    vi.doMock("../../../src/db/index.js", () => ({
      createDbClient: () => mockDb,
    }));

    const { exportComparison } = await import("../export-engine.js");

    const md = await exportComparison("cmp_cached", "user_owner", "markdown");
    expect("markdown" in md).toBe(true);
    if ("markdown" in md) {
      expect(md.markdown).toContain("PostgreSQL vs MongoDB");
      expect(md.markdown).toContain("PostgreSQL wins for relational consistency.");
      expect(md.markdown).toContain("Consistency");
      expect(md.markdown).toContain("94/100");
      expect(md.markdown).toContain("Full serializable ACID support");
      expect(md.markdown).toContain("[PostgreSQL Docs](https://www.postgresql.org/docs/)");
    }

    idx = 0;
    const table = await exportComparison("cmp_cached", "user_owner", "markdown-table");
    expect("markdown" in table).toBe(true);
    if ("markdown" in table) {
      expect(table.markdown).toContain("| **Consistency** | 94/100 | 78/100 |");
    }
  });
});
