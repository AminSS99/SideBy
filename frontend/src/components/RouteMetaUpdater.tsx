import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { brand } from "@/config/brand";

import { normalizePublicPath, publicPages } from "@/config/seo";

const setMeta = (
  selector: string,
  attribute: "name" | "property",
  key: string,
  content: string,
) => {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.content = content;
};

export function RouteMetaUpdater() {
  const { pathname } = useLocation();

  useEffect(() => {
    const isComparison = pathname.startsWith("/compare/");
    const metadata = publicPages[normalizePublicPath(pathname)] ?? (isComparison
      ? {
          title: "Source-Backed Comparison | SideBy",
          description:
            "Review a public SideBy comparison with cited facts, scored criteria, and an auditable verdict.",
        }
      : undefined);
    const isIndexable = Boolean(metadata);
    const canonicalPath = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
    const canonicalUrl = `${brand.url}${isIndexable ? canonicalPath : "/"}`;

    document.title = metadata?.title ?? "SideBy";
    setMeta(
      'meta[name="description"]',
      "name",
      "description",
      metadata?.description ?? "SideBy source-backed AI comparison workspace.",
    );
    setMeta(
      'meta[name="robots"]',
      "name",
      "robots",
      isIndexable
        ? "index,follow,max-image-preview:large"
        : "noindex,nofollow,noarchive",
    );
    setMeta('meta[property="og:title"]', "property", "og:title", document.title);
    setMeta(
      'meta[property="og:description"]',
      "property",
      "og:description",
      metadata?.description ?? "SideBy source-backed AI comparison workspace.",
    );
    setMeta('meta[property="og:url"]', "property", "og:url", canonicalUrl);
    setMeta('meta[name="twitter:title"]', "name", "twitter:title", document.title);
    setMeta(
      'meta[name="twitter:description"]',
      "name",
      "twitter:description",
      metadata?.description ?? "SideBy source-backed AI comparison workspace.",
    );

    let canonical = document.head.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    );
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;

    // Replace build-time page data on client navigation as well.
    let pageSchema = document.getElementById("sideby-page-schema");
    if (!pageSchema) {
      pageSchema = document.createElement("script");
      pageSchema.id = "sideby-page-schema";
      pageSchema.setAttribute("type", "application/ld+json");
      document.head.appendChild(pageSchema);
    }
    pageSchema.textContent = isIndexable ? JSON.stringify({
      "@context": "https://schema.org",
      "@type": "WebPage",
      "@id": `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: metadata.title,
      description: metadata.description,
      isPartOf: { "@id": `${brand.url}/#website` },
      ...(canonicalPath === "/" ? {} : { breadcrumb: {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "SideBy", item: `${brand.url}/` },
          { "@type": "ListItem", position: 2, name: publicPages[canonicalPath]?.label ?? "Comparison", item: canonicalUrl },
        ],
      } }),
    }) : "";
  }, [pathname]);

  return null;
}
