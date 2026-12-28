import React, { useMemo, useRef, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { Sparkles, Loader2, ArrowRight } from "@/components/icons";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { brand, buildShareUrl } from "@/config/brand";
import { MarketingNav } from "@/components/brand/MarketingNav";
import { buildApiUrl } from "@/config/env";
import { apiFetch } from "@/lib/api";
import { isMissingEvidenceStatement } from "@/lib/evidenceUtils";

import {
  type ComparisonData,
  ComparisonHeader,
  CategorySection,
  DecisionIntelligencePanel,
  VerdictPanel,
  SourcesPanel,
  FollowUpPanel,
  EntityFactPanel,
  ConsensusPanel,
  FeatureMatrixPanel,
  TableOfContents,
  RunTelemetryPanel,
  FeedbackPanel,
  DecisionMatrixPanel,
  WatchlistPanel,
} from "@/components/Comparison/ComparisonEngine";
import { formatDate, useI18n } from "@/i18n";
import { serializeJsonLd } from "@/lib/jsonld";
import { ContextualSuggestions } from "@/components/Studio/ContextualSuggestions";
import { deriveContextualSuggestions } from "@/lib/contextualSuggestions";
import { SafePanel } from "@/components/SafePanel";

const RadarChartPanel = React.lazy(() =>
  import("@/components/Comparison/RadarChartPanel").then((m) => ({ default: m.RadarChartPanel })),
);
const AiBenchmarkPanel = React.lazy(() =>
  import("@/components/Studio/AiBenchmarkPanel").then((m) => ({ default: m.AiBenchmarkPanel })),
);

class ComparisonNotFoundError extends Error {}

const Compare = () => {
  const { t, lang } = useI18n();
  const { slug } = useParams<{ slug: string }>();
  const containerRef = useRef<HTMLDivElement>(null);

  const { data: jobData, isLoading, error } = useQuery({
    queryKey: ["public-comparison", slug],
    queryFn: async () => {
      const res = await apiFetch(buildApiUrl(`/api/comparisons/by-slug/${slug}`));
      const contentType = res.headers.get("content-type");
      if (res.status === 404) throw new ComparisonNotFoundError("Comparison not found.");
      if (!res.ok || !contentType?.includes("application/json")) throw new Error("Unable to load comparison.");
      const data = await res.json();
      return data as {
        result: ComparisonData;
        query: string;
        id: string;
        isPublic: boolean;
        createdAt?: string;
        updatedAt?: string;
      };
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const result = jobData?.result;
  // Derive exclusively from the public endpoint's projected result; never fetch private history here.
  const nextComparisons = useMemo(() => deriveContextualSuggestions(result), [result]);
  const entityFacts = useMemo(() => {
    if (!result) return { a: [] as { category: string }[], b: [] as { category: string }[] };

    const a = [];
    const b = [];

    for (const c of result.categories) {
      for (const f of c.facts) {
        if (isMissingEvidenceStatement(f.value)) continue;
        const enhancedFact = { ...f, category: c.name };
        if (f.entity === "a") {
          a.push(enhancedFact);
        } else if (f.entity === "b") {
          b.push(enhancedFact);
        }
      }
    }

    return { a, b };
  }, [result]);

  const handleRefresh = () => {
    window.location.reload();
  };

  useEffect(() => {
    // The endpoint also serves owned private comparisons. Do not expose their
    // titles, descriptions, or structured data to crawlers or link previews.
    if (!(error instanceof ComparisonNotFoundError) && jobData?.isPublic !== false) return;
    const robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) return;
    const previous = robots.content;
    robots.content = "noindex,nofollow,noarchive";
    return () => { robots.content = previous; };
  }, [error, jobData?.isPublic, slug]);

  useEffect(() => {
    if (isLoading || !result || jobData?.isPublic !== true) return;

    // 1. Update document title
    const prevTitle = document.title;
    document.title = `${result.entities.a.name} vs ${result.entities.b.name} Scorecard & Comparison | SideBy`;

    // 2. Helper to set/create meta tag
    const createdMetas: Element[] = [];
    const restoredMetas: Array<{ element: Element; prevContent: string | null }> = [];
    const setMetaTag = (nameOrProperty: string, content: string, isProperty = false) => {
      const attribute = isProperty ? "property" : "name";
      let element = document.querySelector(`meta[${attribute}="${nameOrProperty}"]`);
      if (!element) {
        element = document.createElement("meta");
        element.setAttribute(attribute, nameOrProperty);
        document.head.appendChild(element);
        createdMetas.push(element);
      } else {
        restoredMetas.push({ element, prevContent: element.getAttribute("content") });
      }
      element.setAttribute("content", content);
      return element;
    };

    // Set standard metas
    const desc = `Detailed, source-backed comparison of ${result.entities.a.name} vs ${result.entities.b.name}. Explore key features, dimension scores, and consensus verdicts.`;
    setMetaTag("description", desc);
    setMetaTag("og:type", "article", true);
    setMetaTag("og:title", `${result.entities.a.name} vs ${result.entities.b.name} Scorecard`, true);
    setMetaTag("og:description", desc, true);
    // og:url is now handled globally by RouteMetaUpdater
    setMetaTag("twitter:title", `${result.entities.a.name} vs ${result.entities.b.name} Scorecard`);
    setMetaTag("twitter:description", desc);

    const publishedIso = jobData?.createdAt ?? result.updatedAt;
    const modifiedIso = jobData?.updatedAt ?? result.updatedAt;
    if (publishedIso) setMetaTag("article:published_time", publishedIso, true);
    if (modifiedIso) setMetaTag("article:modified_time", modifiedIso, true);

    // 3. Inject structured JSON-LD Schema (@graph: WebPage, Article, BreadcrumbList, ItemList, FAQPage)
    let jsonLdScript = document.getElementById("jsonld-comparison") as HTMLScriptElement;
    if (!jsonLdScript) {
      jsonLdScript = document.createElement("script");
      jsonLdScript.id = "jsonld-comparison";
      jsonLdScript.type = "application/ld+json";
      document.head.appendChild(jsonLdScript);
    }

    const pageUrl = `${brand.url}/compare/${slug}`;
    const origin = brand.url;
    const faqItems: Array<{
      "@type": "Question";
      name: string;
      acceptedAnswer: { "@type": "Answer"; text: string };
    }> = [];

    if (result.verdict?.summary) {
      faqItems.push({
        "@type": "Question",
        name: `How do ${result.entities.a.name} and ${result.entities.b.name} compare?`,
        acceptedAnswer: {
          "@type": "Answer",
          text: result.verdict.summary,
        },
      });
    }

    if (result.verdict?.bestOverall) {
      faqItems.push({
        "@type": "Question",
        name: `Which is better overall: ${result.entities.a.name} or ${result.entities.b.name}?`,
        acceptedAnswer: {
          "@type": "Answer",
          text: `${result.verdict.bestOverall}${result.verdict.bestValue ? ` Best value: ${result.verdict.bestValue}.` : ""}`,
        },
      });
    }

    for (const category of (result.categories || []).slice(0, 3)) {
      if (category.verdict) {
        faqItems.push({
          "@type": "Question",
          name: `How do ${result.entities.a.name} and ${result.entities.b.name} compare on ${category.name}?`,
          acceptedAnswer: {
            "@type": "Answer",
            text: category.verdict,
          },
        });
      }
    }

    const citationUrls = Array.from(
      new Set(
        (result.sources || [])
          .map((source) => source.url)
          .filter((url): url is string => typeof url === "string" && /^https?:\/\//i.test(url)),
      ),
    ).slice(0, 10);

    const schemaData = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebPage",
          "@id": pageUrl,
          url: pageUrl,
          name: `${result.entities.a.name} vs ${result.entities.b.name} Scorecard & Comparison | SideBy`,
          description: desc,
          isPartOf: { "@id": `${origin}/#website` },
        },
        {
          "@type": "Article",
          "@id": `${pageUrl}#article`,
          mainEntityOfPage: { "@id": pageUrl },
          headline: `${result.entities.a.name} vs ${result.entities.b.name} Source-Backed Comparison`,
          description: desc,
          ...(publishedIso ? { datePublished: publishedIso } : {}),
          ...(modifiedIso ? { dateModified: modifiedIso } : {}),
          author: { "@id": `${origin}/#organization` },
          publisher: { "@id": `${origin}/#organization` },
          ...(citationUrls.length > 0 ? { citation: citationUrls } : {}),
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
            {
              "@type": "ListItem",
              position: 2,
              name: `${result.entities.a.name} vs ${result.entities.b.name}`,
              item: pageUrl,
            },
          ],
        },
        {
          "@type": "ItemList",
          name: `${result.entities.a.name} vs ${result.entities.b.name}`,
          numberOfItems: 2,
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: result.entities.a.name,
              description: result.entities.a.subtitle,
            },
            {
              "@type": "ListItem",
              position: 2,
              name: result.entities.b.name,
              description: result.entities.b.subtitle,
            },
          ],
        },
        ...(faqItems.length > 0 ? [{ "@type": "FAQPage", mainEntity: faqItems }] : []),
      ],
    };
    jsonLdScript.textContent = serializeJsonLd(schemaData);

    // Cleanup on unmount/re-run
    return () => {
      document.title = prevTitle;
      for (const el of createdMetas) {
        el.remove();
      }
      for (const { element, prevContent } of restoredMetas) {
        if (prevContent === null) {
          element.removeAttribute("content");
        } else {
          element.setAttribute("content", prevContent);
        }
      }
      jsonLdScript.remove();
    };
  }, [isLoading, result, jobData?.isPublic, jobData?.createdAt, jobData?.updatedAt, slug]);

  useGSAP(() => {
    if (isLoading || !result) return;
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const tl = gsap.timeline({ defaults: { clearProps: "transform" } });
      tl.from(".compare-hero-badge", { y: 10, duration: 0.45, ease: "power3.out" })
        .from(".compare-hero-title", { y: 14, duration: 0.55, ease: "expo.out" }, "-=0.3")
        .from(".compare-content-grid", { y: 18, duration: 0.6, ease: "expo.out" }, "-=0.35");
    });

    return () => mm.revert();
  }, { scope: containerRef, dependencies: [isLoading, result] });

  return (
    <div ref={containerRef} className="min-h-screen overflow-x-clip bg-[#030303] text-white selection:bg-orange-500/30 relative">
      <div className="pointer-events-none fixed inset-0 opacity-[0.03] z-0">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff08_1px,transparent_1px),linear-gradient(to_bottom,#ffffff08_1px,transparent_1px)] bg-[size:64px_64px]" />
      </div>
      
      <MarketingNav />

      <main className="relative z-10 mx-auto max-w-7xl px-4 pb-24 pt-12 sm:px-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-32">
            <div className="text-center">
              <Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin text-orange-400" />
              <p className="text-sm text-white/70">{t("pub.loading")}</p>
            </div>
          </div>
        ) : error || !result ? (
          <div className="flex flex-col items-center justify-center py-32 text-center">
            <h1 className="mb-4 font-serif text-4xl text-white/85">{t("pub.notFound")}</h1>
            <p className="mb-8 text-sm text-white/70 max-w-md">
              {t("pub.notFoundBody")}
            </p>
            <div className="flex flex-wrap justify-center gap-2 mb-8 max-w-lg">
              {["Supabase vs Firebase", "Cursor vs Windsurf", "React vs Vue"].map((q) => (
                <Link
                  key={q}
                  to={`/app/comparisons?q=${encodeURIComponent(q)}`}
                  className="rounded-full border border-white/[0.12] bg-[#111] px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-white/75 transition-all hover:border-orange-500/30 hover:bg-orange-500/10 hover:text-orange-300"
                >
                  {q}
                </Link>
              ))}
            </div>
            <Link
              to="/"
              className="rounded-xl bg-white px-6 py-3 text-xs font-bold uppercase tracking-widest text-black transition-colors hover:bg-white/90"
            >
              {t("pub.home")}
            </Link>
          </div>
        ) : (
          <>
            <section className="mb-10">
              <div className="compare-hero-badge mb-4 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-orange-300">
                <Sparkles className="h-3.5 w-3.5" /> {t("pub.badge")}
              </div>
              <h1 className="compare-hero-title font-serif text-4xl text-white sm:text-5xl">
                <span className="text-orange-300">{result.entities.a.name}</span>
                <span className="mx-4 font-sans text-xl italic font-light text-white/70">vs</span>
                <span className="text-cyan-300">{result.entities.b.name}</span>
              </h1>
              <p className="compare-hero-desc mt-3 text-sm text-white/70">{brand.tagline} — {brand.domain}</p>
              {result.verdict?.summary && (
                <div className="mt-5 max-w-4xl rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-orange-200">
                    <span>{t("pub.quickAnswer")}</span>
                    {result.verdict.bestOverall && (
                      <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-0.5 text-[10px] text-emerald-200">
                        {t("pub.overallWinner", { name: result.verdict.bestOverall })}
                      </span>
                    )}
                    <span className="text-white/70">
                      {t("pub.citedSources", { count: result.sources?.length ?? result.sourceCount ?? 0 })}
                    </span>
                    {(jobData?.updatedAt ?? result.updatedAt) && (
                      <span className="text-white/70">
                        {t("pub.updatedLabel", {
                          date: formatDate(jobData?.updatedAt ?? result.updatedAt, lang),
                        })}
                      </span>
                    )}
                  </div>
                  <p className="mt-2.5 text-sm leading-6 text-white/85">{result.verdict.summary}</p>
                </div>
              )}
              {result.provenance === "illustrative" && (
                <div className="mt-6 max-w-3xl rounded-xl border border-amber-400/20 bg-amber-400/[0.07] px-4 py-3 text-sm leading-6 text-amber-100/90">
                  {t("pub.sample")}
                </div>
              )}
            </section>

            <div className="compare-content-grid grid gap-10 lg:grid-cols-12 relative items-start">
              <div className="space-y-10 lg:col-span-8">
                <ComparisonHeader result={result} onRefresh={handleRefresh} comparisonId={jobData.id} />
                <SafePanel panelName="AI Benchmarks" resetKey={jobData.id}>
                  <React.Suspense fallback={<div className="min-h-[120px]" aria-hidden="true" />}>
                    <AiBenchmarkPanel result={result} historical />
                  </React.Suspense>
                </SafePanel>
                <DecisionIntelligencePanel
                  result={result}
                  activity={[]}
                  comparisonId={jobData.id}
                />
                
                <SafePanel panelName="Radar Chart" resetKey={jobData.id}>
                  <React.Suspense fallback={<div className="min-h-[280px] rounded-2xl border border-white/10 bg-white/[0.02]" aria-hidden="true" />}>
                    <RadarChartPanel result={result} />
                  </React.Suspense>
                </SafePanel>
                <ConsensusPanel result={result} />
                <FeatureMatrixPanel result={result} />
                <DecisionMatrixPanel result={result} comparisonId={jobData.id} />

                <div className="space-y-10">
                  {result.categories.map((cat, i) => (
                    <CategorySection key={cat.name} category={cat} entities={result.entities} index={i} />
                  ))}
                </div>
              </div>
              <aside className="space-y-6 lg:col-span-4 lg:sticky lg:top-24 self-start pb-8 lg:h-[calc(100vh-6rem)] lg:overflow-y-auto no-scrollbar">
                <TableOfContents result={result} />
                <VerdictPanel result={result} />
                <WatchlistPanel result={result} comparisonId={jobData.id} />
                <EntityFactPanel result={result} facts={entityFacts} />
                <SourcesPanel sources={result.sources} isPublicSeoView={jobData?.isPublic === true} />
                <RunTelemetryPanel result={result} />
                <FeedbackPanel />
                <FollowUpPanel
                  comparisonId={jobData.id}
                  result={result}
                  unavailable={result.provenance === "illustrative"}
                />
              </aside>
            </div>

            <section className="mt-20 border-t border-white/[0.06] pt-12">
              <ContextualSuggestions suggestions={nextComparisons} />
              <div className="mt-8 text-center">
                <Link to="/" className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-white/70 hover:text-orange-300 transition-colors">
                  <ArrowRight className="h-3 w-3" />
                  {t("pub.create")}
                </Link>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
};

export default Compare;
