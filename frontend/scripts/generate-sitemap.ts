import "dotenv/config";

import { execFileSync } from "node:child_process";
import { stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { createDbClient } from "../src/db/index.js";
import { collections, comparisons } from "../src/db/schema.js";
import { COMPARISON_DIRECTORY } from "../src/lib/comparisonDirectory.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = path.join(projectRoot, "public", "sitemap.xml");
const baseUrl = (
  process.env.SITE_URL ||
  process.env.VITE_APP_URL ||
  "https://sideby.ink"
).replace(/\/+$/, "");

type StaticPage = {
  path: string;
  source: string;
};

const staticPages: StaticPage[] = [
  { path: "/", source: "src/pages/Index.tsx" },
  { path: "/explore", source: "src/pages/Explore.tsx" },
  ...COMPARISON_DIRECTORY.map((category) => ({
    path: `/explore/${category.slug}`,
    source: "src/lib/comparisonDirectory.ts",
  })),
  { path: "/features", source: "src/pages/Features.tsx" },
  { path: "/pricing", source: "src/pages/Pricing.tsx" },
  { path: "/docs", source: "src/pages/Docs.tsx" },
  { path: "/ios", source: "src/pages/IosApp.tsx" },
  { path: "/about", source: "src/pages/About.tsx" },
  { path: "/blog", source: "src/pages/Blog.tsx" },
  { path: "/changelog", source: "src/pages/Changelog.tsx" },
  { path: "/contact", source: "src/pages/Contact.tsx" },
  { path: "/legal/privacy", source: "src/pages/legal/PrivacyPolicy.tsx" },
  { path: "/legal/terms", source: "src/pages/legal/TermsOfService.tsx" },
  { path: "/legal/cookies", source: "src/pages/legal/CookiesPolicy.tsx" },
  { path: "/legal/refund", source: "src/pages/legal/RefundPolicy.tsx" },
  { path: "/legal/security", source: "src/pages/legal/SecurityOverview.tsx" },
];

const escapeXml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const uniqueStaticSources = [...new Set(staticPages.map((page) => page.source))];

let dirtyPathsPromise: Promise<Set<string>> | null = null;
const loadDirtyPaths = async (): Promise<Set<string>> => {
  if (process.env.SITEMAP_IGNORE_WORKTREE === "1") return new Set();
  const dirty = new Set<string>();
  try {
    const raw = execFileSync(
      "git",
      ["status", "--porcelain", "-z", "--", ...uniqueStaticSources],
      { cwd: projectRoot, encoding: "utf8" },
    );
    const entries = raw.split("\0");
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (!entry || entry.length < 4) continue;
      const status = entry.slice(0, 2);
      const filePath = entry.slice(3);
      if (filePath) dirty.add(filePath);
      if (status.includes("R") || status.includes("C")) {
        const origPath = entries[i + 1];
        if (origPath) dirty.add(origPath);
        i += 1;
      }
    }
  } catch {
    // Git metadata may be unavailable in an exported deployment source.
  }
  return dirty;
};

const lastModifiedCache = new Map<string, Promise<string>>();
const lastModified = (relativePath: string): Promise<string> => {
  const cached = lastModifiedCache.get(relativePath);
  if (cached) return cached;
  const pending = (async () => {
    try {
      if (!dirtyPathsPromise) dirtyPathsPromise = loadDirtyPaths();
      const dirtyPaths = await dirtyPathsPromise;
      const repoRel = path.posix.join("frontend", relativePath);
      if (dirtyPaths.has(relativePath) || dirtyPaths.has(repoRel)) {
        return (await stat(path.join(projectRoot, relativePath))).mtime.toISOString();
      }

      const value = execFileSync(
        "git",
        ["log", "-1", "--format=%cI", "--", relativePath],
        { cwd: projectRoot, encoding: "utf8" },
      ).trim();
      if (value) return new Date(value).toISOString();
    } catch {
      // Git metadata may be unavailable in an exported deployment source.
    }

    return (await stat(path.join(projectRoot, relativePath))).mtime.toISOString();
  })();
  lastModifiedCache.set(relativePath, pending);
  return pending;
};

type SitemapUrl = { loc: string; lastmod: string };

/**
 * The comparison and collection entries of the sitemap that is live right now.
 * Used when the database cannot answer during a build: search engines keep the
 * pages they know, and the release still goes out.
 */
const lastPublishedUrls = async (): Promise<SitemapUrl[]> => {
  try {
    const response = await fetch(`${baseUrl}/sitemap.xml`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const seen = new Set<string>();
    return [...(await response.text()).matchAll(/<url>([\s\S]*?)<\/url>/g)].flatMap(([, entry]) => {
      const loc = entry.match(/<loc>([^<]+)<\/loc>/)?.[1];
      const lastmod = entry.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
      if (!loc || !lastmod || Number.isNaN(Date.parse(lastmod)) || seen.has(loc)) return [];
      if (!/^\/(?:compare|collections)\/[A-Za-z0-9%._~-]+$/.test(loc.startsWith(baseUrl) ? loc.slice(baseUrl.length) : "")) return [];
      seen.add(loc);
      return [{ loc, lastmod }];
    });
  } catch (error) {
    console.warn(`Could not read the published sitemap: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
};

const comparisonUrls = async (): Promise<SitemapUrl[]> => {
  // Preview deployments can be configured with the production database, and
  // their sitemap is never indexed. Do not query it from a preview build.
  if (process.env.VERCEL_ENV === "preview") return lastPublishedUrls();

  const isHostedBuild = process.env.VERCEL === "1" || process.env.CI === "true" || process.env.CI === "1";
  if (process.env.SITEMAP_SKIP_DB === "1" && !isHostedBuild) {
    console.warn("SITEMAP_SKIP_DB=1 set; generating the static-page sitemap only.");
    return [] as { loc: string; lastmod: string }[];
  }

  const hasDatabaseUrl = Boolean(
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL,
  );

  if (!hasDatabaseUrl) {
    console.warn("No database URL found; generating the static-page sitemap only.");
    return [] as { loc: string; lastmod: string }[];
  }

  try {
    const db = createDbClient();
    const [comparisonRows, collectionRows] = await Promise.all([
      db
        .select({
          slug: comparisons.slug,
          updatedAt: comparisons.updatedAt,
        })
        .from(comparisons)
        .where(
          and(
            eq(comparisons.visibility, "public"),
            eq(comparisons.status, "completed"),
            sql`${comparisons.inputScope} = 'public'`,
          ),
        )
        .orderBy(desc(comparisons.updatedAt))
        .limit(45_000),
      db
        .select({
          shareSlug: collections.shareSlug,
          updatedAt: collections.updatedAt,
        })
        .from(collections)
        .where(
          and(
            eq(collections.isPublic, true),
            isNotNull(collections.shareSlug),
          ),
        )
        .orderBy(desc(collections.updatedAt))
        .limit(4_000),
    ]);

    return [
      ...comparisonRows
        .filter((row) => Boolean(row.slug))
        .map((row) => ({
          loc: `${baseUrl}/compare/${encodeURIComponent(row.slug)}`,
          lastmod: new Date(row.updatedAt).toISOString(),
        })),
      ...collectionRows
        .filter((row): row is { shareSlug: string; updatedAt: Date } => Boolean(row.shareSlug))
        .map((row) => ({
          loc: `${baseUrl}/collections/${encodeURIComponent(row.shareSlug)}`,
          lastmod: new Date(row.updatedAt).toISOString(),
        })),
    ];
  } catch (error) {
    // Never fail a release over the sitemap: an unreachable database would
    // otherwise also block the release that fixes it.
    const published = await lastPublishedUrls();
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : error;
    console.warn(
      `WARNING: the database did not answer (${String(cause).slice(0, 200)}). ` +
        `Kept ${published.length} entries from the published sitemap.`,
    );
    return published;
  }
};

const staticUrls = await Promise.all(
  staticPages.map(async (page) => ({
    loc: `${baseUrl}${page.path === "/" ? "/" : page.path}`,
    lastmod: await lastModified(page.source),
  })),
);

const urls = [...staticUrls, ...(await comparisonUrls())];
const body = urls
  .map(
    ({ loc, lastmod }) =>
      [
        "  <url>",
        `    <loc>${escapeXml(loc)}</loc>`,
        `    <lastmod>${lastmod}</lastmod>`,
        "  </url>",
      ].join("\n"),
  )
  .join("\n");

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  body,
  "</urlset>",
  "",
].join("\n");

await writeFile(outputPath, xml, "utf8");
console.log(`Generated ${outputPath} with ${urls.length} URLs.`);
