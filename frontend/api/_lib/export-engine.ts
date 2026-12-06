/**
 * Export engine for SideBy comparisons.
 * Supports Markdown, compact Markdown Table, and JSON exports.
 */
import { eq } from "drizzle-orm";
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

  const entities = await db
    .select()
    .from(comparisonEntities)
    .where(eq(comparisonEntities.comparisonId, comparisonId));

  const dimensions = await db
    .select()
    .from(comparisonDimensions)
    .where(eq(comparisonDimensions.comparisonId, comparisonId));

  const sources = await db
    .select()
    .from(comparisonSources)
    .where(eq(comparisonSources.comparisonId, comparisonId));

  const facts = await db
    .select()
    .from(comparisonFacts)
    .where(eq(comparisonFacts.comparisonId, comparisonId));

  const scores = await db
    .select()
    .from(comparisonScores)
    .where(eq(comparisonScores.comparisonId, comparisonId));

  const [verdict] = await db
    .select()
    .from(comparisonVerdicts)
    .where(eq(comparisonVerdicts.comparisonId, comparisonId))
    .limit(1);

  const questions = isMember
    ? await db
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
    : [];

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
      entities,
      dimensions,
      sources,
      facts: facts.map(({ embedding: _embedding, ...rest }) => rest),
      scores,
      verdict,
      questions,
      exportedAt: new Date().toISOString(),
    };
  }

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
