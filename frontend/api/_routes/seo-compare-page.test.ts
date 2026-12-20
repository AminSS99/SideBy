import type { VercelRequest, VercelResponse } from "@vercel/node";
import { describe, expect, it, vi } from "vitest";
import { renderIntoShell } from "../_lib/spa-shell.js";

vi.mock("../../src/db/index.js", () => ({
  createDbClient: vi.fn(() => { throw new Error("database unavailable"); }),
}));

import handler from "./seo/page.js";

const shell = `<!doctype html><html lang="en"><head>
<meta
  name="description"
  content="Home description" />
<meta name="robots" content="index,follow" />
<title>Home</title>
<meta property="og:title" content="Home" />
<meta property="og:image" content="https://sideby.ink/icon-512.png" />
</head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>`;

describe("server-rendered comparison shell", () => {
  it("replaces page metadata, adds readable text and keeps the app script", () => {
    const html = renderIntoShell(shell, {
      title: "A vs B $& | SideBy",
      description: 'Verdict "quoted" <script>',
      canonicalUrl: "https://sideby.ink/compare/a-vs-b",
      jsonLd: { id: "jsonld-comparison", data: { name: "</script>" } },
      bodyHtml: "<h1>A vs B</h1>",
    });
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain("<title>A vs B $&amp; | SideBy</title>");
    expect(html).toContain('content="Verdict &quot;quoted&quot; &lt;script&gt;"');
    expect(html).not.toContain("Home description");
    expect(html).toContain('<link rel="canonical" href="https://sideby.ink/compare/a-vs-b" />');
    expect(html).toContain('{"name":"\\u003c/script>"}');
    expect(html).toContain("<h1>A vs B</h1>");
    expect(html).toContain('src="/assets/app.js"');
    expect(html).toContain('content="https://sideby.ink/icon-512.png"');
  });

  it("marks unlisted pages so React keeps them out of search", () => {
    const html = renderIntoShell(shell, {
      title: "Comparison Not Found | SideBy",
      description: "Explore",
      robots: "noindex,nofollow",
      noindexPath: "/compare/private",
    });
    expect(html).toContain('content="noindex,nofollow" data-noindex-path="/compare/private"');
    expect(html).not.toContain('rel="canonical"');
    expect(html).toContain('<div id="root"></div>');
  });

  it("does not publish another page's text when the database fails", async () => {
    let html = "";
    const response = {
      setHeader: vi.fn(),
      status: vi.fn().mockReturnThis(),
      send: vi.fn((body: string) => { html = body; }),
    };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(shell)));
    await handler({ method: "GET", query: { pagePath: "/compare/a-vs-b" } } as unknown as VercelRequest,
      response as unknown as VercelResponse);
    vi.unstubAllGlobals();
    expect(response.status).toHaveBeenCalledWith(503);
    expect(html).not.toContain("rel=\"canonical\"");
    expect(html).not.toContain("<h1>");
  });
});
