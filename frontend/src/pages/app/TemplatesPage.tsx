import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { toast } from "sonner";
import { ArrowRight, Layers, Plus, Trash2, Users } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useT, type MessageKey } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { BUILT_IN_TEMPLATES, isValidTemplatePattern, renderTemplateQuery } from "@/lib/comparisonTemplates";
import { apiJson, studioKeys, type UserTemplate } from "@/lib/studioApi";
import { StudioPageHeader } from "@/components/Studio/PageHeader";
import { EmptyNote, inputClass, primaryButton, studioPanel } from "@/components/Studio/primitives";

type AnyTemplate = { id: string; name: string; description: string | null; queryPattern: string; criteria: string[]; example?: { a: string; b: string }; user?: UserTemplate };

export default function TemplatesPage() {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  usePageTitle(t("st.tpl.pageTitle"));
  const list = useQuery({
    queryKey: studioKeys.templates,
    queryFn: ({ signal }) => apiJson<{ mine: UserTemplate[]; shared: UserTemplate[] }>("/api/comparison-templates", { signal }),
  });
  const toAny = (template: UserTemplate): AnyTemplate => ({ ...template, user: template });

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      return runGsapMotion(() => {
        gsap.from(".tpl-header", { y: -12, duration: DURATION.short, ease: EASE.out, clearProps: "transform" });
        const cards = gsap.utils.toArray<HTMLElement>(".tpl-card", root);
        if (cards.length) {
          gsap.from(cards, { y: 12, duration: DURATION.medium, stagger: 0.04, ease: EASE.settle, clearProps: "transform" });
        }
      });
    },
    { scope: rootRef },
  );

  return (
    <div ref={rootRef} className="space-y-8">
      <div className="tpl-header">
        <StudioPageHeader kicker={t("st.nav.templates")} title={t("st.tpl.pageTitle")} subtitle={t("st.tpl.pageSubtitle")} />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-8">
          <TemplateSection title={t("st.tpl.builtIn")} templates={BUILT_IN_TEMPLATES} />
          {list.isError ? (
            <EmptyNote>{t("st.loadError")}</EmptyNote>
          ) : (
            <>
              <TemplateSection title={t("st.tpl.mine")} templates={(list.data?.mine ?? []).map(toAny)} empty={list.isLoading ? undefined : t("st.tpl.noneMine")} />
              {(list.data?.shared ?? []).length > 0 && <TemplateSection title={t("st.tpl.shared")} templates={(list.data?.shared ?? []).map(toAny)} />}
            </>
          )}
        </div>
        <CreateTemplateForm />
      </div>
    </div>
  );
}

function TemplateSection({ title, templates, empty }: { title: string; templates: AnyTemplate[]; empty?: string }) {
  return (
    <section>
      <h2 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-white/60">{title}</h2>
      {templates.length === 0 ? empty ? <EmptyNote>{empty}</EmptyNote> : null : (
        <ul className="grid gap-3 md:grid-cols-2">
          {templates.map((template) => (
            <TemplateCard key={template.id} template={template} />
          ))}
        </ul>
      )}
    </section>
  );
}

function TemplateCard({ template }: { template: AnyTemplate }) {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const query = renderTemplateQuery(template.queryPattern, { a, b });
  const remove = useMutation({
    mutationFn: () => apiJson(`/api/comparison-templates/${template.id}`, { method: "DELETE" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: studioKeys.templates }),
    onError: (error) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error")),
  });
  const start = () => {
    if (!query) return;
    if (template.user) void apiJson(`/api/comparison-templates/${template.id}/use`, { method: "POST" }).catch(() => undefined);
    navigate(`/app/comparisons?q=${encodeURIComponent(query)}`);
  };
  const isBuiltIn = !template.user && template.id.startsWith("builtin-");
  const displayName = isBuiltIn ? t(`st.tpl.builtin.${template.id}.name` as MessageKey) : template.name;
  const displayDesc = isBuiltIn ? t(`st.tpl.builtin.${template.id}.desc` as MessageKey) : template.description;
  const displayCriteria = isBuiltIn
    ? t(`st.tpl.builtin.${template.id}.criteria` as MessageKey).split(",").map((item) => item.trim()).filter(Boolean)
    : template.criteria;
  return (
    <li className={cn(studioPanel, "tpl-card flex flex-col p-4")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-white">{displayName}</p>
          {displayDesc && <p className="mt-1 text-xs leading-5 text-white/55">{displayDesc}</p>}
        </div>
        {template.user?.isOwner && (
          <button type="button" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/[0.06] hover:text-red-300" aria-label={t("st.delete")} onClick={() => remove.mutate()}>
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
      {displayCriteria.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1">
          {displayCriteria.map((criterion) => (
            <li key={criterion} className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-white/60">
              {criterion}
            </li>
          ))}
        </ul>
      )}
      {template.user?.sharedWithWorkspace && (
        <p className="mt-2 inline-flex items-center gap-1 text-[10px] text-white/60">
          <Users className="h-3 w-3" />
          {t("st.tpl.sharedBadge", { count: template.user.usageCount })}
        </p>
      )}
      <form
        className="mt-auto grid grid-cols-[1fr_1fr_auto] gap-2 pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          start();
        }}
      >
        <label>
          <span className="sr-only">{t("st.tpl.optionA")}</span>
          <input value={a} maxLength={80} onChange={(event) => setA(event.target.value)} placeholder={template.example?.a ?? t("st.tpl.optionA")} className={inputClass} />
        </label>
        <label>
          <span className="sr-only">{t("st.tpl.optionB")}</span>
          <input value={b} maxLength={80} onChange={(event) => setB(event.target.value)} placeholder={template.example?.b ?? t("st.tpl.optionB")} className={inputClass} />
        </label>
        <button type="submit" className={primaryButton} disabled={!query} aria-label={t("st.tpl.use")}>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    </li>
  );
}

function CreateTemplateForm() {
  const t = useT();
  const queryClient = useQueryClient();
  const { workspaces, activeWorkspace } = useWorkspace();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [pattern, setPattern] = useState("{a} vs {b}: ");
  const [criteria, setCriteria] = useState("");
  const [share, setShare] = useState(false);
  const workspaceId = activeWorkspace?.id ?? workspaces?.[0]?.id ?? null;
  const create = useMutation({
    mutationFn: () =>
      apiJson("/api/comparison-templates", {
        method: "POST",
        body: {
          name: name.trim(),
          description: description.trim() || null,
          queryPattern: pattern.trim(),
          criteria: criteria
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
            .slice(0, 12),
          workspaceId: share ? workspaceId : null,
          sharedWithWorkspace: share && Boolean(workspaceId),
        },
      }),
    onSuccess: () => {
      toast.success(t("st.tpl.created"));
      setName("");
      setDescription("");
      setPattern("{a} vs {b}: ");
      setCriteria("");
      void queryClient.invalidateQueries({ queryKey: studioKeys.templates });
    },
    onError: (error) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error")),
  });
  const valid = name.trim().length > 0 && isValidTemplatePattern(pattern);
  return (
    <form
      className={cn(studioPanel, "space-y-3 p-5 xl:sticky xl:top-24")}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) create.mutate();
      }}
    >
      <h2 className="inline-flex items-center gap-2 font-serif text-xl text-[#fffaf1]">
        <Layers className="h-5 w-5 text-yellow-300" />
        {t("st.tpl.new")}
      </h2>
      <label className="block text-[11px] text-white/60">
        {t("st.tpl.name")}
        <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} className={cn(inputClass, "mt-1")} required />
      </label>
      <label className="block text-[11px] text-white/60">
        {t("st.tpl.pattern")}
        <input value={pattern} maxLength={300} onChange={(event) => setPattern(event.target.value)} className={cn(inputClass, "mt-1 font-mono text-xs")} aria-describedby="tpl-pattern-help" />
        <span id="tpl-pattern-help" className={cn("mt-1 block text-[10px]", isValidTemplatePattern(pattern) ? "text-white/60" : "text-yellow-300")}>
          {t("st.tpl.patternHelp")}
        </span>
      </label>
      <label className="block text-[11px] text-white/60">
        {t("st.tpl.criteria")}
        <input value={criteria} maxLength={400} onChange={(event) => setCriteria(event.target.value)} className={cn(inputClass, "mt-1")} placeholder={t("st.tpl.criteriaPlaceholder")} />
      </label>
      <label className="block text-[11px] text-white/60">
        {t("st.col.descriptionLabel")}
        <textarea value={description} maxLength={300} rows={2} onChange={(event) => setDescription(event.target.value)} className={cn(inputClass, "mt-1 py-2")} />
      </label>
      {workspaceId && (
        <label className="flex min-h-10 items-center gap-2 text-xs text-white/70">
          <input type="checkbox" checked={share} onChange={(event) => setShare(event.target.checked)} className="h-4 w-4 accent-yellow-300" />
          {t("st.tpl.share")}
        </label>
      )}
      <button type="submit" className={cn(primaryButton, "w-full")} disabled={!valid || create.isPending}>
        <Plus className="h-4 w-4" />
        {t("st.tpl.create")}
      </button>
    </form>
  );
}
