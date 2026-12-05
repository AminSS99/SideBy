import { useEffect } from "react";
import { useLocation } from "react-router-dom";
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
    const metadata = (Object.prototype.hasOwnProperty.call(publicPages, canonicalPath) ? publicPages[canonicalPath] : undefined) ?? (isComparison
      ? {
          title: "Source-Backed Comparison | SideBy",
          description:
            "Review a public SideBy comparison with cited facts, scored criteria, and an auditable verdict.",
        }
      : undefined);
    const isIndexable = Boolean(metadata);
    const canonicalUrl = `${canonicalOrigin}${isIndexable ? canonicalPath : "/"}`;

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
  }, [pathname]);

  return null;
}
