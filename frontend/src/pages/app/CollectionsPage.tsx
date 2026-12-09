import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { toast } from "sonner";
import { ArrowLeft, Copy, FolderOpen, Globe2, LockKeyhole, Plus, Trash2, Trophy } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatDate, useI18n } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { usePageTitle } from "@/hooks/usePageTitle";
import { apiJson, studioKeys, type CollectionDetail, type CollectionSummary } from "@/lib/studioApi";
import type { LeaderboardRow } from "@/lib/insights";
import { StudioPageHeader } from "@/components/Studio/PageHeader";
import { AnimatedBar, EmptyNote, StudioPanel, ghostButton, inputClass, primaryButton, studioPanel } from "@/components/Studio/primitives";

const DOT: Record<string, string> = {
  amber: "bg-yellow-300",
  stone: "bg-stone-400",
  emerald: "bg-emerald-400",
  sky: "bg-sky-400",
  violet: "bg-violet-400",
  rose: "bg-rose-400",
};

export default function CollectionsPage() {
  const { id } = useParams<{ id?: string }>();
  return id ? <CollectionDetailView id={id} /> : <CollectionList />;
}

function CollectionList() {
  const { t } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  usePageTitle(t("st.col.pageTitle"));
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const list = useQuery({
    queryKey: studioKeys.collections(),
    queryFn: ({ signal }) => apiJson<{ collections: CollectionSummary[] }>("/api/collections", { signal }).then((data) => data.collections),
  });
  const create = useMutation({
    mutationFn: () => apiJson("/api/collections", { method: "POST", body: { name: name.trim(), description: description.trim() || null } }),
    onSuccess: () => {
      toast.success(t("st.col.created"));
      setName("");
      setDescription("");
      void queryClient.invalidateQueries({ queryKey: studioKeys.collections() });
    },
    onError: (error) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error")),
  });

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      return runGsapMotion(() => {
        gsap.from(".col-header", { y: -12, duration: DURATION.short, ease: EASE.out, clearProps: "transform" });
        gsap.from(".col-form", { y: 12, duration: DURATION.medium, ease: EASE.settle, clearProps: "transform" });
      });
    },
    { scope: rootRef },
  );

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || !(list.data ?? []).length) return;
      return runGsapMotion(() => {
        const cards = gsap.utils.toArray<HTMLElement>(".col-card", root);
        if (cards.length) {
          gsap.from(cards, { y: 12, duration: DURATION.medium, stagger: 0.05, ease: EASE.settle, clearProps: "transform" });
        }
      });
    },
    { scope: rootRef, dependencies: [list.data] },
  );

  return (
    <div ref={rootRef} className="space-y-8">
      <div className="col-header">
        <StudioPageHeader kicker={t("st.nav.collections")} title={t("st.col.pageTitle")} subtitle={t("st.col.pageSubtitle")} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[340px_1fr]">
        <form
          className={cn(studioPanel, "col-form space-y-3 p-5")}
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) create.mutate();
          }}
        >
          <h2 className="font-serif text-xl text-[#fffaf1]">{t("st.col.new")}</h2>
          <label className="block text-[11px] text-white/60">
            {t("st.col.name")}
            <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} className={cn(inputClass, "mt-1")} required />
          </label>
          <label className="block text-[11px] text-white/60">
            {t("st.col.descriptionLabel")}
            <textarea value={description} maxLength={500} rows={3} onChange={(event) => setDescription(event.target.value)} className={cn(inputClass, "mt-1 py-2")} />
          </label>
          <button type="submit" className={cn(primaryButton, "w-full")} disabled={!name.trim() || create.isPending}>
            <Plus className="h-4 w-4" />
            {t("st.col.create")}
          </button>
        </form>
        <div>
          {list.isLoading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="h-28 animate-pulse rounded-2xl bg-white/[0.04]" />
              ))}
            </div>
          ) : list.isError ? (
            <EmptyNote>{t("st.loadError")}</EmptyNote>
          ) : (list.data ?? []).length === 0 ? (
            <EmptyNote>{t("st.col.emptyList")}</EmptyNote>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {(list.data ?? []).map((collection) => (
                <li key={collection.id} className="col-card">
                  <Link to={`/app/collections/${collection.id}`} className={cn(studioPanel, "block p-4 transition-colors hover:border-yellow-300/30")}>
                    <div className="flex items-center gap-2">
                      <span className={cn("h-2.5 w-2.5 rounded-full", DOT[collection.color] ?? DOT.amber)} aria-hidden />
                      <p className="truncate font-semibold text-white">{collection.name}</p>
                      {collection.isPublic && <Globe2 className="h-3.5 w-3.5 shrink-0 text-yellow-300" aria-label={t("st.col.public")} />}
                    </div>
                    {collection.description && <p className="mt-1 line-clamp-2 text-xs text-white/55">{collection.description}</p>}
                    <p className="mt-3 text-[11px] text-white/60">{t("st.col.count", { count: collection.itemCount ?? 0 })}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function CollectionDetailView({ id }: { id: string }) {
  const { t, lang } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const key = studioKeys.collection(id);
  const detail = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => apiJson<CollectionDetail>(`/api/collections/${id}`, { signal }),
  });
  usePageTitle(detail.data?.collection.name ?? t("st.col.pageTitle"));
  const onError = (error: unknown) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error"));
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: key });
    void queryClient.invalidateQueries({ queryKey: studioKeys.collections() });
  };
  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiJson(`/api/collections/${id}`, { method: "PATCH", body }),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: () => apiJson(`/api/collections/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: studioKeys.collections() });
      navigate("/app/collections");
    },
    onError,
  });
  const removeItem = useMutation({
    mutationFn: (comparisonId: string) => apiJson(`/api/collections/${id}/items?comparisonId=${comparisonId}`, { method: "DELETE" }),
    onSuccess: refresh,
    onError,
  });

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || !detail.data) return;
      return runGsapMotion(() => {
        const items = gsap.utils.toArray<HTMLElement>(".col-item-row", root);
        if (items.length) {
          gsap.from(items, { y: 10, duration: DURATION.short, stagger: 0.04, ease: EASE.out, clearProps: "transform" });
        }
      });
    },
    { scope: rootRef, dependencies: [detail.data?.items] },
  );

  if (detail.isLoading) return <div className="h-64 animate-pulse rounded-2xl bg-white/[0.04]" />;
  if (detail.isError || !detail.data) return <EmptyNote>{t("st.col.notFound")}</EmptyNote>;
  const { collection, items, leaderboard, hiddenCount } = detail.data;
  const shareUrl = collection.shareSlug ? `${window.location.origin}/collections/${collection.shareSlug}` : null;

  return (
    <div ref={rootRef} className="space-y-6">
      <Link to="/app/collections" className="inline-flex min-h-10 items-center gap-2 text-xs text-white/60 hover:text-white">
        <ArrowLeft className="h-4 w-4" />
        {t("st.col.back")}
      </Link>
      <StudioPageHeader
        kicker={t("st.nav.collections")}
        title={collection.name}
        subtitle={collection.description ?? undefined}
        actions={
          <>
            <button type="button" className={ghostButton} disabled={update.isPending} onClick={() => update.mutate({ isPublic: !collection.isPublic })}>
              {collection.isPublic ? <LockKeyhole className="h-4 w-4" /> : <Globe2 className="h-4 w-4" />}
              {collection.isPublic ? t("st.col.makePrivate") : t("st.col.makePublic")}
            </button>
            <button
              type="button"
              className={cn(ghostButton, "hover:border-red-400/40 hover:text-red-300")}
              onClick={() => {
                if (window.confirm(t("st.col.confirmDelete", { name: collection.name }))) remove.mutate();
              }}
            >
              <Trash2 className="h-4 w-4" />
              {t("st.delete")}
            </button>
          </>
        }
      />
      {shareUrl && (
        <div className="flex flex-col gap-2 rounded-xl border border-yellow-300/20 bg-yellow-300/[0.05] p-3 sm:flex-row sm:items-center">
          <p className="min-w-0 flex-1 truncate font-mono text-xs text-yellow-100/80">{shareUrl}</p>
          <button
            type="button"
            className={ghostButton}
            onClick={() => {
              void navigator.clipboard.writeText(shareUrl).then(() => toast.success(t("st.col.linkCopied")), () => toast.error(t("st.error")));
            }}
          >
            <Copy className="h-4 w-4" />
            {t("st.col.copyLink")}
          </button>
        </div>
      )}
      {collection.isPublic && <p className="text-[11px] text-white/60">{t("st.col.publicNote")}</p>}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-2">
          {items.length === 0 ? (
            <EmptyNote>{t("st.col.emptyItems")}</EmptyNote>
          ) : (
            items.map((item) => (
              <div key={item.comparisonId} className={cn(studioPanel, "col-item-row flex items-center gap-3 p-4")}>
                <FolderOpen className="h-4 w-4 shrink-0 text-yellow-300/70" />
                <Link to={`/app/comparisons/${item.comparisonId}`} className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white hover:text-yellow-200">{item.entityA && item.entityB ? `${item.entityA} vs ${item.entityB}` : item.query}</p>
                  <p className="truncate text-[11px] text-white/60">
                    {item.bestOverall ? t("st.col.pick", { name: item.bestOverall }) : item.status} · {formatDate(item.updatedAt, lang)}
                  </p>
                </Link>
                <button
                  type="button"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/[0.06] hover:text-white"
                  aria-label={t("st.col.removeItem")}
                  onClick={() => removeItem.mutate(item.comparisonId)}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
          {hiddenCount > 0 && <p className="text-[11px] text-white/60">{t("st.col.hidden", { count: hiddenCount })}</p>}
        </div>
        <Leaderboard rows={leaderboard} />
      </div>
    </div>
  );
}

export function Leaderboard({ rows }: { rows: LeaderboardRow[] }) {
  const { t } = useI18n();
  return (
    <StudioPanel kicker={t("st.lb.kicker")} title={t("st.lb.title")} description={t("st.lb.description")} icon={Trophy}>
      {rows.length < 2 ? (
        <EmptyNote>{t("st.lb.empty")}</EmptyNote>
      ) : (
        <ol className="space-y-3">
          {rows.map((row, index) => (
            <li key={row.key}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="min-w-0 truncate text-white/85">
                  <span className="mr-2 font-serif text-base tabular-nums text-yellow-300">{index + 1}</span>
                  {row.name}
                </span>
                <span className="shrink-0 tabular-nums text-white/70">{row.rating}</span>
              </div>
              <AnimatedBar value={row.rating - 1000} max={Math.max(1, rows[0].rating - 1000)} tone={index === 0 ? "yellow" : "stone"} delay={index * 0.05} />
              <p className="mt-0.5 text-[10px] text-white/60">{t("st.lb.record", { wins: row.wins, losses: row.losses, ties: row.ties })}</p>
            </li>
          ))}
        </ol>
      )}
    </StudioPanel>
  );
}
