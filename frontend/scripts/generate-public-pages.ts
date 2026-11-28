import { mkdir, readFile, writeFile } from "node:fs/promises";
import { canonicalOrigin, publicPages } from "../src/config/seo.js";

const template = await readFile("dist/index.html", "utf8");
const mount = '<div id="root"></div>';
if (!template.includes(mount)) throw new Error("The SideBy app mount is missing");
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]!);

// Visible summaries served to every visitor, replaced by React on startup.
await writeFile("dist/spa-shell.html", template);
for (const [route, page] of Object.entries(publicPages)) {
  const canonical = `${canonicalOrigin}${route}`;
  let html = template.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(page.title)}</title>`);
  for (const [key, value] of Object.entries({
    description: page.description,
    "og:title": page.title, "og:description": page.description, "og:url": canonical,
    "twitter:title": page.title, "twitter:description": page.description,
  })) {
    const attribute = key.startsWith("og:") ? "property" : "name";
    const pattern = new RegExp(`<meta\\s+${attribute}="${key}"\\s+content="[^"]*"\\s*/?>`);
    if (!pattern.test(html)) throw new Error(`Missing metadata template: ${key}`);
    html = html.replace(pattern, () => `<meta ${attribute}="${key}" content="${escapeHtml(value)}" />`);
  }
  const schema = {
    "@context": "https://schema.org", "@type": "WebPage",
    "@id": `${canonical}#webpage`, url: canonical, name: page.title,
    description: page.description, isPartOf: { "@id": `${canonicalOrigin}/#website` },
    ...(route === "/" ? {} : { breadcrumb: {
      "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "SideBy", item: `${canonicalOrigin}/` },
        { "@type": "ListItem", position: 2, name: page.label, item: canonical },
      ],
    } }),
  };
  html = html.replace("</head>", `  <link rel="canonical" href="${canonical}" />\n<script id="sideby-page-schema" type="application/ld+json">${JSON.stringify(schema).replace(/</g, "\\u003c")}</script>\n</head>`);
  const links = Object.entries(publicPages).map(([href, target]) =>
    `<a href="${href}" style="color:#fed7aa"${route === href ? ' aria-current="page"' : ""}>${escapeHtml(target.label)}</a>`,
  ).join("\n");
  html = html.replace(mount, () => `<div id="root">
<main style="box-sizing:border-box;max-width:68rem;margin:auto;padding:3rem 1.5rem;color:#fffaf1;background:#060504;min-height:100vh;font-family:system-ui,sans-serif;line-height:1.7">
  <a href="/" style="color:#fed7aa;font-weight:700">SideBy</a>
  <h1 style="font-size:clamp(2rem,6vw,4rem);line-height:1.1">${escapeHtml(page.heading)}</h1>
  <p style="max-width:48rem">${escapeHtml(page.description)}</p>
  <p><a href="/auth/sign-up" style="color:#fed7aa">Start a comparison</a></p>
  <nav aria-label="SideBy pages" style="display:flex;flex-wrap:wrap;gap:1rem;margin-top:2rem">${links}</nav>
  <noscript><p>Enable JavaScript to use the interactive comparison workspace and read the full page.</p></noscript>
</main>
</div>`);
  const file = route === "/" ? "dist/index.html" : `dist${route}.html`;
  await mkdir(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  await writeFile(file, html);
}
console.log(`Generated crawlable HTML summaries and metadata for ${Object.keys(publicPages).length} public pages.`);
