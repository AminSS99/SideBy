import { useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  FileSearch,
  Scale,
  Search,
  Sparkles,
} from "@/components/icons";
import { MarketingNav } from "@/components/brand/MarketingNav";
import { MarketingFooter } from "@/components/brand/MarketingFooter";
import { JsonLd } from "@/components/seo/JsonLd";
import { useAuth } from "@/contexts/AuthContext";
import { brand } from "@/config/brand";
import { buildApiUrl } from "@/config/env";
import { apiFetch } from "@/lib/api";
import {
  COMPARISON_DIRECTORY,
  DIRECTORY_GROUPS,
  getDirectoryCategory,
  type DirectoryGroup,
} from "@/lib/comparisonDirectory";
import { getComparisonCategoryDefinition } from "@/lib/comparisonTaxonomy";
import { formatDate, useI18n } from "@/i18n";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { usePageTitle } from "@/hooks/usePageTitle";

type PublicDirectoryEntry = {
  slug: string;
  query: string;
  entityA: string;
  entityB: string;
  category: string;
  bestOverall: string | null;
  sourceCount: number;
  updatedAt?: string;
};

export default function Explore() {
  const { category: categorySlug } = useParams<{ category?: string }>();
  const { t, lang } = useI18n();
  const { session } = useAuth();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [activeGroup, setActiveGroup] = useState<DirectoryGroup | "all">("all");

  const activeCategory = useMemo(
    () => getDirectoryCategory(categorySlug),
    [categorySlug],
  );

  usePageTitle(
    activeCategory
      ? `${activeCategory.headline} | ${brand.productName}`
      : `${t("explore.badge")} | ${brand.productName}`,
  );

  const publicDirectoryQuery = useQuery({
    queryKey: ["public-comparisons-directory"],
    queryFn: async () => {
      const res = await apiFetch(
        buildApiUrl("/api/comparisons?action=public-directory"),
      );
      if (!res.ok) return [] as PublicDirectoryEntry[];
      const payload = (await res.json()) as {
        comparisons?: PublicDirectoryEntry[];
      };
      return Array.isArray(payload.comparisons) ? payload.comparisons : [];
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const publicComparisons = useMemo(
    () => publicDirectoryQuery.data ?? [],
    [publicDirectoryQuery.data],
  );

  const publicBySlug = useMemo(
    () => new Map(publicComparisons.map((item) => [item.slug, item])),
    [publicComparisons],
  );

  const startComparison = (query: string) => {
    const destination = `/app/comparisons?q=${encodeURIComponent(query)}`;
    navigate(
      session
        ? destination
        : `/auth/sign-in?redirect_url=${encodeURIComponent(destination)}`,
    );
  };

  const filteredCategories = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return COMPARISON_DIRECTORY.filter((cat) => {
      if (activeGroup !== "all" && cat.group !== activeGroup) return false;
      if (!needle) return true;
      if (
        cat.name.toLowerCase().includes(needle) ||
        cat.headline.toLowerCase().includes(needle) ||
        cat.summary.toLowerCase().includes(needle)
      ) {
        return true;
      }
      return cat.matchups.some(
        (m) =>
          m.entityA.toLowerCase().includes(needle) ||
          m.entityB.toLowerCase().includes(needle) ||
          m.angle.toLowerCase().includes(needle),
      );
    });
  }, [activeGroup, search]);

  const categoryPublished = useMemo(() => {
    if (!activeCategory) return [];
    const curatedSlugs = new Set(activeCategory.matchups.map((m) => m.slug));
    return publicComparisons.filter(
      (item) =>
        item.category === activeCategory.taxonomyCategory ||
        curatedSlugs.has(item.slug),
    );
  }, [activeCategory, publicComparisons]);

  const relatedCategories = useMemo(() => {
    if (!activeCategory) return [];
    return COMPARISON_DIRECTORY.filter(
      (cat) =>
        cat.slug !== activeCategory.slug &&
        cat.group === activeCategory.group,
    ).slice(0, 4);
  }, [activeCategory]);

  const jsonLd = useMemo(() => {
    if (activeCategory) {
      const pageUrl = `${brand.url}/explore/${activeCategory.slug}`;
      return {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "CollectionPage",
            "@id": pageUrl,
            url: pageUrl,
            name: activeCategory.headline,
            description: activeCategory.summary,
            isPartOf: { "@id": `${brand.url}/#website` },
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${brand.url}/` },
              {
                "@type": "ListItem",
                position: 2,
                name: "Explore Categories",
                item: `${brand.url}/explore`,
              },
              {
                "@type": "ListItem",
                position: 3,
                name: activeCategory.name,
                item: pageUrl,
              },
            ],
          },
          {
            "@type": "ItemList",
            name: activeCategory.headline,
            numberOfItems: activeCategory.matchups.length,
            itemListElement: activeCategory.matchups.map((m, idx) => ({
              "@type": "ListItem",
              position: idx + 1,
              name: `${m.entityA} vs ${m.entityB}`,
              description: m.angle,
              url: publicBySlug.has(m.slug)
                ? `${brand.url}/compare/${m.slug}`
                : `${brand.url}/app/comparisons?q=${encodeURIComponent(m.query)}`,
            })),
          },
          {
            "@type": "FAQPage",
            mainEntity: activeCategory.faqs.map((faq) => ({
              "@type": "Question",
              name: faq.question,
              acceptedAnswer: { "@type": "Answer", text: faq.answer },
            })),
          },
        ],
      };
    }

    const indexUrl = `${brand.url}/explore`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          "@id": indexUrl,
          url: indexUrl,
          name: `${brand.productName} Comparison Directory`,
          description: t("explore.lede"),
          isPartOf: { "@id": `${brand.url}/#website` },
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${brand.url}/` },
            { "@type": "ListItem", position: 2, name: "Explore", item: indexUrl },
          ],
        },
        {
          "@type": "ItemList",
          name: "Comparison Categories",
          numberOfItems: COMPARISON_DIRECTORY.length,
          itemListElement: COMPARISON_DIRECTORY.map((cat, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            name: cat.headline,
            description: cat.summary,
            url: `${brand.url}/explore/${cat.slug}`,
          })),
        },
      ],
    };
  }, [activeCategory, publicBySlug, t]);

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      return runGsapMotion(() => {
        gsap.from(".explore-hero", {
          y: 16,
          duration: DURATION.medium,
          ease: EASE.settle,
          clearProps: "transform",
        });
        const cards = gsap.utils.toArray<HTMLElement>(".explore-card", root);
        if (cards.length) {
          gsap.from(cards.slice(0, 12), {
            y: 12,
            duration: DURATION.short,
            stagger: 0.03,
            ease: EASE.out,
            clearProps: "transform",
          });
        }
      });
    },
    { scope: rootRef, dependencies: [categorySlug, activeGroup] },
  );

  const taxonomyDef = activeCategory
    ? getComparisonCategoryDefinition(activeCategory.taxonomyCategory)
    : null;

  return (
    <div
      ref={rootRef}
      className="relative min-h-screen overflow-x-clip bg-[#070605] text-[#fdfbf7] selection:bg-orange-500/30"
    >
      <JsonLd id="jsonld-explore" data={jsonLd} />
      <div className="pointer-events-none fixed inset-0 opacity-[0.035] [background-image:linear-gradient(rgba(255,255,255,.35)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.35)_1px,transparent_1px)] [background-size:72px_72px] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
      <MarketingNav />

      <main className="relative z-10 mx-auto max-w-7xl px-4 pb-24 pt-10 sm:px-6 sm:pt-16">
        {activeCategory && taxonomyDef ? (
          <div className="space-y-12">
            <header className="explore-hero max-w-4xl">
              <Link
                to="/explore"
                className="inline-flex min-h-10 items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-orange-300 transition hover:text-orange-200"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> {t("explore.backAll")}
              </Link>
              <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-orange-300/20 bg-orange-400/[0.08] px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-orange-200">
                <Compass className="h-3.5 w-3.5" /> {activeCategory.name}
              </div>
              <h1 className="mt-5 font-serif text-4xl leading-[1.02] tracking-tight text-white sm:text-6xl">
                {activeCategory.headline}
              </h1>
              <p className="mt-4 text-base leading-7 text-white/80 sm:text-lg">
                {activeCategory.summary}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() =>
                    startComparison(
                      activeCategory.matchups[0]?.query ??
                        `${activeCategory.name} comparison`,
                    )
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-orange-100"
                >
                  {t("explore.runCustom")}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </header>

            <section className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-orange-300">
                  <Scale className="h-4 w-4" /> {t("explore.criteriaHeading")}
                </div>
                <ul className="mt-4 space-y-3">
                  {taxonomyDef.defaultDimensions.map((dim) => (
                    <li
                      key={dim.name}
                      className="rounded-2xl border border-white/[0.07] bg-black/30 px-4 py-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">
                          {dim.name}
                        </span>
                        <span className="font-mono text-xs text-orange-200">
                          {dim.weight.toFixed(2)}x
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-5 text-white/70">
                        {dim.description}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-orange-300">
                  <FileSearch className="h-4 w-4" /> {t("explore.sourcesHeading")}
                </div>
                <ul className="mt-4 space-y-2.5">
                  {activeCategory.trustedSources.map((src) => (
                    <li
                      key={src}
                      className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-black/30 px-4 py-3 text-sm text-white/80"
                    >
                      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-orange-300" />
                      <span>{src}</span>
                    </li>
                  ))}
                </ul>
                {taxonomyDef.disclaimer && (
                  <p className="mt-5 rounded-xl border border-amber-300/20 bg-amber-400/[0.07] p-4 text-xs leading-5 text-amber-100/90">
                    {taxonomyDef.disclaimer}
                  </p>
                )}
              </div>
            </section>

            <section>
              <h2 className="font-serif text-3xl text-white">
                {t("explore.matchupsHeading")}
              </h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {activeCategory.matchups.map((matchup) => {
                  const published = publicBySlug.get(matchup.slug);
                  if (published) {
                    return (
                      <Link
                        key={matchup.slug}
                        to={`/compare/${matchup.slug}`}
                        className="explore-card group flex flex-col justify-between rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.05] p-5 transition hover:border-emerald-300/50"
                      >
                        <div>
                          <span className="inline-block rounded-full border border-emerald-300/25 bg-emerald-400/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                            {t("explore.viewScorecard")}
                          </span>
                          <h3 className="mt-3 font-serif text-xl text-white group-hover:text-emerald-200">
                            {matchup.entityA} vs {matchup.entityB}
                          </h3>
                          <p className="mt-2 text-xs leading-5 text-white/75">
                            {matchup.angle}
                          </p>
                        </div>
                        <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                          /compare/{matchup.slug}{" "}
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                        </span>
                      </Link>
                    );
                  }

                  return (
                    <button
                      key={matchup.slug}
                      type="button"
                      onClick={() => startComparison(matchup.query)}
                      className="explore-card group flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-left transition hover:border-orange-300/35 hover:bg-orange-400/[0.06]"
                    >
                      <div>
                        <h3 className="font-serif text-xl text-white group-hover:text-orange-200">
                          {matchup.entityA} vs {matchup.entityB}
                        </h3>
                        <p className="mt-2 text-xs leading-5 text-white/75">
                          {matchup.angle}
                        </p>
                      </div>
                      <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-orange-300">
                        {matchup.query}
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {categoryPublished.length > 0 && (
              <section>
                <h2 className="font-serif text-3xl text-white">
                  {t("explore.communityHeading")}
                </h2>
                <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {categoryPublished.map((item) => (
                    <Link
                      key={item.slug}
                      to={`/compare/${item.slug}`}
                      className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-orange-300/35"
                    >
                      <div>
                        <p className="font-serif text-lg text-white group-hover:text-orange-200">
                          {item.entityA && item.entityB
                            ? `${item.entityA} vs ${item.entityB}`
                            : item.query}
                        </p>
                        {item.bestOverall && (
                          <p className="mt-1 text-xs text-white/70">
                            {t("pub.overallWinner", { name: item.bestOverall })}
                          </p>
                        )}
                      </div>
                      <div className="mt-3 flex items-center justify-between text-[11px] text-white/65">
                        <span>
                          {t("pub.citedSources", { count: item.sourceCount })}
                        </span>
                        {item.updatedAt && (
                          <span>
                            {t("pub.updatedLabel", {
                              date: formatDate(item.updatedAt, lang),
                            })}
                          </span>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            <section className="rounded-3xl border border-white/10 bg-white/[0.025] p-6 sm:p-8">
              <h2 className="font-serif text-2xl text-white">
                {t("explore.faqHeading")}
              </h2>
              <div className="mt-5 space-y-4">
                {activeCategory.faqs.map((faq) => (
                  <div
                    key={faq.question}
                    className="rounded-2xl border border-white/[0.07] bg-black/30 p-4"
                  >
                    <h3 className="text-sm font-semibold text-white">
                      {faq.question}
                    </h3>
                    <p className="mt-1.5 text-sm leading-6 text-white/75">
                      {faq.answer}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {relatedCategories.length > 0 && (
              <section>
                <h2 className="font-serif text-2xl text-white">
                  {t("explore.relatedHeading")}
                </h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {relatedCategories.map((rel) => (
                    <Link
                      key={rel.slug}
                      to={`/explore/${rel.slug}`}
                      className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-orange-300/35"
                    >
                      <p className="text-sm font-semibold text-white">
                        {rel.name}
                      </p>
                      <p className="mt-1 line-clamp-2 text-xs text-white/70">
                        {rel.summary}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="space-y-12">
            <header className="explore-hero mx-auto max-w-4xl text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-orange-300/20 bg-orange-400/[0.08] px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-orange-200">
                <Compass className="h-3.5 w-3.5" /> {t("explore.badge")}
              </div>
              <h1 className="mt-5 font-serif text-4xl leading-[1.02] tracking-tight text-white sm:text-6xl">
                {t("explore.title")}
              </h1>
              <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-white/75 sm:text-lg">
                {t("explore.lede")}
              </p>

              <div className="mx-auto mt-7 max-w-xl">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t("explore.searchPlaceholder")}
                    aria-label={t("explore.searchPlaceholder")}
                    className="h-12 w-full rounded-2xl border border-white/15 bg-white/[0.04] pl-11 pr-4 text-sm text-white placeholder:text-white/50 focus:border-orange-300/50 focus:outline-none focus:ring-2 focus:ring-orange-400/40"
                  />
                </div>
              </div>

              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveGroup("all")}
                  className={`min-h-10 rounded-full border px-4 text-xs font-semibold transition ${
                    activeGroup === "all"
                      ? "border-orange-300/50 bg-orange-400/15 text-orange-200"
                      : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/25"
                  }`}
                >
                  {t("explore.allGroups")}
                </button>
                {DIRECTORY_GROUPS.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setActiveGroup(group.id)}
                    className={`min-h-10 rounded-full border px-4 text-xs font-semibold transition ${
                      activeGroup === group.id
                        ? "border-orange-300/50 bg-orange-400/15 text-orange-200"
                        : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/25"
                    }`}
                  >
                    {group.label}
                  </button>
                ))}
              </div>
            </header>

            {filteredCategories.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] px-6 py-12 text-center text-sm text-white/75">
                {t("explore.noResults")}
              </div>
            ) : (
              <section className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {filteredCategories.map((cat) => (
                  <article
                    key={cat.slug}
                    className="explore-card flex flex-col justify-between rounded-3xl border border-white/10 bg-white/[0.03] p-6 transition hover:border-orange-300/30"
                  >
                    <div>
                      <Link
                        to={`/explore/${cat.slug}`}
                        className="group block"
                      >
                        <h2 className="font-serif text-2xl text-white transition group-hover:text-orange-200">
                          {cat.headline}
                        </h2>
                        <p className="mt-2 text-sm leading-6 text-white/75">
                          {cat.summary}
                        </p>
                      </Link>
                      <ul className="mt-4 space-y-1.5">
                        {cat.matchups.slice(0, 3).map((m) => (
                          <li key={m.slug} className="text-xs text-white/70">
                            •{" "}
                            {publicBySlug.has(m.slug) ? (
                              <Link
                                to={`/compare/${m.slug}`}
                                className="underline decoration-emerald-400/40 underline-offset-2 hover:text-emerald-200"
                              >
                                {m.entityA} vs {m.entityB}
                              </Link>
                            ) : (
                              <span>
                                {m.entityA} vs {m.entityB}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Link
                      to={`/explore/${cat.slug}`}
                      className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-orange-300 hover:text-orange-200"
                    >
                      {cat.name} ({cat.matchups.length})
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </article>
                ))}
              </section>
            )}

            {publicComparisons.length > 0 && (
              <section>
                <h2 className="font-serif text-3xl text-white">
                  {t("explore.communityHeading")}
                </h2>
                <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {publicComparisons.slice(0, 12).map((item) => (
                    <Link
                      key={item.slug}
                      to={`/compare/${item.slug}`}
                      className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-orange-300/35"
                    >
                      <p className="font-serif text-lg text-white group-hover:text-orange-200">
                        {item.entityA && item.entityB
                          ? `${item.entityA} vs ${item.entityB}`
                          : item.query}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-white/65">
                        <span>
                          {t("pub.citedSources", { count: item.sourceCount })}
                        </span>
                        {item.updatedAt && (
                          <span>
                            {t("pub.updatedLabel", {
                              date: formatDate(item.updatedAt, lang),
                            })}
                          </span>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <MarketingFooter />
    </div>
  );
}
