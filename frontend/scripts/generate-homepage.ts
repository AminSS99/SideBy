import { mkdir, readFile, writeFile } from "node:fs/promises";
import { canonicalOrigin, publicPageIntros, publicPages } from "../src/lib/public-page-seo.js";

const template = await readFile("dist/index.html", "utf8");
const intro = await readFile(new URL("./homepage-intro.html", import.meta.url), "utf8");
const root = '<div id="root"></div>';
if (!template.includes(root)) throw new Error("The SideBy app mount is missing");

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]!);

function withCanonical(html: string, route: string) {
  return html.replace("</head>", () =>
    `  <link rel="canonical" href="${canonicalOrigin}${route}" />\n  </head>`);
}

function withMetadata(html: string, route: string) {
  const { title, description } = publicPages[route];
  return withCanonical(html, route)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(/(<meta\s+(?:name|property)="(description|og:description|twitter:description|og:title|twitter:title|og:url)"\s+content=")[^"]*(")/g, (_all, left: string, field: string, right: string) => {
      const value = field === "og:url" ? canonicalOrigin + route : field.endsWith("title") ? title : description;
      return left + escapeHtml(value) + right;
    });
}

await writeFile("dist/spa-shell.html", template);
await writeFile("dist/index.html", withCanonical(template, "/").replace(root, () => `<div id="root">\n${intro}</div>`));
for (const [route, { heading, answer }] of Object.entries(publicPageIntros)) {
  const fallback = `<main style="max-width:48rem;margin:3rem auto;padding:0 1rem;font:1rem/1.6 system-ui">
  <h1>${escapeHtml(heading)}</h1>
  <p>${escapeHtml(answer)}</p>
  <nav aria-label="Product navigation"><a href="/">SideBy home</a> · <a href="/features">Features</a> · <a href="/pricing">Pricing</a> · <a href="/docs">Documentation</a></nav>
</main>`;
  await mkdir(`dist/public-pages${route}`, { recursive: true });
  const html = withMetadata(template, route).replace(root, () => `<div id="root">\n${fallback}\n</div>`);
  await writeFile(`dist/public-pages${route}/index.html`, html);
}
