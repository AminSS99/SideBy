import React, { useState, useMemo, useRef, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { Sparkles, Loader2, ArrowRight } from "@/components/icons";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { brand, buildShareUrl } from "@/config/brand";
import { MarketingNav } from "@/components/brand/MarketingNav";
import { buildApiUrl } from "@/config/env";
import { apiFetch } from "@/lib/api";

import {
  type ComparisonData,
  ComparisonHeader,
  CategorySection,
  DecisionIntelligencePanel,
  VerdictPanel,
  SourcesPanel,
  FollowUpPanel,
  EntityFactPanel,
  RadarChartPanel,
  ConsensusPanel,
  FeatureMatrixPanel,
  TableOfContents,
  RunTelemetryPanel,
  FeedbackPanel,
  DecisionMatrixPanel,
  WatchlistPanel,
} from "@/components/Comparison/ComparisonEngine";
import { useT } from "@/i18n";

class ComparisonNotFoundError extends Error {}

const Compare = () => {
  const t = useT();
  const { slug } = useParams<{ slug: string }>();
  const [followUp, setFollowUp] = useState("");
  const [followUpAnswer, setFollowUpAnswer] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const { data: jobData, isLoading, error } = useQuery({
    queryKey: ["public-comparison", slug],
    queryFn: async () => {
      const res = await apiFetch(buildApiUrl(`/api/comparisons/by-slug/${slug}`));
      const contentType = res.headers.get("content-type");
      if (res.status === 404) throw new ComparisonNotFoundError("Comparison not found.");
      if (!res.ok || !contentType?.includes("application/json")) throw new Error("Unable to load comparison.");
      const data = await res.json();
      return data as { result: ComparisonData; query: string; id: string; isPublic: boolean };
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const result = jobData?.result;
  const entityFacts = useMemo(() => {
    if (!result) return { a: [] as { category: string }[], b: [] as { category: string }[] };

    const a = [];
    const b = [];

    for (const c of result.categories) {
      for (const f of c.facts) {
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
    setMetaTag("og:title", `${result.entities.a.name} vs ${result.entities.b.name} Scorecard`, true);
    setMetaTag("og:description", desc, true);
    // og:url is now handled globally by RouteMetaUpdater
    setMetaTag("twitter:title", `${result.entities.a.name} vs ${result.entities.b.name} Scorecard`);
    setMetaTag("twitter:description", desc);

    // 3. Inject JSON-LD Schema
    let jsonLdScript = document.getElementById("jsonld-comparison") as HTMLScriptElement;
    if (!jsonLdScript) {
      jsonLdScript = document.createElement("script");
      jsonLdScript.id = "jsonld-comparison";
      jsonLdScript.type = "application/ld+json";
      document.head.appendChild(jsonLdScript);
    }
    
    const schemaData = {
      "@context": "https://schema.org",
      "@type": "WebPage",
      "url": buildShareUrl(result.slug || slug || ""),
      "name": `${result.entities.a.name} vs ${result.entities.b.name} Comparison`,
      "description": desc,
      "isPartOf": { "@id": `${brand.url}/#website` },
    };
    jsonLdScript.textContent = JSON.stringify(schemaData);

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
  }, [isLoading, result, jobData?.isPublic, slug]);

  useGSAP(() => {
    if (isLoading || !result) return;
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const tl = gsap.timeline({ defaults: { clearProps: "transform,opacity" } });
      tl.from(".compare-hero-badge", { y: 20, opacity: 0, duration: 0.7, ease: "power3.out" })
        .from(".compare-hero-title", { y: 28, opacity: 0, duration: 0.85, ease: "expo.out" }, "-=0.5")
        .from(".compare-hero-desc", { opacity: 0, duration: 0.65 }, "-=0.4")
        .from(".compare-content-grid", { y: 36, opacity: 0, duration: 0.9, ease: "expo.out" }, "-=0.5");
    });

    return () => mm.revert();
  }, { scope: containerRef, dependencies: [isLoading, result] });

  return (
    <div ref={containerRef} className="min-h-screen overflow-x-hidden bg-[#030303] text-white selection:bg-orange-500/30 relative">
      <div className="pointer-events-none fixed inset-0 opacity-[0.03] z-0">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff08_1px,transparent_1px),linear-gradient(to_bottom,#ffffff08_1px,transparent_1px)] bg-[size:64px_64px]" />
      </div>
      
      <MarketingNav />

      <main className="relative z-10 mx-auto max-w-7xl px-4 pb-24 pt-12 sm:px-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-32">
            <div className="text-center">
              <Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin text-orange-500/50" />
              <p className="text-sm text-white/30">{t("pub.loading")}</p>
            </div>
          </div>
        ) : error || !result ? (
          <div className="flex flex-col items-center justify-center py-32 text-center">
            <p className="mb-4 font-serif text-4xl text-white/20">{t("pub.notFound")}</p>
            <p className="mb-8 text-sm text-white/30 max-w-md">
              {t("pub.notFoundBody")}
            </p>
            <div className="flex flex-wrap justify-center gap-2 mb-8 max-w-lg">
              {["Supabase vs Firebase", "Cursor vs Windsurf", "React vs Vue"].map((q) => (
                <Link
                  key={q}
                  to={`/app/comparisons?q=${encodeURIComponent(q)}`}
                  className="rounded-full border border-white/[0.06] bg-[#111] px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-white/40 transition-all hover:border-orange-500/30 hover:bg-orange-500/10 hover:text-orange-400"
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
              <div className="compare-hero-badge mb-4 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-orange-500">
                <Sparkles className="h-3.5 w-3.5" /> {t("pub.badge")}
              </div>
              <h1 className="compare-hero-title font-serif text-4xl text-white sm:text-5xl">
                <span className="bg-gradient-to-b from-orange-400 to-orange-600 bg-clip-text text-transparent">{result.entities.a.name}</span>
                <span className="mx-4 font-sans text-xl italic font-light text-white/15">vs</span>
                <span className="bg-gradient-to-b from-cyan-400 to-blue-600 bg-clip-text text-transparent">{result.entities.b.name}</span>
              </h1>
              <p className="compare-hero-desc mt-3 text-sm text-white/30">{brand.tagline} — {brand.domain}</p>
              {result.provenance === "illustrative" && (
                <div className="mt-6 max-w-3xl rounded-xl border border-amber-400/20 bg-amber-400/[0.07] px-4 py-3 text-sm leading-6 text-amber-100/70">
                  {t("pub.sample")}
                </div>
              )}
            </section>

            <div className="compare-content-grid grid gap-10 lg:grid-cols-12 relative items-start">
              <div className="space-y-10 lg:col-span-8">
                <ComparisonHeader result={result} onRefresh={handleRefresh} comparisonId={jobData.id} />
                <DecisionIntelligencePanel
                  result={result}
                  activity={[]}
                  comparisonId={jobData.id}
                />
                
                <RadarChartPanel result={result} />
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
                <SourcesPanel sources={result.sources} />
                <RunTelemetryPanel result={result} />
                <FeedbackPanel />
                <FollowUpPanel comparisonId={jobData.id} />
              </aside>
            </div>

            <section className="mt-20 border-t border-white/[0.06] pt-12">
              <p className="mb-6 text-center text-sm text-white/25">{t("pub.another")}</p>
              <div className="flex flex-wrap justify-center gap-3">
                {["Supabase vs Firebase", "Cursor vs Windsurf", "ChatGPT Plus vs Claude Pro", "Vercel vs Render"].map((q) => {
                  return (
                    <Link key={q} to={`/app/comparisons?q=${encodeURIComponent(q)}`} className="rounded-full border border-white/[0.06] bg-[#111] px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-white/40 transition-all hover:border-orange-500/30 hover:bg-orange-500/10 hover:text-orange-400">
                      {q}
                    </Link>
                  );
                })}
              </div>
              <div className="mt-8 text-center">
                <Link to="/" className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-white/30 hover:text-orange-400 transition-colors">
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
