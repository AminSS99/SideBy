import { useMemo, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ArrowUpRight, Loader2 } from "@/components/icons";
import { MarketingNav } from "@/components/brand/MarketingNav";
import { JsonLd } from "@/components/seo/JsonLd";
import { brand } from "@/config/brand";
import { formatDate, useI18n } from "@/i18n";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { usePageTitle } from "@/hooks/usePageTitle";
import { apiJson, type PublicCollection as PublicCollectionData } from "@/lib/studioApi";
import { Leaderboard } from "@/pages/app/CollectionsPage";
import { EmptyNote, studioPanel } from "@/components/Studio/primitives";
import { cn } from "@/lib/utils";

/** Public, read-only view of a shared collection: only published, publish-eligible comparisons appear. */
export default function PublicCollection() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { t, lang } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: ["public-collection", slug],
    enabled: /^[a-z0-9]{8,32}$/.test(slug),
    retry: false,
    queryFn: ({ signal }) => apiJson<PublicCollectionData>(`/api/public/collections/${slug}`, { signal }),
  });
  usePageTitle(query.data?.collection.name ?? t("st.col.pageTitle"));

  const collectionSchema = useMemo(() => {
    const data = query.data;
    if (!data) return null;
    const pageUrl = `${brand.url}/collections/${slug}`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          "@id": pageUrl,
          url: pageUrl,
          name: data.collection.name,
          description:
            data.collection.description ??
            `Curated public comparison collection on ${brand.productName} with cited facts and ranked verdicts.`,
          dateModified: data.collection.updatedAt,
          isPartOf: { "@id": `${brand.url}/#website` },
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${brand.url}/` },
            { "@type": "ListItem", position: 2, name: data.collection.name, item: pageUrl },
          ],
        },
        {
          "@type": "ItemList",
          name: data.collection.name,
          numberOfItems: data.items.length,
          itemListElement: data.items.slice(0, 20).map((item, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            name: item.entityA && item.entityB ? `${item.entityA} vs ${item.entityB}` : item.query,
            url: `${brand.url}/compare/${item.slug}`,
          })),
        },
      ],
    };
  }, [query.data, slug]);

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || !query.data) return;
      return runGsapMotion(() => {
        gsap.from(".pub-col-hero", { y: 14, duration: DURATION.medium, ease: EASE.settle, clearProps: "transform" });
        const items = gsap.utils.toArray<HTMLElement>(".pub-col-item", root);
        if (items.length) {
          gsap.from(items, { y: 10, duration: DURATION.short, stagger: 0.04, ease: EASE.out, clearProps: "transform" });
        }
      });
    },
    { scope: rootRef, dependencies: [query.data] },
  );

  return (
    <div ref={rootRef} className="relative min-h-screen overflow-x-clip bg-[#030303] text-white">
      <JsonLd id="jsonld-collection" data={collectionSchema} />
      <MarketingNav />
      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-24 pt-12 sm:px-6">
        {query.isLoading ? (
          <div className="flex justify-center py-32">
            <Loader2 className="h-8 w-8 animate-spin text-yellow-300" />
          </div>
        ) : query.isError || !query.data ? (
          <div className="py-24 text-center">
            <h1 className="font-serif text-4xl text-white/85">{t("st.pub.notFound")}</h1>
            <p className="mx-auto mt-4 max-w-md text-sm text-white/60">{t("st.pub.notFoundBody")}</p>
            <Link to="/" className="mt-8 inline-flex min-h-11 items-center rounded-xl bg-yellow-300 px-5 text-sm font-bold text-black">
              {t("st.pub.cta")}
            </Link>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="pub-col-hero">
              <p className="text-[10px] font-bold uppercase tracking-widest text-yellow-300">{t("st.pub.kicker")}</p>
              <h1 className="mt-3 font-serif text-4xl tracking-tight text-[#fdfbf7] sm:text-5xl">{query.data.collection.name}</h1>
              {query.data.collection.description && <p className="mt-4 max-w-3xl text-sm leading-relaxed text-white/60">{query.data.collection.description}</p>}
              <p className="mt-3 text-[11px] text-white/60">
                {t("st.pub.updated", { date: formatDate(query.data.collection.updatedAt, lang) })}
              </p>
            </div>
            <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
              <div className="space-y-2">
                {query.data.items.length === 0 ? (
                  <EmptyNote>{t("st.pub.empty")}</EmptyNote>
                ) : (
                  query.data.items.map((item) => (
                    <Link key={item.slug} to={`/compare/${item.slug}`} className={cn(studioPanel, "pub-col-item group flex items-center gap-3 p-4 transition-colors hover:border-yellow-300/30")}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white group-hover:text-yellow-200">{item.entityA && item.entityB ? `${item.entityA} vs ${item.entityB}` : item.query}</p>
                        {item.bestOverall && <p className="truncate text-[11px] text-white/60">{t("st.col.pick", { name: item.bestOverall })}</p>}
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-white/60 group-hover:text-yellow-200" />
                    </Link>
                  ))
                )}
              </div>
              <Leaderboard rows={query.data.leaderboard} />
            </div>
            <p className="text-[11px] leading-5 text-white/60">{t("st.pub.disclaimer")}</p>
          </div>
        )}
      </main>
    </div>
  );
}
