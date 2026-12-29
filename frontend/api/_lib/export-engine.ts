/**
 * Export engine for SideBy comparisons.
 * Supports Markdown, compact Markdown Table, and JSON exports.
 */
import { eq, getTableColumns } from "drizzle-orm";
import { createDbClient } from "../../src/db/index.js";
import {
  comparisons,
  comparisonEntities,
  comparisonDimensions,
  comparisonSources,
  comparisonFacts,
  comparisonScores,
  comparisonVerdicts,
  comparisonQuestions,
} from "../../src/db/schema.js";
import { canAccessComparison, canAccessWorkspace } from "./db-auth.js";
import { httpUrlOrNull } from "./safe-url.js";
import { analyzeComparisonQuery, summarizeComparisonTaxonomy } from "../../src/lib/comparisonTaxonomy.js";

export type ComparisonExportFormat = "markdown" | "markdown-table" | "json";

export function escapeMarkdownLinkText(text: string): string {
  return text.replace(/[[\]()\\]/g, "\\$&");
}

export function escapeMarkdownTableCell(value: unknown): string {
  return String(value ?? "—")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\|/g, "\\|")
    .trim() || "—";
}

export function buildCanonicalComparisonUrl(slug?: string | null): string {
  const clean = typeof slug === "string" ? slug.trim().replace(/^\/+|\/+$/g, "") : "";
  if (!clean) return "https://sideby.ink";
  return `https://sideby.ink/compare/${encodeURIComponent(clean)}`;
}

export function buildCanonicalMarkdownFooter(slug?: string | null): string {
  const url = buildCanonicalComparisonUrl(slug);
  return `---\n*Compared on [SideBy](${url}) — Source-backed AI comparisons (${url})*\n`;
}

export interface MarkdownTableInput {
  query: string;
  slug?: string | null;
  entities: Array<{ id?: string; normalizedName: string }>;
  dimensions: Array<{ id?: string; name: string; description?: string | null }>;
  scores: Array<{
    dimensionId?: string | null;
    entityId?: string | null;
    score: number | string;
    rationale?: string | null;
  }>;
  verdict?: {
    title?: string | null;
    body?: string | null;
    confidence?: string | null;
  } | null;
}

export function buildDimensionMarkdownTable(
  entities: MarkdownTableInput["entities"],
  dimensions: MarkdownTableInput["dimensions"],
  scores: MarkdownTableInput["scores"],
): string {
  if (dimensions.length === 0) return "";

  const entityA = entities[0];
  const entityB = entities[1];

  if (entityA && entityB) {
    const lines = [
      `| Dimension | ${escapeMarkdownTableCell(entityA.normalizedName)} | ${escapeMarkdownTableCell(entityB.normalizedName)} |`,
      `| --- | --- | --- |`,
    ];

    for (const dim of dimensions) {
      const dimScores = scores.filter((s) => s.dimensionId === dim.id);
      const scoreA =
        dimScores.find((s) => entityA.id && s.entityId === entityA.id) ?? dimScores[0];
      const scoreB =
        dimScores.find((s) => entityB.id && s.entityId === entityB.id) ??
        (dimScores.length > 1 ? dimScores[1] : undefined);

      const cellA = scoreA
        ? `${scoreA.score}/100${scoreA.rationale ? ` — ${scoreA.rationale}` : ""}`
        : "—";
      const cellB = scoreB
        ? `${scoreB.score}/100${scoreB.rationale ? ` — ${scoreB.rationale}` : ""}`
        : "—";

      lines.push(
        `| **${escapeMarkdownTableCell(dim.name)}** | ${escapeMarkdownTableCell(cellA)} | ${escapeMarkdownTableCell(cellB)} |`,
      );
    }

    return `${lines.join("\n")}\n`;
  }

  const lines = [`| Dimension | Score | Rationale |`, `| --- | --- | --- |`];
  for (const dim of dimensions) {
    const dimScores = scores.filter((s) => s.dimensionId === dim.id);
    if (dimScores.length === 0) {
      lines.push(`| **${escapeMarkdownTableCell(dim.name)}** | — | ${escapeMarkdownTableCell(dim.description || "—")} |`);
      continue;
    }
    for (const s of dimScores) {
      lines.push(
        `| **${escapeMarkdownTableCell(dim.name)}** | ${escapeMarkdownTableCell(`${s.score}/100`)} | ${escapeMarkdownTableCell(s.rationale || "No rationale")} |`,
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

export function formatComparisonMarkdownTable(input: MarkdownTableInput): string {
  const title =
    input.entities.length > 0
      ? input.entities.map((e) => e.normalizedName).join(" vs ")
      : input.query;

  let md = `### ${title}\n\n`;
  if (input.verdict?.body) {
    md += `> ${input.verdict.body.replace(/\r?\n+/g, " ").trim()}\n\n`;
  }

  const table = buildDimensionMarkdownTable(input.entities, input.dimensions, input.scores);
  if (table) {
    md += `${table}\n`;
  }

  md += buildCanonicalMarkdownFooter(input.slug);
  return md;
}

export interface ExportSnapshotResult {
  entities?: {
    a?: { name?: string | null };
    b?: { name?: string | null };
  };
  dimensions?: Array<{
    subject?: string;
    a?: number;
    b?: number;
    fullMark?: number;
  }>;
  categories?: Array<{
    name?: string;
    verdict?: string;
    facts?: Array<{
      entity?: string;
      label?: string;
      value?: string;
      source?: string;
      sourceUrl?: string;
      sourceTitle?: string;
      confidence?: number;
    }>;
  }>;
  sources?: Array<{
    title?: string;
    url?: string;
    reliability?: string;
  }>;
  verdict?: {
    bestOverall?: string | null;
    summary?: string | null;
  };
}

export interface HydratedExportData {
  entities: Array<{ id?: string; normalizedName: string }>;
  dimensions: Array<{ id?: string; name: string; description?: string | null }>;
  sources: Array<{ title?: string | null; url?: string | null; reliability?: string | null }>;
  facts: Array<{ value: string; confidence: string | number; label?: string | null; sourceUrl?: string | null }>;
  scores: Array<{ dimensionId?: string | null; entityId?: string | null; score: number | string; rationale?: string | null }>;
  verdict: { title?: string | null; body?: string | null; confidence?: string | null } | null;
}

/**
 * Fallback hydration for snapshot-only / hot-cached comparisons whose normalized
 * relational tables are empty. Preserves any normalized rows already present.
 */
export function hydrateExportFromResultSnapshot(
  rawResult: unknown,
  existing: HydratedExportData,
  overallConfidence?: string | number | null,
): HydratedExportData {
  const result =
    rawResult && typeof rawResult === "object"
      ? (rawResult as ExportSnapshotResult)
      : null;
  if (!result) return existing;

  const entities =
    existing.entities.length > 0
      ? existing.entities
      : [
          result.entities?.a?.name ? { id: "snapshot:a", normalizedName: result.entities.a.name } : null,
          result.entities?.b?.name ? { id: "snapshot:b", normalizedName: result.entities.b.name } : null,
        ].filter((item): item is { id: string; normalizedName: string } => item !== null);

  const entityAId = entities[0]?.id ?? "snapshot:a";
  const entityBId = entities[1]?.id ?? "snapshot:b";

  const snapshotDims = Array.isArray(result.dimensions) ? result.dimensions : [];
  const dimensions =
    existing.dimensions.length > 0
      ? existing.dimensions
      : snapshotDims
          .filter((d): d is NonNullable<typeof d> & { subject: string } => typeof d?.subject === "string" && d.subject.trim().length > 0)
          .map((d, index) => ({
            id: `snapshot:dim:${index}`,
            name: d.subject.trim(),
            description: null,
          }));

  const scores =
    existing.scores.length > 0
      ? existing.scores
      : snapshotDims.flatMap((d, index) => {
          const dimId = dimensions[index]?.id ?? `snapshot:dim:${index}`;
          const fullMark = typeof d?.fullMark === "number" && d.fullMark > 0 ? d.fullMark : 100;
          const normalizeScore = (val: number | undefined) => {
            if (typeof val !== "number" || !Number.isFinite(val)) return null;
            return fullMark === 100 ? Math.round(val) : Math.round((val / fullMark) * 100);
          };
          const out: HydratedExportData["scores"] = [];
          const scoreA = normalizeScore(d?.a);
          const scoreB = normalizeScore(d?.b);
          if (scoreA !== null) out.push({ dimensionId: dimId, entityId: entityAId, score: scoreA, rationale: null });
          if (scoreB !== null) out.push({ dimensionId: dimId, entityId: entityBId, score: scoreB, rationale: null });
          return out;
        });

  const sources =
    existing.sources.length > 0
      ? existing.sources
      : (Array.isArray(result.sources) ? result.sources : [])
          .filter((s) => Boolean(s && (s.url || s.title)))
          .map((s) => ({
            title: s.title ?? "Untitled",
            url: s.url ?? null,
            reliability: s.reliability ?? "unknown reliability",
          }));

  const facts =
    existing.facts.length > 0
      ? existing.facts
      : (Array.isArray(result.categories) ? result.categories : []).flatMap((cat) =>
          (Array.isArray(cat?.facts) ? cat.facts : [])
            .filter((f) => typeof f?.value === "string" && f.value.trim().length > 0)
            .map((f) => ({
              value: f.label ? `${f.label}: ${f.value}` : String(f.value),
              confidence: typeof f.confidence === "number" ? f.confidence : 0.7,
              label: f.label ?? null,
              sourceUrl: f.sourceUrl ?? null,
            })),
        );

  const verdict =
    existing.verdict ??
    (result.verdict?.summary || result.verdict?.bestOverall
      ? {
          title: result.verdict.bestOverall ? `Recommended: ${result.verdict.bestOverall}` : "Overall Verdict",
          body: result.verdict.summary ?? result.verdict.bestOverall ?? "",
          confidence: overallConfidence != null ? String(overallConfidence) : null,
        }
      : null);

  return { entities, dimensions, sources, facts, scores, verdict };
}

export async function exportComparison(
  comparisonId: string,
  userId: string,
  format: ComparisonExportFormat,
  requiredWorkspaceId: string | null = null,
) {
  const db = createDbClient();

  const hasAccess = await canAccessComparison(db, userId, comparisonId);
  if (!hasAccess) {
    throw Object.assign(new Error("Comparison not found."), { statusCode: 404 });
  }

  const [comp] = await db
    .select()
    .from(comparisons)
    .where(eq(comparisons.id, comparisonId))
    .limit(1);

  if (!comp || (requiredWorkspaceId && comp.workspaceId !== requiredWorkspaceId)) {
    throw Object.assign(new Error("Comparison not found."), { statusCode: 404 });
  }

  const isMember =
    comp.clerkUserId === userId ||
    (comp.workspaceId ? await canAccessWorkspace(db, userId, comp.workspaceId) : false);

  const [entitiesRaw, dimensionsRaw, sourcesRaw, factsRaw, scoresRaw, verdictRows, questions] = await Promise.all([
    db
      .select()
      .from(comparisonEntities)
      .where(eq(comparisonEntities.comparisonId, comparisonId)),
    db
      .select()
      .from(comparisonDimensions)
      .where(eq(comparisonDimensions.comparisonId, comparisonId)),
    db
      .select()
      .from(comparisonSources)
      .where(eq(comparisonSources.comparisonId, comparisonId)),
    (() => {
      const { embedding: _embedding, ...factColumns } = getTableColumns(comparisonFacts);
      return db
        .select(factColumns)
        .from(comparisonFacts)
        .where(eq(comparisonFacts.comparisonId, comparisonId));
    })(),
    db
      .select()
      .from(comparisonScores)
      .where(eq(comparisonScores.comparisonId, comparisonId)),
    db
      .select()
      .from(comparisonVerdicts)
      .where(eq(comparisonVerdicts.comparisonId, comparisonId))
      .limit(1),
    isMember
      ? db
          .select({
            id: comparisonQuestions.id,
            question: comparisonQuestions.question,
            answer: comparisonQuestions.answer,
            groundedIn: comparisonQuestions.groundedIn,
            answeredAt: comparisonQuestions.answeredAt,
            createdAt: comparisonQuestions.createdAt,
          })
          .from(comparisonQuestions)
          .where(eq(comparisonQuestions.comparisonId, comparisonId))
      : Promise.resolve([]),
  ]);

  const verdictRaw = verdictRows[0] ?? null;

  if (format === "json") {
    const safeComparison = {
      id: comp.id,
      query: comp.query,
      slug: comp.slug,
      status: comp.status,
      visibility: comp.visibility,
      sourceCount: comp.sourceCount,
      factsCount: comp.factsCount,
      dimensionsCount: comp.dimensionsCount,
      overallConfidence: comp.overallConfidence,
      freshnessClass: comp.freshnessClass,
      taxonomyCategory: comp.taxonomyCategory,
      result: comp.result,
      createdAt: comp.createdAt,
      updatedAt: comp.updatedAt,
    };
    return {
      comparison: safeComparison,
      entities: entitiesRaw,
      dimensions: dimensionsRaw,
      sources: sourcesRaw,
      facts: factsRaw.map((row) => {
        const { embedding: _embedding, ...rest } = row as typeof row & { embedding?: unknown };
        return rest;
      }),
      scores: scoresRaw,
      verdict: verdictRaw ?? undefined,
      questions,
      exportedAt: new Date().toISOString(),
    };
  }

  const hydrated = hydrateExportFromResultSnapshot(
    comp.result,
    {
      entities: entitiesRaw,
      dimensions: dimensionsRaw,
      sources: sourcesRaw,
      facts: factsRaw.map((row) => {
        const { embedding: _embedding, ...rest } = row as typeof row & { embedding?: unknown };
        return rest;
      }),
      scores: scoresRaw,
      verdict: verdictRaw,
    },
    comp.overallConfidence,
  );
  const { entities, dimensions, sources, facts, scores, verdict } = hydrated;

  if (format === "markdown-table") {
    return {
      markdown: formatComparisonMarkdownTable({
        query: comp.query,
        slug: comp.slug,
        entities,
        dimensions,
        scores,
        verdict,
      }),
      format: "markdown-table" as const,
    };
  }

  // Full Markdown export (with comparison table + canonical backlink footer)
  const entityNames = entities.map((e) => e.normalizedName).join(" vs ");
  const taxonomy =
    (comp.result as { taxonomy?: ReturnType<typeof summarizeComparisonTaxonomy> } | null)?.taxonomy ||
    summarizeComparisonTaxonomy(analyzeComparisonQuery(comp.query));
  let md = `# SideBy Comparison: ${entityNames || comp.query}\n\n`;
  md += `**Query:** ${comp.query}\n`;
  md += `**Category:** ${taxonomy.label}\n`;
  md += `**Status:** ${comp.status}\n`;
  md += `**Sources:** ${sources.length}\n`;
  md += `**Canonical URL:** ${buildCanonicalComparisonUrl(comp.slug)}\n`;
  md += `**Exported:** ${new Date().toLocaleString()}\n\n`;
  if (taxonomy.disclaimer) {
    md += `> ${taxonomy.disclaimer}\n\n`;
  }

  if (verdict) {
    md += `## Verdict\n\n`;
    if (verdict.title) {
      md += `### ${verdict.title}\n\n`;
    }
    md += `${verdict.body || "No verdict available."}\n\n`;
    if (verdict.confidence) {
      md += `**Confidence:** ${verdict.confidence}\n\n`;
    }
  }

  if (dimensions.length > 0) {
    md += `## Comparison Table\n\n`;
    md += `${buildDimensionMarkdownTable(entities, dimensions, scores)}\n`;
  }

  if (facts.length > 0) {
    md += `## Facts\n\n`;
    for (const fact of facts) {
      md += `- ${fact.value} (confidence: ${fact.confidence})\n`;
    }
    md += `\n`;
  }

  if (sources.length > 0) {
    md += `## Sources\n\n`;
    for (const source of sources) {
      const safeTitle = escapeMarkdownLinkText(source.title || "Untitled");
      const safeUrl = httpUrlOrNull(source.url);
      if (safeUrl) {
        md += `- [${safeTitle}](${safeUrl}) — ${source.reliability || "unknown reliability"}\n`;
      } else {
        md += `- ${safeTitle} — ${source.reliability || "unknown reliability"}\n`;
      }
    }
    md += `\n`;
  }

  if (questions.length > 0) {
    md += `## Follow-up Questions\n\n`;
    for (const q of questions) {
      md += `**Q:** ${q.question}\n`;
      md += `**A:** ${q.answer || "No answer yet."}\n\n`;
    }
  }

  md += buildCanonicalMarkdownFooter(comp.slug);

  return { markdown: md, format: "markdown" as const };
}
