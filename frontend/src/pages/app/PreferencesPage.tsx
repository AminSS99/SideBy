import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { toast } from "sonner";
import { Plus, Save, SlidersHorizontal, Star, Trash2, User } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useT, type MessageKey } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { usePageTitle } from "@/hooks/usePageTitle";
import { usePriorityProfiles, useResearchPreferences } from "@/hooks/useStudio";
import { PRIORITY_SYNONYMS } from "@/lib/insights";
import { COMMON_CURRENCIES, PERSONAS, type ResearchPreferences } from "@/lib/researchPreferences";
import { apiJson, studioKeys, type PriorityProfile } from "@/lib/studioApi";
import { StudioPageHeader } from "@/components/Studio/PageHeader";
import { EmptyNote, StudioPanel, ghostButton, inputClass, primaryButton } from "@/components/Studio/primitives";

const PRIORITY_KEYS = Object.keys(PRIORITY_SYNONYMS);
const PRIORITY_KEY_SET = new Set(PRIORITY_KEYS);

export default function PreferencesPage() {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  usePageTitle(t("st.prefs.pageTitle"));

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      return runGsapMotion(() => {
        gsap.from(".prefs-header", { y: -12, duration: DURATION.short, ease: EASE.out, clearProps: "transform" });
      });
    },
    { scope: rootRef },
  );

  return (
    <div ref={rootRef} className="space-y-6">
      <div className="prefs-header">
        <StudioPageHeader kicker={t("st.nav.preferences")} title={t("st.prefs.pageTitle")} subtitle={t("st.prefs.pageSubtitle")} />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[400px_1fr]">
        <ResearchPreferencesForm />
        <ProfileManager />
      </div>
    </div>
  );
}

function ResearchPreferencesForm() {
  const t = useT();
  const queryClient = useQueryClient();
  const { preferences, isLoading } = useResearchPreferences();
  const [draft, setDraft] = useState<ResearchPreferences>(preferences);
  useEffect(() => setDraft(preferences), [preferences]);
  const save = useMutation({
    mutationFn: () => apiJson<{ preferences: ResearchPreferences }>("/api/preferences", { method: "PUT", body: draft }),
    onSuccess: (data) => {
      queryClient.setQueryData(studioKeys.preferences, data.preferences);
      toast.success(t("st.prefs.saved"));
    },
    onError: (error) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error")),
  });
  const set = <K extends keyof ResearchPreferences>(key: K, value: ResearchPreferences[K]) => setDraft((current) => ({ ...current, [key]: value }));

  return (
    <StudioPanel title={t("st.prefs.research")} icon={User}>
      <form
        className="space-y-4"
        aria-busy={isLoading}
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[11px] text-white/60">
            {t("st.prefs.currency")}
            <select value={draft.currency} onChange={(event) => set("currency", event.target.value)} className={cn(inputClass, "mt-1")}>
              {COMMON_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] text-white/60">
            {t("st.prefs.units")}
            <select value={draft.units} onChange={(event) => set("units", event.target.value as ResearchPreferences["units"])} className={cn(inputClass, "mt-1")}>
              <option value="metric">{t("st.prefs.metric")}</option>
              <option value="imperial">{t("st.prefs.imperial")}</option>
            </select>
          </label>
        </div>
        <label className="block text-[11px] text-white/60">
          {t("st.prefs.persona")}
          <select value={draft.persona} onChange={(event) => set("persona", event.target.value as ResearchPreferences["persona"])} className={cn(inputClass, "mt-1")}>
            {PERSONAS.map((persona) => (
              <option key={persona} value={persona}>
                {t(`st.persona.${persona}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[11px] text-white/60">
            {t("st.prefs.tcoYears")}
            <input type="number" min={1} max={10} value={draft.tcoYears} onChange={(event) => set("tcoYears", Math.min(10, Math.max(1, Number(event.target.value) || 1)))} className={cn(inputClass, "mt-1")} />
          </label>
          <label className="text-[11px] text-white/60">
            {t("st.prefs.seats")}
            <input type="number" min={1} max={10000} value={draft.seats} onChange={(event) => set("seats", Math.min(10000, Math.max(1, Number(event.target.value) || 1)))} className={cn(inputClass, "mt-1")} />
          </label>
        </div>
        <label className="flex min-h-10 items-center gap-3 text-xs text-white/75">
          <input type="checkbox" checked={draft.autoCheckPriceAlerts} onChange={(event) => set("autoCheckPriceAlerts", event.target.checked)} className="h-4 w-4 accent-yellow-300" />
          {t("st.prefs.autoCheck")}
        </label>
        <p className="text-[10px] leading-4 text-white/60">{t("st.prefs.currencyNote")}</p>
        <button type="submit" className={cn(primaryButton, "w-full")} disabled={save.isPending || isLoading}>
          <Save className="h-4 w-4" />
          {t("st.prefs.save")}
        </button>
      </form>
    </StudioPanel>
  );
}

function ProfileManager() {
  const t = useT();
  const queryClient = useQueryClient();
  const profiles = usePriorityProfiles();
  const [editing, setEditing] = useState<PriorityProfile | "new" | null>(null);
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: studioKeys.profiles });
  const onError = (error: unknown) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error"));
  const makeDefault = useMutation({ mutationFn: (id: string) => apiJson(`/api/priority-profiles/${id}`, { method: "PATCH", body: { isDefault: true } }), onSuccess: invalidate, onError });
  const remove = useMutation({ mutationFn: (id: string) => apiJson(`/api/priority-profiles/${id}`, { method: "DELETE" }), onSuccess: invalidate, onError });

  return (
    <StudioPanel
      title={t("st.prefs.profiles")}
      description={t("st.prefs.profilesDescription")}
      icon={SlidersHorizontal}
      actions={
        <button type="button" className={ghostButton} onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" />
          {t("st.prefs.newProfile")}
        </button>
      }
    >
      {editing && <ProfileEditor key={editing === "new" ? "new" : editing.id} profile={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      {profiles.isLoading ? (
        <div className="h-24 animate-pulse rounded-xl bg-white/[0.04]" />
      ) : profiles.isError ? (
        <EmptyNote>{t("st.loadError")}</EmptyNote>
      ) : (profiles.data ?? []).length === 0 ? (
        !editing && <EmptyNote>{t("st.prefs.noProfiles")}</EmptyNote>
      ) : (
        <ul className="mt-4 space-y-2">
          {(profiles.data ?? []).map((profile) => {
            const top = Object.entries(profile.weights)
              .sort((x, y) => y[1] - x[1])
              .slice(0, 4);
            return (
              <li key={profile.id} className="flex flex-col gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-semibold text-white">
                    <span className="truncate">{profile.name}</span>
                    {profile.isDefault && <span className="rounded-full bg-yellow-300 px-2 py-0.5 text-[9px] font-bold uppercase text-black">{t("st.fit.default")}</span>}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-white/60">
                    {top.length ? top.map(([key, weight]) => `${PRIORITY_KEY_SET.has(key) ? t(`st.pri.${key}` as MessageKey) : key} ${weight}`).join(" · ") : t("st.fit.balanced")}
                    {profile.mustHaves.length > 0 && ` · ${t("st.prefs.mustCount", { count: profile.mustHaves.length })}`}
                  </p>
                </div>
                <div className="flex gap-1 self-end sm:self-auto">
                  {!profile.isDefault && (
                    <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white/60 hover:bg-white/[0.06] hover:text-yellow-200" aria-label={t("st.prefs.makeDefault", { name: profile.name })} onClick={() => makeDefault.mutate(profile.id)}>
                      <Star className="h-4 w-4" />
                    </button>
                  )}
                  <button type="button" className={ghostButton} onClick={() => setEditing(profile)}>
                    {t("st.edit")}
                  </button>
                  <button
                    type="button"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white/60 hover:bg-red-500/10 hover:text-red-300"
                    aria-label={t("st.remove", { name: profile.name })}
                    onClick={() => {
                      if (window.confirm(t("st.prefs.confirmDelete", { name: profile.name }))) remove.mutate(profile.id);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </StudioPanel>
  );
}

function ProfileEditor({ profile, onDone }: { profile: PriorityProfile | null; onDone: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [name, setName] = useState(profile?.name ?? "");
  const [weights, setWeights] = useState<Record<string, number>>(profile?.weights ?? {});
  const [mustHaves, setMustHaves] = useState((profile?.mustHaves ?? []).join(", "));
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        weights,
        mustHaves: mustHaves
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 12),
      };
      return profile ? apiJson(`/api/priority-profiles/${profile.id}`, { method: "PATCH", body }) : apiJson("/api/priority-profiles", { method: "POST", body });
    },
    onSuccess: () => {
      toast.success(t("st.fit.saved"));
      void queryClient.invalidateQueries({ queryKey: studioKeys.profiles });
      onDone();
    },
    onError: (error) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error")),
  });
  return (
    <form
      className="space-y-4 rounded-xl border border-yellow-300/20 bg-yellow-300/[0.03] p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) save.mutate();
      }}
    >
      <label className="block text-[11px] text-white/60">
        {t("st.fit.profileName")}
        <input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} className={cn(inputClass, "mt-1")} required autoFocus />
      </label>
      <fieldset>
        <legend className="mb-2 text-[11px] text-white/60">{t("st.prefs.priorities")}</legend>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {PRIORITY_KEYS.map((key) => {
            const value = weights[key] ?? 0;
            return (
              <label key={key} className="block text-[11px] text-white/65">
                <span className="flex justify-between">
                  <span>{t(`st.pri.${key}` as MessageKey)}</span>
                  <span className={cn("tabular-nums", value > 0 ? "text-yellow-200" : "text-white/60")}>{value || "—"}</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={value}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setWeights((current) => {
                      const copy = { ...current };
                      if (next === 0) delete copy[key];
                      else copy[key] = next;
                      return copy;
                    });
                  }}
                  className="mt-1 h-6 w-full accent-yellow-300"
                />
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-[10px] text-white/60">{t("st.prefs.prioritiesNote")}</p>
      </fieldset>
      <label className="block text-[11px] text-white/60">
        {t("st.fit.mustHaves")}
        <input value={mustHaves} maxLength={500} onChange={(event) => setMustHaves(event.target.value)} className={cn(inputClass, "mt-1")} placeholder={t("st.prefs.mustPlaceholder")} />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" className={ghostButton} onClick={onDone}>
          {t("st.cancel")}
        </button>
        <button type="submit" className={primaryButton} disabled={!name.trim() || save.isPending}>
          <Save className="h-4 w-4" />
          {t("st.prefs.saveProfile")}
        </button>
      </div>
    </form>
  );
}
