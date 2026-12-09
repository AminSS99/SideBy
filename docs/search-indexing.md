# SideBy search indexing

The canonical GSC Domain property is `sideby.ink`. Other companies using
SideBy (including sideby.ai and sideby.eu) are not domains for this project.

## Implementation

- `src/config/seo.ts` defines the public routes, metadata, and source files.
- The production build generates visible HTML summaries, navigation, canonical
  URLs, social metadata, and WebPage/BreadcrumbList JSON-LD for 14 public routes.
  These are summaries, not full server-rendered React pages. JavaScript still
  supplies full page content and the comparison workspace.
- Explicit Vercel rewrites serve these files before the SPA fallback.
- The shared route list drives client metadata and both sitemaps, including iOS
  and Changelog. Auth and app URLs carry an HTTP `X-Robots-Tag: noindex`.
- `robots.txt` advertises the build-time sitemap and the live database sitemap.
  The live endpoint discovers newly published comparisons between deployments.
  Both retain the existing completed/public/publication-scope filters.
- Production builds check generated HTML, JSON-LD, sitemap coverage, and rewrite
  ordering. `pnpm run typecheck` and the RouteMetaUpdater tests check app changes.

## After deployment

1. In the verified `sideby.ink` GSC property, submit:
   - `https://sideby.ink/sitemap.xml`
   - `https://sideby.ink/api/seo/sitemap`
2. Inspect `https://sideby.ink/`, `/features`, `/pricing`, `/docs`, and `/ios`.
   Run the live test; check HTTP 200, crawl permission, rendered content,
   Google-selected canonical, and indexing exclusion reasons. Request indexing
   for the homepage and key pages after the deployment is live.
3. Confirm the live sitemaps fetch successfully and only contain pages that
   actually resolve to public results. A public comparison still depends on
   client rendering; missing/withdrawn results need separate soft-404 handling.
4. Monitor branded queries (`SideBy`, `SideBy AI`, `SideBy comparison`) and indexed
   pages in Search Console. A web search alone cannot establish Google's index
   coverage or reproduce every user's ranking.
5. Keep the product name, domain, and description consistent on genuine company
   profiles and links from SnapSolve. Build useful, original comparison content.

Google chooses rankings, snippets, site names, and sitelinks. The OpenBot screenshot
is an appearance reference, not a layout a sitemap can force. These fixes improve
crawlability and consistency; they do not guarantee first place or immediate change.

Google references:
- https://developers.google.com/search/docs/appearance/site-names
- https://developers.google.com/search/docs/appearance/sitelinks
- https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
