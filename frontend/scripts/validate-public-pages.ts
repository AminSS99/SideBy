import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { canonicalOrigin, publicPages } from "../src/config/seo.js";

const vercel = JSON.parse(await readFile("vercel.json", "utf8")) as {
  rewrites: { source: string; destination: string }[];
};
const sitemap = await readFile("dist/sitemap.xml", "utf8");
for (const [route, page] of Object.entries(publicPages)) {
  const file = route === "/" ? "/index.html" : `${route}.html`;
  const html = await readFile(`dist${file}`, "utf8");
  assert(html.includes(`<title>${page.title}</title>`), `Wrong title for ${route}`);
  assert.equal((html.match(/rel="canonical"/g) ?? []).length, 1, `Duplicate canonical for ${route}`);
  assert(html.includes(`rel="canonical" href="${canonicalOrigin}${route}"`), `Wrong canonical for ${route}`);
  assert(html.includes('<meta name="robots" content="index,follow,max-image-preview:large"'), `Not indexable: ${route}`);
  assert(/<main\b/.test(html) && /<h1\b[^>]*>[^<]+<\/h1>/.test(html), `Empty public HTML: ${route}`);
  assert(!html.includes("clip:rect("), `Hidden summary for ${route}`);
  assert(html.includes(`property="og:url" content="${canonicalOrigin}${route}"`), `Wrong OG URL: ${route}`);
  assert(sitemap.includes(`<loc>${canonicalOrigin}${route}</loc>`), `Missing from sitemap: ${route}`);
  for (const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(match[1]);
  if (route !== "/") {
    const index = vercel.rewrites.findIndex((rewrite) => rewrite.source === route && rewrite.destination === file);
    const fallback = vercel.rewrites.findIndex((rewrite) => rewrite.destination === "/spa-shell.html");
    assert(index >= 0 && index < fallback, `Public HTML shadowed by SPA rewrite: ${route}`);
  }
}
console.log(`Public HTML validation passed for ${Object.keys(publicPages).length} routes: content, canonical URLs, structured data, sitemap coverage, and rewrite order.`);
