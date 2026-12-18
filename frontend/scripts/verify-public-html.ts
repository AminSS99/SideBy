import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { canonicalOrigin, publicPageIntros, publicPages } from "../src/lib/public-page-seo.js";
import { escapeHtml, publicPageContent } from "./public-page-content.js";

const read = (name: string) => readFile(name, "utf8");
const { headers, rewrites } = JSON.parse(await read("vercel.json")) as {
  rewrites: { source: string; destination: string }[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const shellIndex = rewrites.findIndex((rule) => rule.destination === "/spa-shell.html");
assert.notEqual(shellIndex, -1);
assert.deepEqual(Object.keys(publicPageIntros).sort(), Object.keys(publicPages).filter((path) => path !== "/").sort());

const noIndexRule = headers.find(({ source, headers: fields }) => source.startsWith("/:section(") && fields.some(
  ({ key, value }) => key.toLowerCase() === "x-robots-tag" && /\bnoindex\b/.test(value),
));
assert.ok(noIndexRule);
assert.equal(noIndexRule.source, "/:section(app|auth|onboarding)/:path*");
const serverNoIndex = /^\/(app|auth|onboarding)(\/|$)/;
for (const route of [...Object.keys(publicPages), "/compare/example"]) {
  assert.doesNotMatch(route, serverNoIndex, `${route} must not receive the private noindex header`);
}

const sitemap = await read("dist/sitemap.xml");
for (const [, loc] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const { pathname } = new URL(loc);
  if (!pathname.startsWith("/compare/") && !pathname.startsWith("/collections/")) {
    assert.ok(Object.hasOwn(publicPages, pathname), `${pathname} should stay indexable after React starts`);
  }
}

for (const [path, { heading, answer, jsonLd }] of Object.entries(publicPageContent)) {
  const routed = rewrites.slice(0, shellIndex).some(({ source, destination }) => {
    if (!destination.startsWith("/public-pages/")) return false;
    const match = new RegExp(`^${source.replace(":page", "").replace(":category", "([^/]+)")}$`).exec(path);
    if (!match) return false;
    const resolved = destination.replace(":page", match[1]).replace(":category", match[1]);
    return resolved === `/public-pages${path}/index.html`;
  });
  assert.ok(routed, `${path} must resolve to its generated HTML before the SPA fallback`);
  const html = await read(`dist/public-pages${path}/index.html`);
  const { title } = publicPages[path];
  assert.ok(html.includes(`<title>${escapeHtml(title)}</title>`), `${path}: missing title`);
  assert.equal(html.match(/rel="canonical"/g)?.length, 1, `${path}: check canonical count`);
  assert.ok(html.includes(`href="${canonicalOrigin}${path}"`), `${path}: wrong canonical`);
  assert.ok(html.includes(`property="og:url" content="${canonicalOrigin}${path}"`), `${path}: wrong OG URL`);
  assert.ok(html.includes(`<h1>${escapeHtml(heading)}</h1>`), `${path}: missing heading`);
  assert.ok(html.includes(`<p>${escapeHtml(answer)}</p>`), `${path}: missing answer`);
  assert.doesNotMatch(html, /name="robots"[^>]*noindex/);
  if (jsonLd) assert.ok(html.includes(`id="${jsonLd.id}"`), `${path}: missing structured data`);
}

const compare = rewrites.find(({ destination }) => destination.startsWith("/api/seo/page?"));
assert.ok(compare && !("has" in compare), "public comparisons must be server-rendered for every visitor");

const home = await read("dist/index.html");
assert.doesNotMatch(home, /clip:rect/, "homepage text must stay visible");

const shell = await read("dist/spa-shell.html");
assert.doesNotMatch(shell, /rel="canonical"/);
assert.ok(shell.includes('<div id="root"></div>'));
console.log(`Verified initial HTML and Vercel routing for ${Object.keys(publicPageIntros).length} public pages.`);
