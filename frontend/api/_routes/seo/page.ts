/**
 * GET /api/seo/page?pagePath=/...
 * Crawler & AI-bot HTML renderer for indexable public SideBy pages.
 * Serves full semantic HTML, canonical links, Open Graph metadata, and
 * structured JSON-LD without executing client JS, while preserving strict
 * public-eligibility gates for /compare/:slug and /collections/:slug.
 */
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createDbClient } from "../../../src/db/index.js";
import { collections, collectionItems, comparisons } from "../../../src/db/schema.js";
import {
  COMPARISON_DIRECTORY,
  getDirectoryCategory,
} from "../../../src/lib/comparisonDirectory.js";
import {
  analyzeComparisonQuery,
  getComparisonCategoryDefinition,
  summarizeComparisonTaxonomy,
} from "../../../src/lib/comparisonTaxonomy.js";
import { projectPublicResult } from "../../../src/lib/publicComparison.js";
import { serializeJsonLd } from "../../../src/lib/jsonld.js";
import { assessPublishEligibility } from "../../_lib/public-eligibility.js";
import { loadPublishEvidence } from "../../_lib/sideby.js";
import { logger } from "../../_lib/log.js";
import { loadSpaShell, renderIntoShell, type ShellPage } from "../../_lib/spa-shell.js";

const BASE_URL = "https://sideby.ink";

const STATIC_META: Record<string, { title: string; description: string; bodyHtml: string; ogType?: string }> = {
  "/": {
    title: "SideBy.ink | AI Comparison Tool with Cited Sources",
    description:
      "Compare options across 28+ categories with cited sources, scored criteria, and an auditable AI verdict.",
    bodyHtml:
      "<h1>Compare your options. Find your fit.</h1><p>SideBy researches phones, software frameworks, cities, websites, books, AI models, cars, courses, and more with verifiable citations.</p>",
  },
  "/explore": {
    title: "Comparison Directory & Categories | SideBy",
    description:
      "Browse 28 SideBy comparison categories across cities, frameworks, websites, books, AI models, hardware, and finance.",
    bodyHtml: `<h1>Comparison Directory</h1><p>Explore 28 comparison categories across cities, frameworks, websites, books, AI models, hardware, and finance.</p><ul>${COMPARISON_DIRECTORY.map(
      (cat) => `<li><a href="${BASE_URL}/explore/${cat.slug}">${escapeHtml(cat.headline)}</a> — ${escapeHtml(cat.summary)}</li>`,
    ).join("")}</ul>`,
  },
  "/features": {
    title: "Features | SideBy",
    description:
      "Explore SideBy's source-backed research, evidence extraction, adaptive scoring, refreshes, and comparison sharing.",
    bodyHtml:
      "<h1>Source-Backed Research Features</h1><p>Citation lineage, adaptive priority scoring, AI benchmark telemetry, follow-up Q&A, and sharable scorecards.</p>",
  },
  "/pricing": {
    title: "SnapSolve Ecosystem Pricing | SideBy",
    description:
      "See the shared Flow, Pulse, Core, and Orbit plans that cover SideBy and the SnapSolve product ecosystem.",
    bodyHtml:
      "<h1>SnapSolve Ecosystem Pricing</h1><p>Start free on Flow ($0) or upgrade across Pulse ($9/mo), Core ($19/mo), and Orbit ($39.99/mo).</p>",
  },
  "/docs": {
    title: "Documentation | SideBy",
    description:
      "Learn how to write comparison queries, inspect evidence, verify scores, and organize SideBy workspaces.",
    bodyHtml:
      "<h1>SideBy Field Guide & Documentation</h1><p>Practical guides for comparison prompts, source verification, priority weights, and exports.</p>",
  },
  "/ios": {
    title: "SideBy for iOS | Source-Backed Comparisons on Mobile",
    description:
      "Run verified AI comparisons, inspect evidence scorecards, and ask follow-up questions on iPhone and iPad.",
    bodyHtml:
      "<h1>SideBy for iOS</h1><p>Research and inspect source-backed comparisons from iPhone and iPad.</p>",
  },
  "/about": {
    title: "About SideBy | Source-Backed Comparison Methodology",
    description:
      "Discover SideBy's research methodology, source reliability hierarchy, and commitment to verifiable comparison journalism.",
    bodyHtml:
      "<h1>About SideBy</h1><p>Built by SnapSolve Ink to make everyday technology, city, product, and strategic comparisons transparent and cited.</p>",
  },
  "/blog": {
    title: "Blog | SideBy Engineering & Research Insights",
    description:
      "Read engineering notes, research methodology breakdowns, and product guides from the SideBy team.",
    ogType: "article",
    bodyHtml:
      "<h1>SideBy Blog</h1><p>Engineering notes on source-grounded AI pipelines, vector retrieval, and reproducible benchmarks.</p>",
  },
  "/changelog": {
    title: "Changelog | SideBy",
    description: "Verified release notes for the SideBy comparison workspace.",
    bodyHtml: "<h1>SideBy Changelog</h1><p>Latest platform updates, API capabilities, and workspace improvements.</p>",
  },
  "/contact": {
    title: "Contact | SideBy",
    description: "Reach the SideBy team for product questions, enterprise access, and privacy inquiries.",
    bodyHtml: "<h1>Contact SideBy</h1><p>Questions about comparisons, enterprise workspaces, or privacy requests.</p>",
  },
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderHtmlPage(options: {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType?: string;
  robots?: string;
  jsonLd?: Record<string, unknown> | null;
  bodyHtml: string;
}): string {
  const {
    title,
    description,
    canonicalUrl,
    ogType = "website",
    robots = "index,follow,max-image-preview:large",
    jsonLd = null,
    bodyHtml,
  } = options;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="robots" content="${escapeHtml(robots)}" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <meta property="og:type" content="${escapeHtml(ogType)}" />
    <meta property="og:site_name" content="SideBy" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    ${jsonLd ? `<script type="application/ld+json">${serializeJsonLd(jsonLd)}</script>` : ""}
  </head>
  <body>
    <main>${bodyHtml}</main>
    <footer>
      <nav aria-label="SideBy directory">
        <a href="${BASE_URL}/">Home</a>
        <a href="${BASE_URL}/explore">Comparison Directory</a>
        <a href="${BASE_URL}/features">Features</a>
        <a href="${BASE_URL}/pricing">Pricing</a>
        <a href="${BASE_URL}/docs">Docs</a>
      </nav>
    </footer>
  </body>
</html>`;
}

/** Comparisons and collections are read by people too, so they boot the app. */
async function sendAppPage(response: VercelResponse, status: number, page: ShellPage) {
  const origin =
    process.env.VERCEL_ENV !== "production" && process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : BASE_URL;
  const shell = await loadSpaShell(origin);
  if (shell) return response.status(status).send(renderIntoShell(shell, page));
  logger.warn("SPA shell unavailable for SEO page", { status });
  return response.status(status).send(
    renderHtmlPage({
      title: page.title,
      description: page.description,
      canonicalUrl: page.canonicalUrl ?? `${BASE_URL}/explore`,
      ogType: page.ogType,
      robots: page.robots,
      jsonLd: page.jsonLd?.data,
      bodyHtml: page.bodyHtml ?? `<p><a href="${BASE_URL}/explore">Explore comparison categories</a>.</p>`,
    }),
  );
}

/** Missing or not publicly eligible: no public text, but owners still get the app. */
function sendUnlisted(response: VercelResponse, path: string, title: string) {
  return sendAppPage(response, 404, {
    title,
    description: "Explore public comparisons on SideBy.",
    robots: "noindex,nofollow",
    noindexPath: path,
  });
}

/** A database outage must not publish another page's text under this URL. */
function sendTemporaryFailure(response: VercelResponse) {
  response.setHeader("Retry-After", "120");
  return sendAppPage(response, 503, {
    title: "SideBy",
    description: "Source-backed comparisons on SideBy.",
  });
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).end("Method Not Allowed");
  }

  const rawPath = Array.isArray(request.query.pagePath) ? request.query.pagePath[0] : request.query.pagePath;
  const trimmedPath = (rawPath ?? "").replace(/^\/+|\/+$/g, "");
  const cleanPath = trimmedPath ? `/${trimmedPath}` : "/";

  response.setHeader("Content-Type", "text/html; charset=utf-8");

  if (cleanPath.startsWith("/app") || cleanPath.startsWith("/auth") || cleanPath.startsWith("/api")) {
    response.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    return response.status(200).send(
      renderHtmlPage({
        title: "SideBy",
        description: "SideBy private application workspace.",
        canonicalUrl: `${BASE_URL}/`,
        robots: "noindex,nofollow,noarchive",
        bodyHtml: "<p>SideBy application workspace requires authentication.</p>",
      }),
    );
  }

  if (cleanPath.startsWith("/explore/")) {
    const categorySlug = cleanPath.slice("/explore/".length);
    const category = getDirectoryCategory(categorySlug);
    if (!category) {
      return response.status(404).send(
        renderHtmlPage({
          title: "Category Not Found | SideBy",
          description: "Browse all SideBy comparison categories.",
          canonicalUrl: `${BASE_URL}/explore`,
          robots: "noindex,nofollow",
          bodyHtml: `<h1>Category not found</h1><p><a href="${BASE_URL}/explore">Browse all SideBy comparison categories</a>.</p>`,
        }),
      );
    }

    const taxonomyDef = getComparisonCategoryDefinition(category.taxonomyCategory);
    const canonicalUrl = `${BASE_URL}/explore/${category.slug}`;
    const bodyHtml = [
      `<h1>${escapeHtml(category.headline)}</h1>`,
      `<p>${escapeHtml(category.summary)}</p>`,
      `<h2>Evaluation Criteria</h2><ul>${taxonomyDef.defaultDimensions
        .map((d) => `<li><strong>${escapeHtml(d.name)}</strong> (${d.weight.toFixed(2)}x): ${escapeHtml(d.description)}</li>`)
        .join("")}</ul>`,
      `<h2>Popular Matchups</h2><ul>${category.matchups
        .map((m) => `<li><strong>${escapeHtml(m.entityA)} vs ${escapeHtml(m.entityB)}</strong> — ${escapeHtml(m.angle)}</li>`)
        .join("")}</ul>`,
      `<h2>Questions</h2><ul>${category.faqs
        .map((f) => `<li><h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p></li>`)
        .join("")}</ul>`,
    ].join("");

    const jsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          "@id": canonicalUrl,
          url: canonicalUrl,
          name: category.headline,
          description: category.summary,
          isPartOf: { "@id": `${BASE_URL}/#website` },
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${BASE_URL}/` },
            { "@type": "ListItem", position: 2, name: "Explore", item: `${BASE_URL}/explore` },
            { "@type": "ListItem", position: 3, name: category.name, item: canonicalUrl },
          ],
        },
        {
          "@type": "FAQPage",
          mainEntity: category.faqs.map((faq) => ({
            "@type": "Question",
            name: faq.question,
            acceptedAnswer: { "@type": "Answer", text: faq.answer },
          })),
        },
      ],
    };

    response.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=600");
    return response.status(200).send(
      renderHtmlPage({
        title: `${category.headline} | SideBy`,
        description: category.summary,
        canonicalUrl,
        jsonLd,
        bodyHtml,
      }),
    );
  }

  if (cleanPath.startsWith("/compare/")) {
    const slug = cleanPath.slice("/compare/".length);
    try {
      const db = createDbClient();
      const publicRows = await db
        .select({
          id: comparisons.id,
          slug: comparisons.slug,
          query: comparisons.query,
          result: comparisons.result,
          inputScope: comparisons.inputScope,
          createdAt: comparisons.createdAt,
          updatedAt: comparisons.updatedAt,
        })
        .from(comparisons)
        .where(
          and(
            eq(comparisons.slug, slug),
            eq(comparisons.visibility, "public"),
            eq(comparisons.status, "completed"),
            sql`${comparisons.inputScope} = 'public'`,
          ),
        )
        .orderBy(desc(comparisons.updatedAt))
        .limit(1);

      const row = publicRows[0];
      if (!row || !row.result) {
        return sendUnlisted(response, cleanPath, "Comparison Not Found | SideBy");
      }

      const rawResult = row.result as Record<string, unknown>;
      const eligibility = assessPublishEligibility(
        rawResult,
        await loadPublishEvidence(db, row.id, row.inputScope),
      );
      if (!eligibility.eligible) {
        return sendUnlisted(response, cleanPath, "Comparison Not Found | SideBy");
      }

      const projected = projectPublicResult({
        ...rawResult,
        slug: row.slug,
        query: row.query,
      });
      if (!projected) {
        return sendUnlisted(response, cleanPath, "Comparison Not Found | SideBy");
      }

      const taxonomy =
        projected.taxonomy || summarizeComparisonTaxonomy(analyzeComparisonQuery(row.query));
      const canonicalUrl = `${BASE_URL}/compare/${encodeURIComponent(row.slug)}`;
      const title = `${projected.entities.a.name} vs ${projected.entities.b.name} Scorecard | SideBy`;
      const description = `Source-backed comparison of ${projected.entities.a.name} vs ${projected.entities.b.name}. ${projected.verdict.summary}`.slice(0, 300);
      const publishedIso = row.createdAt ? new Date(row.createdAt).toISOString() : undefined;
      const modifiedIso = row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined;
      const citations = projected.sources.slice(0, 10).map((s) => s.url);

      const jsonLd = {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "WebPage",
            "@id": canonicalUrl,
            url: canonicalUrl,
            name: title,
            description,
            isPartOf: { "@id": `${BASE_URL}/#website` },
          },
          {
            "@type": "Article",
            "@id": `${canonicalUrl}#article`,
            mainEntityOfPage: { "@id": canonicalUrl },
            headline: `${projected.entities.a.name} vs ${projected.entities.b.name}`,
            description,
            ...(publishedIso ? { datePublished: publishedIso } : {}),
            ...(modifiedIso ? { dateModified: modifiedIso } : {}),
            author: { "@id": `${BASE_URL}/#organization` },
            publisher: { "@id": `${BASE_URL}/#organization` },
            ...(citations.length > 0 ? { citation: citations } : {}),
          },
          {
            "@type": "FAQPage",
            mainEntity: [
              {
                "@type": "Question",
                name: `How do ${projected.entities.a.name} and ${projected.entities.b.name} compare?`,
                acceptedAnswer: { "@type": "Answer", text: projected.verdict.summary },
              },
              ...projected.categories.slice(0, 3).map((cat) => ({
                "@type": "Question",
                name: `How do ${projected.entities.a.name} and ${projected.entities.b.name} compare on ${cat.name}?`,
                acceptedAnswer: { "@type": "Answer", text: cat.verdict },
              })),
            ],
          },
        ],
      };

      const bodyHtml = [
        `<h1>${escapeHtml(projected.entities.a.name)} vs ${escapeHtml(projected.entities.b.name)}</h1>`,
        rawResult.provenance === "illustrative" ? "<p><strong>Illustrative sample comparison.</strong></p>" : "",
        `<p>Category: ${escapeHtml(taxonomy.label)}</p>`,
        projected.verdict.bestOverall
          ? `<p><strong>Overall pick:</strong> ${escapeHtml(projected.verdict.bestOverall)}</p>`
          : "",
        `<p>${escapeHtml(projected.verdict.summary)}</p>`,
        `<h2>Categories & Verdicts</h2><ul>${projected.categories
          .map((c) => `<li><h3>${escapeHtml(c.name)}</h3><p>${escapeHtml(c.verdict)}</p></li>`)
          .join("")}</ul>`,
        `<h2>Cited Sources (${projected.sources.length})</h2><ul>${projected.sources
          .slice(0, 10)
          .map((s) => `<li><a href="${escapeHtml(s.url)}">${escapeHtml(s.title)}</a></li>`)
          .join("")}</ul>`,
      ].join("");

      response.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
      return sendAppPage(response, 200, {
        title,
        description,
        canonicalUrl,
        ogType: "article",
        jsonLd: { id: "jsonld-comparison", data: jsonLd },
        bodyHtml,
      });
    } catch (error) {
      logger.warn("SEO page renderer fallback on /compare", {
        slug,
        error: error instanceof Error ? error.message : String(error),
      });
      return sendTemporaryFailure(response);
    }
  }

  if (cleanPath.startsWith("/collections/")) {
    const shareSlug = cleanPath.slice("/collections/".length);
    try {
      const db = createDbClient();
      const cols = await db
        .select()
        .from(collections)
        .where(
          and(
            eq(collections.shareSlug, shareSlug),
            eq(collections.isPublic, true),
            isNotNull(collections.shareSlug),
          ),
        )
        .limit(1);

      const col = cols[0];
      if (!col) {
        return sendUnlisted(response, cleanPath, "Collection Not Found | SideBy");
      }

      const linkedItems = await db
        .select({
          slug: comparisons.slug,
          query: comparisons.query,
        })
        .from(collectionItems)
        .innerJoin(comparisons, eq(collectionItems.comparisonId, comparisons.id))
        .where(
          and(
            eq(collectionItems.collectionId, col.id),
            eq(comparisons.visibility, "public"),
            eq(comparisons.status, "completed"),
            sql`${comparisons.inputScope} = 'public'`,
          ),
        )
        .limit(50);

      const canonicalUrl = `${BASE_URL}/collections/${encodeURIComponent(shareSlug)}`;
      const description =
        col.description ||
        `Curated public comparison collection on SideBy with cited facts and ranked verdicts.`;
      const jsonLd = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: col.name,
        description,
        url: canonicalUrl,
        dateModified: new Date(col.updatedAt).toISOString(),
      };
      const bodyHtml = [
        `<h1>${escapeHtml(col.name)}</h1>`,
        `<p>${escapeHtml(description)}</p>`,
        `<ul>${linkedItems
          .map(
            (item) =>
              `<li><a href="${BASE_URL}/compare/${escapeHtml(item.slug)}">${escapeHtml(item.query)}</a></li>`,
          )
          .join("")}</ul>`,
      ].join("");

      response.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
      return sendAppPage(response, 200, {
        title: `${col.name} | SideBy`,
        description,
        canonicalUrl,
        jsonLd: { id: "jsonld-collection", data: jsonLd },
        bodyHtml,
      });
    } catch (error) {
      logger.warn("SEO page renderer fallback on /collections", {
        shareSlug,
        error: error instanceof Error ? error.message : String(error),
      });
      return sendTemporaryFailure(response);
    }
  }

  const staticEntry = STATIC_META[cleanPath] ?? STATIC_META["/"];
  const canonicalUrl = `${BASE_URL}${cleanPath === "/" ? "/" : cleanPath}`;
  response.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=600");
  return response.status(200).send(
    renderHtmlPage({
      title: staticEntry.title,
      description: staticEntry.description,
      canonicalUrl,
      ogType: staticEntry.ogType ?? "website",
      bodyHtml: staticEntry.bodyHtml,
    }),
  );
}
