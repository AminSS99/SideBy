/**
 * Hybrid search over a user's comparison library (keyword + semantic),
 * shared by /api/search (⌘K palette) and chat grounding.
 *
 * Access: own rows, the caller's org team rows, and only properly published
 * public rows. A public row without input_scope='public' can be a reuse
 * derivative of private research and must never surface.
 */
import { sql, type SQL } from "drizzle-orm";
import { embedText, toVectorLiteral } from "./embeddings.js";
import type { DbClient } from "../../src/db/index.js";
import { getAccessibleWorkspaces } from "./db-auth.js";

/** Below this cosine similarity, semantic hits are noise rather than matches. */
export const MIN_SEMANTIC_SIMILARITY = 0.35;

export type LibraryHit = {
  id: string;
  query: string;
  slug: string;
  status: string;
  sourceCount: number;
  overallConfidence: number | null;
  updatedAt: string;
  similarity: number;
  owned: boolean;
};

type Row = {
  id: string;
  query: string;
  slug: string;
  status: string;
  source_count: number;
  overall_confidence: string | null;
  updated_at: Date | string;
  clerk_user_id: string;
  similarity: number | string;
};

function getRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && "rows" in result) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

type LibraryAuth = { userId: string; orgId?: string | null };

async function libraryAccessFilter(db: DbClient, auth: LibraryAuth) {
  const workspaceIds = (await getAccessibleWorkspaces(db, auth.userId)).map(workspace => workspace.id);
  return sql`(
    (workspace_id is null and clerk_user_id = ${auth.userId})
    ${workspaceIds.length ? sql`or workspace_id in (${sql.join(workspaceIds.map(id => sql`${id}`), sql`, `)})` : sql``}
    or (visibility = 'public' and input_scope = 'public')
  )`;
}

export async function searchComparisonLibrary(
  db: DbClient,
  auth: LibraryAuth,
  query: string,
  limit: number,
  options?: { queryEmbedding?: number[] | null; skipSemantic?: boolean; accessFilter?: SQL },
): Promise<LibraryHit[]> {
  const accessFilter = options?.accessFilter ?? (await libraryAccessFilter(db, auth));

  // Run keyword and semantic searches concurrently. Semantic search stays
  // best-effort so an embedding outage degrades to keyword-only.
  const keywordPromise = db.execute(sql`
    select id, query, slug, status, source_count, overall_confidence, updated_at, clerk_user_id,
      1.0::float as similarity
    from comparisons
    where status = 'completed'
      and query ilike ${`%${escapeLikePattern(query)}%`}
      and ${accessFilter}
    order by (clerk_user_id = ${auth.userId}) desc, updated_at desc
    limit ${limit}
  `);

  const semanticPromise =
    !options?.skipSemantic && query.trim().length >= 3
      ? (async (): Promise<Row[]> => {
          try {
            const vector =
              options?.queryEmbedding && options.queryEmbedding.length > 0
                ? options.queryEmbedding
                : await embedText(query);
            const vectorLiteral = toVectorLiteral(vector);
            return getRows<Row>(await db.execute(sql`
              select id, query, slug, status, source_count, overall_confidence, updated_at, clerk_user_id,
                (1 - (query_embedding <=> ${vectorLiteral}::vector))::float as similarity
              from comparisons
              where query_embedding is not null
                and status = 'completed'
                and ${accessFilter}
              order by query_embedding <=> ${vectorLiteral}::vector
              limit ${limit}
            `)).filter((row) => Number(row.similarity) >= MIN_SEMANTIC_SIMILARITY);
          } catch {
            return [];
          }
        })()
      : Promise.resolve([] as Row[]);

  const [keywordResult, semanticRows] = await Promise.all([keywordPromise, semanticPromise]);
  const keywordRows = getRows<Row>(keywordResult);

  const merged = new Map<string, Row>();
  for (const row of [...keywordRows, ...semanticRows]) {
    if (!merged.has(row.id)) merged.set(row.id, row);
  }

  return Array.from(merged.values())
    .slice(0, limit)
    .map((row) => ({
      id: row.id,
      query: row.query,
      slug: row.slug,
      status: row.status,
      sourceCount: row.source_count,
      overallConfidence: row.overall_confidence ? Number(row.overall_confidence) : null,
      updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
      similarity: Number(row.similarity),
      owned: row.clerk_user_id === auth.userId,
    }));
}

type StoredResult = {
  verdict?: { bestOverall?: string; summary?: string };
  categories?: Array<{ name?: string; winner?: string }>;
  entities?: { a?: { name?: string }; b?: { name?: string } };
};

/**
 * Compact, citation-ready summaries of library hits for chat grounding.
 * Kept short so a few comparisons fit comfortably in the prompt.
 */
export async function loadComparisonDigests(db: DbClient, auth: LibraryAuth, ids: string[]): Promise<string> {
  if (ids.length === 0) return "";
  const accessFilter = await libraryAccessFilter(db, auth);
  // Re-applies the library access filter: callers must not be trusted to pass
  // only ids that searchComparisonLibrary returned (L-3).
  const rows = getRows<{ id: string; query: string; result: unknown }>(await db.execute(sql`
    select id, query, result
    from comparisons
    where id in ${ids.slice(0, 20)}
      and ${accessFilter}
  `));

  return rows
    .map((row) => {
      const result = (row.result || {}) as StoredResult;
      const a = result.entities?.a?.name || "A";
      const b = result.entities?.b?.name || "B";
      const leaders = (result.categories || [])
        .slice(0, 6)
        .map((category) => `${category.name}: ${category.winner === "a" ? a : category.winner === "b" ? b : "tie"}`)
        .join("; ");
      return [
        `[comparison: ${row.query}]`,
        result.verdict?.bestOverall ? `Best overall: ${result.verdict.bestOverall}` : "",
        result.verdict?.summary ? `Summary: ${result.verdict.summary.slice(0, 600)}` : "",
        leaders ? `Dimension leaders: ${leaders}` : "",
      ].filter(Boolean).join("\n");
    })
    .join("\n\n");
}
