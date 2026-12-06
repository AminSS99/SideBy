import type { ComparisonData } from "@/components/Comparison/types";

function escapeTableCell(value: unknown): string {
  return (
    String(value ?? "N/A")
      .replace(/\r?\n+/g, " ")
      .replace(/\s+/g, " ")
      .replace(/\|/g, "\\|")
      .trim() || "N/A"
  );
}

export function resolveComparisonSlug(result: Pick<ComparisonData, "slug" | "entities">): string {
  const raw = typeof result.slug === "string" ? result.slug.trim() : "";
  if (raw) return raw.replace(/^\/+|\/+$/g, "");
  return (
    `${result.entities.a.name}-vs-${result.entities.b.name}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "comparison"
  );
}

export function buildCanonicalSideByUrl(result: Pick<ComparisonData, "slug" | "entities">): string {
  const slug = resolveComparisonSlug(result);
  return `https://sideby.ink/compare/${encodeURIComponent(slug)}`;
}

export function formatClientMarkdownTable(result: ComparisonData): string {
  const canonicalUrl = buildCanonicalSideByUrl(result);
  const nameA = escapeTableCell(result.entities.a.name);
  const nameB = escapeTableCell(result.entities.b.name);

  let md = `### ${result.entities.a.name} vs ${result.entities.b.name}\n\n`;
  if (result.verdict?.summary) {
    md += `> ${result.verdict.summary.replace(/\r?\n+/g, " ").trim()}\n\n`;
  }

  md += `| Criteria | ${nameA} | ${nameB} |\n`;
  md += `| --- | --- | --- |\n`;

  let wroteRow = false;
  for (const cat of result.categories) {
    const factsA = new Map<string, string>();
    const factsB = new Map<string, string>();
    for (const fact of cat.facts) {
      if (fact.entity === "a" && !factsA.has(fact.label)) factsA.set(fact.label, fact.value);
      if (fact.entity === "b" && !factsB.has(fact.label)) factsB.set(fact.label, fact.value);
    }
    const labels = Array.from(new Set(cat.facts.map((f) => f.label)));
    for (const label of labels) {
      wroteRow = true;
      md += `| **${escapeTableCell(label)}** | ${escapeTableCell(factsA.get(label) || "N/A")} | ${escapeTableCell(factsB.get(label) || "N/A")} |\n`;
    }
  }

  if (!wroteRow && result.dimensions.length > 0) {
    for (const dim of result.dimensions) {
      md += `| **${escapeTableCell(dim.subject)}** | ${dim.a}/${dim.fullMark} | ${dim.b}/${dim.fullMark} |\n`;
    }
  }

  md += `\n---\n*Compared on [SideBy](${canonicalUrl}) — Source-backed AI comparisons*\n`;
  return md;
}

export function formatClientMarkdownReport(result: ComparisonData): string {
  const canonicalUrl = buildCanonicalSideByUrl(result);
  const nameA = escapeTableCell(result.entities.a.name);
  const nameB = escapeTableCell(result.entities.b.name);

  let md = `# ${result.entities.a.name} vs ${result.entities.b.name}\n\n`;
  md += `> ${result.verdict.summary.replace(/\r?\n+/g, " ").trim()}\n\n`;

  md += `## Verdicts\n`;
  md += `- **Best Overall**: ${result.verdict.bestOverall}\n`;
  md += `- **Best Value**: ${result.verdict.bestValue}\n`;
  md += `- **For Developers**: ${result.verdict.developers}\n`;
  md += `- **For Teams**: ${result.verdict.teams}\n\n`;

  md += `## Feature Matrix\n\n`;
  md += `| Criteria | ${nameA} | ${nameB} |\n`;
  md += `| --- | --- | --- |\n`;

  for (const cat of result.categories) {
    const factsA = new Map<string, string>();
    const factsB = new Map<string, string>();
    for (const fact of cat.facts) {
      if (fact.entity === "a" && !factsA.has(fact.label)) factsA.set(fact.label, fact.value);
      if (fact.entity === "b" && !factsB.has(fact.label)) factsB.set(fact.label, fact.value);
    }
    const labels = Array.from(new Set(cat.facts.map((f) => f.label)));
    for (const label of labels) {
      md += `| **${escapeTableCell(label)}** | ${escapeTableCell(factsA.get(label) || "N/A")} | ${escapeTableCell(factsB.get(label) || "N/A")} |\n`;
    }
  }

  md += `\n---\n*Compared on [SideBy](${canonicalUrl}) — Source-backed AI comparisons*\n`;
  return md;
}
