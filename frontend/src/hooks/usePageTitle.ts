import { useEffect } from "react";
import { normalizePublicPath, publicPages } from "@/lib/public-page-seo";

/**
 * usePageTitle
 * Updates the document title when the component mounts.
 * Appends the product name automatically.
 */
export const usePageTitle = (title: string) => {
  useEffect(() => {
    const previousTitle = document.title;
    // Keep public page titles consistent with the HTML served to crawlers.
    const metadata = publicPages[normalizePublicPath(window.location.pathname)];
    document.title = metadata?.title ?? (title ? `${title} · SideBy` : "SideBy");
    return () => {
      document.title = previousTitle;
    };
  }, [title]);
};

export default usePageTitle;
