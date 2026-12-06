import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { CircleDollarSign, Microscope, Radar as Target, Scale, ShieldCheck, Table2 } from "@/components/icons";
import { useT } from "@/i18n";
import { useAuth } from "@/contexts/AuthContext";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import type { InsightResult } from "@/lib/insights";
import { useComparisonInsights, usePriorityProfiles, useResearchPreferences } from "@/hooks/useStudio";
import { PersonalFit, type FitDraft } from "./PersonalFit";
import { ProsConsView } from "./ProsConsView";
import { SpecSheet } from "./SpecSheet";
import { TrustView } from "./TrustView";
import { ValueAnalysis } from "./ValueAnalysis";
import { StudioPanel, StudioTabs, type StudioTab } from "./primitives";

type TabId = "fit" | "specs" | "value" | "proscons" | "trust";

const EMPTY_DRAFT: FitDraft = { weights: {}, mustHaves: [], budget: null };

/**
 * Research Studio — the deterministic analysis layer over a finished
 * comparison: spec sheet, price/value, evidence-backed pros & cons, source
 * trust, and a personal recommendation from the viewer's own priorities.
 * Everything here is computed client-side from the stored record: no AI call.
 */
export function ResearchStudio({ comparisonId, result, canCollaborate }: { comparisonId: string; result: InsightResult; canCollaborate: boolean }) {
  const t = useT();
  const { user } = useAuth();
  const profilesQuery = usePriorityProfiles();
  const profiles = profilesQuery.data ?? [];
  const { preferences, isLoading: preferencesLoading } = useResearchPreferences();
  const [tab, setTab] = useState<TabId>("fit");
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FitDraft>(EMPTY_DRAFT);
  const appliedDefault = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const panel = panelRef.current;
      if (!panel) return;
      return runGsapMotion(() => {
        gsap.from(panel, {
          y: 8,
          duration: DURATION.short,
          ease: EASE.out,
          clearProps: "transform",
        });
      });
    },
    { scope: panelRef, dependencies: [tab] },
  );

  // Apply the user's default profile once, when profiles first load.
  useEffect(() => {
    if (appliedDefault.current || !profilesQuery.data) return;
    appliedDefault.current = true;
    const preferred = profilesQuery.data.find((profile) => profile.isDefault);
    if (preferred) {
      setSelectedProfileId(preferred.id);
      setDraft({ weights: preferred.weights, mustHaves: preferred.mustHaves, budget: preferred.budget });
    }
  }, [profilesQuery.data]);

  const selectProfile = (id: string | null) => {
    setSelectedProfileId(id);
    const profile = profiles.find((item) => item.id === id);
    setDraft(profile ? { weights: profile.weights, mustHaves: profile.mustHaves, budget: profile.budget } : EMPTY_DRAFT);
  };

  const analysis = useComparisonInsights(result, draft);
  if (!analysis) return null;
  const { insights, recommendation } = analysis;
  const names = { a: result.entities.a.name, b: result.entities.b.name };

  const tabs: StudioTab<TabId>[] = [
    { id: "fit", label: t("st.tab.fit"), icon: Target },
    { id: "specs", label: t("st.tab.specs"), icon: Table2 },
    { id: "value", label: t("st.tab.value"), icon: CircleDollarSign },
    { id: "proscons", label: t("st.tab.proscons"), icon: Scale },
    { id: "trust", label: t("st.tab.trust"), icon: ShieldCheck },
  ];

  return (
    <StudioPanel id="research-studio" kicker={t("st.kicker")} title={t("st.title")} description={t("st.description")} icon={Microscope}>
      <StudioTabs<TabId> tabs={tabs} value={tab} onChange={setTab} label={t("st.title")} idPrefix="studio" />
      <div ref={panelRef} role="tabpanel" id={`studio-panel-${tab}`} aria-labelledby={`studio-tab-${tab}`} tabIndex={0} className="focus-visible:outline-none">
        {tab === "fit" && (
          <PersonalFit
            insights={insights}
            recommendation={recommendation}
            names={names}
            draft={draft}
            onDraftChange={setDraft}
            profiles={profiles}
            selectedProfileId={selectedProfileId}
            onSelectProfile={selectProfile}
            signedIn={Boolean(user)}
            defaultCurrency={preferences.currency}
          />
        )}
        {tab === "specs" && <SpecSheet rows={insights.specs} summary={insights.specSummary} names={names} />}
        {tab === "value" && (
          <ValueAnalysis key={preferencesLoading ? "loading" : "ready"} pricing={insights.pricing} value={insights.value} names={names} preferences={preferences} />
        )}
        {tab === "proscons" && <ProsConsView prosCons={insights.prosCons} names={names} />}
        {tab === "trust" && <TrustView comparisonId={comparisonId} insights={insights} sources={result.sources ?? []} canFlag={canCollaborate} />}
      </div>
    </StudioPanel>
  );
}
