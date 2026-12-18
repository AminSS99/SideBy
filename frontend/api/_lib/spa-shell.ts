/**
 * Puts server-rendered page text and metadata into the built SPA shell, so one
 * response is readable without JavaScript and still boots the app.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { serializeJsonLd } from "../../src/lib/jsonld.js";

const ROOT = '<div id="root"></div>';

export type ShellPage = {
  title: string;
  description: string;
  canonicalUrl?: string;
  ogType?: string;
  robots?: string;
  /** Set for pages that must stay out of search, even after React starts. */
  noindexPath?: string;
  jsonLd?: { id: string; data: Record<string, unknown> } | null;
  bodyHtml?: string;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);

let cachedShell: string | undefined;

export async function loadSpaShell(fallbackOrigin: string): Promise<string | null> {
  if (cachedShell) return cachedShell;
  let html = await readFile(join(process.cwd(), "dist/spa-shell.html"), "utf8").catch(() => "");
  if (!html.includes(ROOT)) {
    html = await fetch(`${fallbackOrigin}/spa-shell.html`, { signal: AbortSignal.timeout(3000) })
      .then((result) => (result.ok ? result.text() : ""))
      .catch(() => "");
  }
  if (!html.includes(ROOT)) return null;
  cachedShell = html;
  return html;
}

export function renderIntoShell(shell: string, page: ShellPage): string {
  const meta: Record<string, string> = {
    description: page.description,
    "og:title": page.title,
    "og:description": page.description,
    "og:type": page.ogType ?? "website",
    "og:url": page.canonicalUrl ?? "",
    "twitter:title": page.title,
    "twitter:description": page.description,
  };
  const robots = page.robots ?? "index,follow,max-image-preview:large";
  const blocked = page.noindexPath ? ` data-noindex-path="${escapeHtml(page.noindexPath)}"` : "";
  const head = [
    page.canonicalUrl ? `<link rel="canonical" href="${escapeHtml(page.canonicalUrl)}" />` : "",
    page.jsonLd
      ? `<script type="application/ld+json" id="${page.jsonLd.id}">${serializeJsonLd(page.jsonLd.data)}</script>`
      : "",
  ].join("");

  return shell
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(page.title)}</title>`)
    .replace(/<meta\s+name="robots"[^>]*>/, () => `<meta name="robots" content="${escapeHtml(robots)}"${blocked} />`)
    .replace(
      /(<meta\s+(?:name|property)="([a-z:_]+)"\s+content=")[^"]*(")/g,
      (all, left: string, field: string, right: string) =>
        Object.hasOwn(meta, field) ? left + escapeHtml(meta[field]) + right : all,
    )
    .replace("</head>", () => `${head}\n  </head>`)
    .replace(ROOT, () =>
      page.bodyHtml
        ? `<div id="root"><main style="max-width:48rem;margin:0 auto;padding:3rem 1rem;color:#f5f1ea;font:1rem/1.6 system-ui">${page.bodyHtml}</main></div>`
        : ROOT,
    );
}
