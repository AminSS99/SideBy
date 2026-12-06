import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ChevronLeft, ChevronRight, Search, Star } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatDate, useI18n, type MessageKey } from "@/i18n";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { usePageTitle } from "@/hooks/usePageTitle";
import { COMPARISON_CATEGORIES, type ComparisonCategory } from "@/lib/comparisonTaxonomy";
import { apiJson, studioKeys, type CollectionSummary, type LibraryPage as LibraryPageData } from "@/lib/studioApi";
import { StudioPageHeader } from "@/components/Studio/PageHeader";
import { EmptyNote, ghostButton, inputClass, studioPanel } from "@/components/Studio/primitives";

const FILTER_KEYS = ["q", "status", "category", "visibility", "favorite", "collection", "from", "to", "sort", "page"] as const;
const LEGACY_CATEGORIES = new Set(["consumer_electronics", "automotive", "places"]);

/** Full-history search with server-side filters, facets and paging. Filters live in the URL so views are shareable/bookmarkable. */
export default function LibraryPage() {
  const { t, lang } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  usePageTitle(t("st.lib.pageTitle"));
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get("q") ?? "");
  const queryString = useMemo(() => {
    const out = new URLSearchParams();
    for (const key of FILTER_KEYS) {
      const value = params.get(key);
      if (value) out.set(key, value);
    }
    out.set("pageSize", "20");
    return out.toString();
  }, [params]);

  // Debounce the free-text box into the URL.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      if ((params.get("q") ?? "") === text.trim()) return;
      setFilter("q", text.trim());
    }, 300);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const library = useQuery({
    queryKey: ["studio", "library", queryString],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => apiJson<LibraryPageData>(`/api/library?${queryString}`, { signal }),
  });
  const collections = useQuery({
    queryKey: studioKeys.collections(),
    staleTime: 60_000,
    queryFn: ({ signal }) => apiJson<{ collections: CollectionSummary[] }>("/api/collections", { signal }).then((data) => data.collections),
  });

  function setFilter(key: (typeof FILTER_KEYS)[number], value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== "page") next.delete("page");
        return next;
      },
      { replace: true },
    );
  }

  const categoryLabel = (key: string) => {
    if (key in COMPARISON_CATEGORIES) return t(`validation.category.${key}` as MessageKey);
    if (LEGACY_CATEGORIES.has(key)) return t(`st.cat.${key}` as MessageKey);
    return humanizeKey(key);
  };
  const statusLabel = (key: string) => ({ completed: t("st.lib.status.completed"), running: t("st.lib.status.running"), failed: t("st.lib.status.failed") })[key] ?? key;
  const data = library.data;
  const page = data?.page ?? 1;
  const activeFilters = FILTER_KEYS.filter((key) => key !== "page" && key !== "sort" && params.get(key)).length;

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      return runGsapMotion(() => {
        gsap.from(".lib-header", { y: -12, duration: DURATION.short, ease: EASE.out, clearProps: "transform" });
        gsap.from(".lib-controls", { y: 12, duration: DURATION.medium, ease: EASE.settle, clearProps: "transform" });
      });
    },
    { scope: rootRef },
  );

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || !data?.items.length) return;
      return runGsapMotion(() => {
        const rows = gsap.utils.toArray<HTMLElement>(".lib-row", root);
        if (rows.length) {
          gsap.from(rows, { y: 10, duration: DURATION.short, stagger: 0.03, ease: EASE.out, clearProps: "transform" });
        }
      });
    },
    { scope: rootRef, dependencies: [data?.items] },
  );

  return (
    <div ref={rootRef} className="space-y-6">
      <div className="lib-header">
        <StudioPageHeader kicker={t("st.nav.library")} title={t("st.lib.pageTitle")} subtitle={t("st.lib.pageSubtitle")} />
      </div>

      <div className={cn(studioPanel, "lib-controls space-y-3 p-4")}>
        <label className="relative block">
          <span className="sr-only">{t("st.lib.search")}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/60" />
          <input value={text} maxLength={120} onChange={(event) => setText(event.target.value)} placeholder={t("st.lib.search")} className={cn(inputClass, "pl-10")} type="search" />
        </label>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
          <Select label={t("st.lib.category")} value={params.get("category") ?? ""} onChange={(value) => setFilter("category", value)}>
            <option value="">{t("st.all")}</option>
            {(data?.facets.categories ?? []).map((facet) => (
              <option key={facet.key} value={facet.key}>
                {categoryLabel(facet.key)} ({facet.count})
              </option>
            ))}
          </Select>
          <Select label={t("st.lib.status")} value={params.get("status") ?? ""} onChange={(value) => setFilter("status", value)}>
            <option value="">{t("st.all")}</option>
            {(["completed", "running", "failed"] as const).map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </Select>
          <Select label={t("st.lib.visibility")} value={params.get("visibility") ?? ""} onChange={(value) => setFilter("visibility", value)}>
            <option value="">{t("st.all")}</option>
            <option value="private">{t("st.lib.vis.private")}</option>
            <option value="team">{t("st.lib.vis.team")}</option>
            <option value="public">{t("st.lib.vis.public")}</option>
          </Select>
          <Select label={t("st.lib.collection")} value={params.get("collection") ?? ""} onChange={(value) => setFilter("collection", value)}>
            <option value="">{t("st.all")}</option>
            {(collections.data ?? []).map((collection) => (
              <option key={collection.id} value={collection.id}>
                {collection.name}
              </option>
            ))}
          </Select>
          <label className="text-[10px] uppercase tracking-wider text-white/60">
            {t("st.lib.from")}
            <input type="date" value={params.get("from") ?? ""} onChange={(event) => setFilter("from", event.target.value)} className={cn(inputClass, "mt-1 text-xs normal-case tracking-normal")} />
          </label>
          <label className="text-[10px] uppercase tracking-wider text-white/60">
            {t("st.lib.to")}
            <input type="date" value={params.get("to") ?? ""} onChange={(event) => setFilter("to", event.target.value)} className={cn(inputClass, "mt-1 text-xs normal-case tracking-normal")} />
          </label>
          <Select label={t("st.lib.sort")} value={params.get("sort") ?? "recent"} onChange={(value) => setFilter("sort", value === "recent" ? "" : value)}>
            <option value="recent">{t("st.lib.sort.recent")}</option>
            <option value="oldest">{t("st.lib.sort.oldest")}</option>
            <option value="sources">{t("st.lib.sort.sources")}</option>
            <option value="confidence">{t("st.lib.sort.confidence")}</option>
            <option value="cost">{t("st.lib.sort.cost")}</option>
          </Select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            aria-pressed={params.get("favorite") === "1"}
            onClick={() => setFilter("favorite", params.get("favorite") === "1" ? "" : "1")}
            className={cn(ghostButton, params.get("favorite") === "1" && "border-yellow-300/50 text-yellow-200")}
          >
            <Star className="h-4 w-4" />
            {t("st.lib.favorites")}
          </button>
          {activeFilters > 0 && (
            <button
              type="button"
              className={ghostButton}
              onClick={() => {
                setText("");
                setParams(new URLSearchParams(), { replace: true });
              }}
            >
              {t("st.lib.clear", { count: activeFilters })}
            </button>
          )}
        </div>
      </div>

      <div aria-live="polite" aria-busy={library.isFetching}>
        {library.isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="h-20 animate-pulse rounded-2xl bg-white/[0.04]" />
            ))}
          </div>
        ) : library.isError ? (
          <EmptyNote>{t("st.loadError")}</EmptyNote>
        ) : !data || data.items.length === 0 ? (
          <EmptyNote>{t("st.lib.empty")}</EmptyNote>
        ) : (
          <>
            <p className="mb-2 text-[11px] text-white/60">{t("st.lib.results", { count: data.total })}</p>
            <ul className={cn("space-y-2 transition-opacity", library.isFetching && "opacity-60")}>
              {data.items.map((item) => (
                <li key={item.id} className="lib-row">
                  <Link to={`/app/comparisons/${item.id}`} className={cn(studioPanel, "group block p-4 transition-colors hover:border-yellow-300/30")}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white group-hover:text-yellow-200">
                          {item.entityA && item.entityB ? `${item.entityA} vs ${item.entityB}` : item.query}
                        </p>
                        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/60">
                          <span>{categoryLabel(item.category)}</span>
                          <span>{statusLabel(item.status)}</span>
                          <span>{t("st.lib.sources", { count: item.sourceCount })}</span>
                          {item.confidence !== null && <span>{t("st.lib.confidence", { pct: Math.round(item.confidence <= 1 ? item.confidence * 100 : item.confidence) })}</span>}
                          <span>{formatDate(item.createdAt, lang)}</span>
                        </p>
                      </div>
                      {item.isFavorited && <Star className="h-4 w-4 shrink-0 text-yellow-300" aria-label={t("st.lib.favorite")} />}
                    </div>
                    {item.bestOverall && <p className="mt-2 truncate text-xs text-white/65">{t("st.col.pick", { name: item.bestOverall })}</p>}
                  </Link>
                </li>
              ))}
            </ul>
            {data.pages > 1 && (
              <nav className="mt-4 flex items-center justify-center gap-2" aria-label={t("st.lib.pagination")}>
                <button type="button" className={ghostButton} disabled={page <= 1} onClick={() => setFilter("page", String(page - 1))} aria-label={t("st.lib.prev")}>
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-xs tabular-nums text-white/60">{t("st.lib.page", { page, pages: data.pages })}</span>
                <button type="button" className={ghostButton} disabled={page >= data.pages} onClick={() => setFilter("page", String(page + 1))} aria-label={t("st.lib.next")}>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }) {
  return (
    <label className="text-[10px] uppercase tracking-wider text-white/60">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className={cn(inputClass, "mt-1 text-xs normal-case tracking-normal")}>
        {children}
      </select>
    </label>
  );
}

const humanizeKey = (key: string) => key.replace(/_/g, " ").replace(/^\w/, (char) => char.toUpperCase());
