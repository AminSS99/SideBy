import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { brand } from "@/config/brand";
import { getDirectoryCategory } from "@/lib/comparisonDirectory";
import { canonicalOrigin, publicPages } from "@/lib/public-page-seo";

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
    const canonicalPath = pathname.replace(/\/+$/, "") || "/";
    const isComparison = /^\/compare\/[^/]+$/.test(canonicalPath);
    const isCollection = /^\/collections\/[^/]+$/.test(canonicalPath);
    const exploreSlug = canonicalPath.startsWith("/explore/")
      ? canonicalPath.slice("/explore/".length)
      : undefined;
    const exploreCategory = getDirectoryCategory(exploreSlug);
    const knownStatic = Object.prototype.hasOwnProperty.call(publicPages, canonicalPath)
      ? publicPages[canonicalPath]
      : undefined;
    const metadata =
      knownStatic ??
      (exploreCategory
        ? {
            title: `${exploreCategory.headline} | ${brand.productName}`,
            description: exploreCategory.summary,
          }
        : isComparison
          ? {
              title: "Source-Backed Comparison | SideBy",
              description:
                "Review a public SideBy comparison with cited facts, scored criteria, and an auditable verdict.",
            }
          : isCollection
            ? {
                title: "Curated Comparison Collection | SideBy",
                description:
                  "Browse a public collection of source-backed SideBy comparisons, scored criteria, and cited evidence.",
              }
            : undefined);
    // The server marks comparisons that failed the public-eligibility check.
    const blockedByServer =
      document.head.querySelector('meta[name="robots"]')?.getAttribute("data-noindex-path") === canonicalPath;
    const isIndexable = Boolean(metadata) && !blockedByServer;
    const canonicalUrl = `${canonicalOrigin}${isIndexable ? canonicalPath : "/"}`;
    const ogType = isComparison || canonicalPath === "/blog" ? "article" : "website";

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
    setMeta('meta[property="og:type"]', "property", "og:type", ogType);
    setMeta('meta[property="og:site_name"]', "property", "og:site_name", brand.productName);
    setMeta('meta[property="og:title"]', "property", "og:title", document.title);
    setMeta(
      'meta[property="og:description"]',
      "property",
      "og:description",
      metadata?.description ?? "SideBy source-backed AI comparison workspace.",
    );
    setMeta('meta[property="og:url"]', "property", "og:url", canonicalUrl);
    setMeta('meta[name="twitter:card"]', "name", "twitter:card", "summary");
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

    const appStoreId = import.meta.env.VITE_APPLE_APP_STORE_ID?.trim();
    if (appStoreId && /^\d+$/.test(appStoreId)) {
      const argumentUrl = `${canonicalOrigin}${canonicalPath}`;
      setMeta(
        'meta[name="apple-itunes-app"]',
        "name",
        "apple-itunes-app",
        `app-id=${appStoreId}, app-argument=${argumentUrl}`,
      );
    }
  }, [pathname]);

  return null;
}
