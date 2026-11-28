import "dotenv/config";
import { canonicalOrigin, publicPages } from "../src/config/seo.js";

import { execFileSync } from "node:child_process";
import { stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, desc, eq, sql } from "drizzle-orm";
import { createDbClient } from "../src/db/index.js";
import { comparisons } from "../src/db/schema.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = path.join(projectRoot, "public", "sitemap.xml");
const baseUrl = canonicalOrigin;
const staticPages = Object.entries(publicPages).map(([route, page]) => ({ path: route, source: page.source }));

const escapeXml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const lastModified = async (relativePath: string) => {
  try {
    if (process.env.SITEMAP_IGNORE_WORKTREE !== "1") {
      const isDirty = execFileSync(
        "git",
        ["status", "--porcelain", "--", relativePath],
        { cwd: projectRoot, encoding: "utf8" },
      ).trim();
      if (isDirty) {
        return (await stat(path.join(projectRoot, relativePath))).mtime.toISOString();
      }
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
};

const comparisonUrls = async () => {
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
    const rows = await db
      .select({
        slug: comparisons.slug,
        updatedAt: comparisons.updatedAt,
      })
      .from(comparisons)
      .where(
        and(
          eq(comparisons.visibility, "public"),
          eq(comparisons.status, "completed"),
          // Same publication gate as the public read path and /api/seo/sitemap:
          // only server-published snapshots are servable at /compare/:slug.
          sql`${comparisons.inputScope} = 'public'`,
        ),
      )
      .orderBy(desc(comparisons.updatedAt))
      .limit(49_000);

    return rows.map((row) => ({
      loc: `${baseUrl}/compare/${encodeURIComponent(row.slug)}`,
      lastmod: new Date(row.updatedAt).toISOString(),
    }));
  } catch (error) {
    if (process.env.VERCEL === "1" || process.env.CI === "true") {
      throw error;
    }
    console.warn(
      `Could not load public comparisons; generated static URLs only: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return [] as { loc: string; lastmod: string }[];
  }
};

const staticUrls = await Promise.all(
  staticPages.map(async (page) => ({
    loc: `${baseUrl}${page.path === "/" ? "/" : page.path}`,
    lastmod: new Date(Math.max(...(await Promise.all([
      page.source, "src/config/seo.ts", "src/i18n/locales/en.base.ts",
      "src/i18n/locales/extra/marketing.ts",
    ].map(lastModified))).map((value) => Date.parse(value)))).toISOString(),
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
