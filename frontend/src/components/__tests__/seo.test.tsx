// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { JsonLd } from "@/components/seo/JsonLd";
import { serializeJsonLd } from "@/lib/jsonld";
import { RouteMetaUpdater } from "@/components/RouteMetaUpdater";
import { brand } from "@/config/brand";

import { COMPARISON_DIRECTORY } from "@/lib/comparisonDirectory";
import { analyzeComparisonQuery } from "@/lib/comparisonTaxonomy";

function getMetaContent(selector: string): string | null {
  return document.head.querySelector(selector)?.getAttribute("content") ?? null;
}

describe("SEO & AEO helpers", () => {
  afterEach(() => {
    cleanup();
    document.head.innerHTML = "";
    document.title = "";
  });

  it("serializeJsonLd escapes closing script characters", () => {
    const json = serializeJsonLd({
      headline: "</script><script>alert(1)</script>",
    });
    expect(json).not.toContain("</script>");
    expect(json).toContain("\\u003c/script>");
  });

  it("JsonLd injects a script element and removes it on unmount", () => {
    const { unmount } = render(
      <JsonLd id="test-jsonld" data={{ "@context": "https://schema.org", name: "SideBy" }} />,
    );

    const script = document.getElementById("test-jsonld") as HTMLScriptElement | null;
    expect(script).not.toBeNull();
    expect(script?.type).toBe("application/ld+json");
    expect(JSON.parse(script?.textContent ?? "{}")).toMatchObject({ name: "SideBy" });

    unmount();
    expect(document.getElementById("test-jsonld")).toBeNull();
  });

  it("marks /ios and /collections/:slug as indexable with self-canonicals and appropriate og:type", () => {
    const routes = [
      { path: "/ios", expectedType: "website", expectedCanonical: `${brand.url}/ios` },
      { path: "/collections/abc12345", expectedType: "website", expectedCanonical: `${brand.url}/collections/abc12345` },
      { path: "/compare/react-vs-vue", expectedType: "article", expectedCanonical: `${brand.url}/compare/react-vs-vue` },
      { path: "/blog", expectedType: "article", expectedCanonical: `${brand.url}/blog` },
      { path: "/explore", expectedType: "website", expectedCanonical: `${brand.url}/explore` },
      { path: "/explore/cities", expectedType: "website", expectedCanonical: `${brand.url}/explore/cities` },
      { path: "/explore/books", expectedType: "website", expectedCanonical: `${brand.url}/explore/books` },
      { path: "/explore/websites", expectedType: "website", expectedCanonical: `${brand.url}/explore/websites` },
    ];

    for (const { path: routePath, expectedType, expectedCanonical } of routes) {
      render(
        <MemoryRouter initialEntries={[routePath]}>
          <RouteMetaUpdater />
        </MemoryRouter>,
      );

      expect(getMetaContent('meta[name="robots"]')).toBe("index,follow,max-image-preview:large");
      expect(getMetaContent('meta[property="og:type"]')).toBe(expectedType);
      expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
        expectedCanonical,
      );
      cleanup();
    }
  });

  it("marks authenticated /app/* and /auth/* routes noindex,nofollow and points canonical to root", () => {
    for (const privatePath of ["/app/comparisons", "/auth/sign-in"]) {
      render(
        <MemoryRouter initialEntries={[privatePath]}>
          <RouteMetaUpdater />
        </MemoryRouter>,
      );

      expect(getMetaContent('meta[name="robots"]')).toBe("noindex,nofollow,noarchive");
      expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
        `${brand.url}/`,
      );
      cleanup();
    }
  });

  it("ships crawler-ready robots.txt and llms.txt assets", () => {
    const publicDir = path.resolve(__dirname, "../../../public");
    const robots = fs.readFileSync(path.join(publicDir, "robots.txt"), "utf8");
    const llms = fs.readFileSync(path.join(publicDir, "llms.txt"), "utf8");

    expect(robots).toContain("User-agent: OAI-SearchBot");
    expect(robots).toContain("User-agent: ClaudeBot");
    expect(robots).toContain("User-agent: PerplexityBot");
    expect(robots).toContain("Disallow: /app/");
    expect(robots).toContain("Sitemap: https://sideby.ink/sitemap.xml");

    expect(llms).toContain("# SideBy");
    expect(llms).toContain("https://sideby.ink/compare/");
    expect(llms).toContain("https://sideby.ink/collections/");
    expect(llms).toContain("https://sideby.ink/explore");
  });

  it("covers cities, frameworks, books, websites and avoids false person blocks", () => {
    const slugs = new Set(COMPARISON_DIRECTORY.map((c) => c.slug));
    expect(slugs.has("cities")).toBe(true);
    expect(slugs.has("frameworks")).toBe(true);
    expect(slugs.has("books")).toBe(true);
    expect(slugs.has("websites")).toBe(true);
    expect(COMPARISON_DIRECTORY.length).toBeGreaterThanOrEqual(25);

    for (const query of [
      "Atomic Habits vs Deep Work",
      "New York vs San Francisco",
      "Product Hunt vs Hacker News",
      "Baku vs Tbilisi",
      "Next.js vs Remix",
    ]) {
      expect(analyzeComparisonQuery(query).canStart).toBe(true);
    }
  });
});
