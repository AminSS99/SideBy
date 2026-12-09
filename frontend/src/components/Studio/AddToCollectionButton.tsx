import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Popover from "@radix-ui/react-popover";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Check, FolderOpen, Plus } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";
import { apiJson, studioKeys, type CollectionSummary } from "@/lib/studioApi";
import { ghostButton, inputClass } from "./primitives";

/** Header action: toggle this comparison in any of the user's collections, or create one inline. */
export function AddToCollectionButton({ comparisonId, className }: { comparisonId: string; className?: string }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const key = studioKeys.collections(comparisonId);
  const list = useQuery({
    queryKey: key,
    enabled: open,
    staleTime: 30_000,
    queryFn: ({ signal }) => apiJson<{ collections: CollectionSummary[] }>(`/api/collections?comparisonId=${comparisonId}`, { signal }).then((data) => data.collections),
  });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: key });
    void queryClient.invalidateQueries({ queryKey: studioKeys.collections() });
  };
  const onError = (error: unknown) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error"));
  const toggle = useMutation({
    mutationFn: (collection: CollectionSummary) =>
      collection.containsComparison
        ? apiJson(`/api/collections/${collection.id}/items?comparisonId=${comparisonId}`, { method: "DELETE" })
        : apiJson(`/api/collections/${collection.id}/items`, { method: "POST", body: { comparisonId } }),
    onSuccess: (_data, collection) => {
      toast.success(collection.containsComparison ? t("st.col.removed", { name: collection.name }) : t("st.col.added", { name: collection.name }));
      invalidate();
    },
    onError,
  });
  const create = useMutation({
    mutationFn: async () => {
      const { collection } = await apiJson<{ collection: CollectionSummary }>("/api/collections", { method: "POST", body: { name: name.trim() } });
      await apiJson(`/api/collections/${collection.id}/items`, { method: "POST", body: { comparisonId } });
      return collection;
    },
    onSuccess: (collection) => {
      toast.success(t("st.col.added", { name: collection.name }));
      setName("");
      invalidate();
    },
    onError,
  });

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" className={cn(ghostButton, className)}>
          <FolderOpen className="h-4 w-4" />
          <span>{t("st.col.save")}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} className="z-[70] w-[min(20rem,calc(100vw-24px))] rounded-2xl border border-white/10 bg-[#0d0b0a] p-3 shadow-2xl">
          <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-widest text-white/60">{t("st.col.title")}</p>
          {list.isLoading ? (
            <div className="h-16 animate-pulse rounded-xl bg-white/[0.04]" />
          ) : (list.data ?? []).length === 0 ? (
            <p className="px-1 pb-2 text-xs text-white/55">{t("st.col.none")}</p>
          ) : (
            <ul className="max-h-56 space-y-0.5 overflow-y-auto">
              {(list.data ?? []).map((collection) => (
                <li key={collection.id}>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={Boolean(collection.containsComparison)}
                    disabled={toggle.isPending}
                    onClick={() => toggle.mutate(collection)}
                    className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-xs text-white/80 hover:bg-white/[0.05]"
                  >
                    <span className="truncate">{collection.name}</span>
                    <span className="flex items-center gap-2 text-[10px] text-white/60">
                      {collection.itemCount ?? 0}
                      {collection.containsComparison && <Check className="h-4 w-4 text-yellow-300" />}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="mt-2 flex gap-2 border-t border-white/[0.06] pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim()) create.mutate();
            }}
          >
            <label className="flex-1">
              <span className="sr-only">{t("st.col.newName")}</span>
              <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder={t("st.col.newName")} className={inputClass} />
            </label>
            <button type="submit" className={ghostButton} disabled={!name.trim() || create.isPending} aria-label={t("st.col.create")}>
              <Plus className="h-4 w-4" />
            </button>
          </form>
          <Link to="/app/collections" className="mt-2 block px-1 text-[11px] text-yellow-200/80 hover:text-yellow-200" onClick={() => setOpen(false)}>
            {t("st.col.manage")}
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
