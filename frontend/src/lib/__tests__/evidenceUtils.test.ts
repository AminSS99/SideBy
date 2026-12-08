import { describe, expect, it } from "vitest";
import {
  NO_CITATION_LABEL,
  extractHttpUrl,
  getCategoryEvidenceStatus,
  isMissingEvidenceStatement,
  isValidHttpUrl,
  normalizeComparisonResultData,
  resolveFactSourceAttribution,
} from "../evidenceUtils";
import { resolveRetrievedFactSource } from "../../../api/_lib/followup-engine";
import type { ComparisonData, ComparisonSource } from "@/components/Comparison/types";

const DISTINCT_SOURCES: ComparisonSource[] = [
  {
    title: "Supabase Security & RLS Guide",
    url: "https://supabase.com/docs/guides/security",
    fetchedAt: "2026-11-03T10:00:00Z",
    reliability: "Official",
  },
  {
    title: "Supabase Pricing & Plans",
    url: "https://supabase.com/pricing",
    fetchedAt: "2026-11-03T10:00:00Z",
    reliability: "Official",
  },
  {
    title: "Firebase Pricing Documentation",
    url: "https://firebase.google.com/pricing",
    fetchedAt: "2026-11-03T10:00:00Z",
    reliability: "Official",
  },
  {
    title: "Firebase Security Rules Overview",
    url: "https://firebase.google.com/docs/rules",
    fetchedAt: "2026-11-03T10:00:00Z",
    reliability: "Docs",
  },
];

describe("evidenceUtils — citation attribution & missing-evidence separation", () => {
  it("validates HTTP(S) URLs and rejects placeholder or non-HTTP links", () => {
    expect(isValidHttpUrl("https://supabase.com/pricing")).toBe(true);
    expect(isValidHttpUrl("http://example.com/docs")).toBe(true);
    expect(isValidHttpUrl("#")).toBe(false);
    expect(isValidHttpUrl("")).toBe(false);
    expect(isValidHttpUrl(null)).toBe(false);
    expect(isValidHttpUrl("javascript:alert(1)")).toBe(false);
    expect(extractHttpUrl("See https://firebase.google.com/pricing).")).toBe(
      "https://firebase.google.com/pricing",
    );
  });

  it("attributes each fact to its own distinct supporting source URL", () => {
    const supabasePricingAttr = resolveFactSourceAttribution({
      rawSourceUrl: "https://supabase.com/pricing",
      rawSourceLabel: "Supabase Pricing & Plans",
      entityName: "Supabase",
      otherEntityName: "Firebase",
      sources: DISTINCT_SOURCES,
    });
    expect(supabasePricingAttr.sourceUrl).toBe("https://supabase.com/pricing");
    expect(supabasePricingAttr.sourceLabel).toBe("Supabase Pricing & Plans");
    expect(supabasePricingAttr.hasCitation).toBe(true);

    const firebaseSecurityAttr = resolveFactSourceAttribution({
      rawCitation: "Firebase Security Rules Overview",
      entityName: "Firebase",
      otherEntityName: "Supabase",
      sources: DISTINCT_SOURCES,
    });
    expect(firebaseSecurityAttr.sourceUrl).toBe("https://firebase.google.com/docs/rules");
    expect(firebaseSecurityAttr.sourceLabel).toBe("Firebase Security Rules Overview");
    expect(firebaseSecurityAttr.hasCitation).toBe(true);
  });

  it("never falls back to sources[0] or '#' when a fact has no recorded citation", () => {
    const uncitedAttr = resolveFactSourceAttribution({
      rawCitation: "",
      rawSourceUrl: "#",
      rawSourceLabel: "Web Sources",
      entityName: "Firebase",
      otherEntityName: "Supabase",
      sources: DISTINCT_SOURCES,
    });
    expect(uncitedAttr.sourceUrl).toBe("");
    expect(uncitedAttr.sourceTitle).toBe(NO_CITATION_LABEL);
    expect(uncitedAttr.sourceLabel).toBe(NO_CITATION_LABEL);
    expect(uncitedAttr.hasCitation).toBe(false);
  });

  it("never cross-attributes an Entity B claim to an Entity A source", () => {
    const supabaseOnlySources: ComparisonSource[] = [DISTINCT_SOURCES[0], DISTINCT_SOURCES[1]];
    const firebaseFactAttr = resolveFactSourceAttribution({
      rawCitation: "https://supabase.com/docs/guides/security",
      rawSourceUrl: "https://supabase.com/docs/guides/security",
      entityName: "Firebase",
      otherEntityName: "Supabase",
      sources: supabaseOnlySources,
    });
    expect(firebaseFactAttr.sourceUrl).toBe("");
    expect(firebaseFactAttr.sourceLabel).toBe(NO_CITATION_LABEL);
    expect(firebaseFactAttr.hasCitation).toBe(false);
  });

  it("detects 'no facts found' placeholder statements and separates missing evidence from weak performance", () => {
    expect(
      isMissingEvidenceStatement(
        "No specific facts about Firebase were found in the provided sources",
      ),
    ).toBe(true);
    expect(
      isMissingEvidenceStatement("No facts found for Option B in retrieved documentation."),
    ).toBe(true);
    expect(
      isMissingEvidenceStatement("Free tier includes 500MB database and 50,000 monthly active users."),
    ).toBe(false);

    const status = getCategoryEvidenceStatus([
      {
        entity: "a",
        value: "Pro plan starts at $25/month per organization.",
      },
      {
        entity: "b",
        value: "No specific facts about Firebase were found in the provided sources",
      },
    ]);
    expect(status.validFactsA).toBe(1);
    expect(status.validFactsB).toBe(0);
    expect(status.isSufficient).toBe(false);
    expect(status.status).toBe("insufficient-b");
  });

  it("normalizes comparison result data: preserves distinct URLs, clears '#' links, filters 'no facts found', and prevents one-sided category wins", () => {
    const fixture: ComparisonData = {
      slug: "supabase-vs-firebase", context: "", sourceCount: 2, updatedAt: "", consensus: [], contradictions: [],
      query: "Supabase vs Firebase for a small SaaS team",
      entities: {
        a: { name: "Supabase", subtitle: "Postgres BaaS", mark: "S", hex: "#10b981" },
        b: { name: "Firebase", subtitle: "Google BaaS", mark: "F", hex: "#f59e0b" },
      },
      dimensions: [
        { subject: "Pricing & Value", a: 84, b: 68, fullMark: 100 },
        { subject: "Security & Auth", a: 86, b: 78, fullMark: 100 },
      ],
      verdict: {
        summary: "Both platforms have distinct strengths depending on database model.",
        bestOverall: "Depends on priorities",
        bestValue: "Supabase",
        developers: "Supabase",
        teams: "Supabase",
        students: "Firebase",
        powerUsers: "Supabase",
      },
      sources: DISTINCT_SOURCES,
      categories: [
        {
          name: "Pricing & Value",
          winner: "a",
          verdict: "Supabase wins on predictable pricing.",
          facts: [
            {
              entity: "a",
              label: "Pro Plan",
              value: "Starts at $25/mo with predictable compute add-ons.",
              source: "Supabase Pricing & Plans",
              sourceUrl: "https://supabase.com/pricing",
              sourceTitle: "Supabase Pricing & Plans",
              confidence: 0.9,
              freshness: "Fresh",
            },
            {
              entity: "b",
              label: "Information Availability",
              value: "No specific facts about Firebase were found in the provided sources",
              source: "Web Sources",
              sourceUrl: "#",
              sourceTitle: "Web Sources",
              confidence: 0.5,
              freshness: "Monitor",
            },
          ],
        },
        {
          name: "Security & Auth",
          winner: "a",
          verdict: "Both offer strong access controls; Supabase uses Postgres RLS.",
          facts: [
            {
              entity: "a",
              label: "Row Level Security",
              value: "Native Postgres Row Level Security policies enforced at database layer.",
              source: "Supabase Security & RLS Guide",
              sourceUrl: "https://supabase.com/docs/guides/security",
              sourceTitle: "Supabase Security & RLS Guide",
              confidence: 0.95,
              freshness: "Fresh",
            },
            {
              entity: "b",
              label: "Security Rules",
              value: "Declarative rules language for Cloud Firestore and Realtime Database.",
              source: "Firebase Security Rules Overview",
              sourceUrl: "https://firebase.google.com/docs/rules",
              sourceTitle: "Firebase Security Rules Overview",
              confidence: 0.92,
              freshness: "Fresh",
            },
            {
              entity: "b",
              label: "SOC2 Compliance",
              value: "Covered under Google Cloud compliance certifications.",
              source: "Web Sources",
              sourceUrl: "#",
              sourceTitle: "Web Sources",
              confidence: 0.72,
              freshness: "Monitor",
            },
          ],
        },
      ],
    };

    const normalized = normalizeComparisonResultData(fixture);

    // Category 1 had 0 valid facts for Firebase after removing "No specific facts..."
    const pricingCat = normalized.categories[0];
    expect(pricingCat.facts).toHaveLength(1);
    expect(pricingCat.facts[0].entity).toBe("a");
    expect(pricingCat.facts[0].sourceUrl).toBe("https://supabase.com/pricing");
    // Missing evidence must not help Supabase win Pricing & Value
    expect(pricingCat.winner).toBe("tie");
    expect(pricingCat.verdict).toContain("Insufficient evidence");

    // Category 2 has valid facts for both sides: distinct URLs preserved, uncited '#' cleared
    const securityCat = normalized.categories[1];
    expect(securityCat.winner).toBe("a");
    expect(securityCat.facts).toHaveLength(3);
    expect(securityCat.facts[0].sourceUrl).toBe("https://supabase.com/docs/guides/security");
    expect(securityCat.facts[1].sourceUrl).toBe("https://firebase.google.com/docs/rules");
    expect(securityCat.facts[2].sourceUrl).toBe("");
    expect(securityCat.facts[2].source).toBe(NO_CITATION_LABEL);
  });

  it("resolves follow-up evidence to each fact's actual source and flags legacy unattributed rows", () => {
    const sourceById = new Map([
      [
        "src-1",
        {
          id: "src-1",
          comparison_id: "cmp-1",
          entity_name: "Supabase",
          source_type: "official",
          title: "Supabase Security & RLS Guide",
          url: "https://supabase.com/docs/guides/security",
          fetched_at: "2026-11-03T10:00:00Z",
          confidence_score: 0.9,
          metadata: null,
        },
      ],
      [
        "src-2",
        {
          id: "src-2",
          comparison_id: "cmp-1",
          entity_name: "Firebase",
          source_type: "pricing",
          title: "Firebase Pricing Documentation",
          url: "https://firebase.google.com/pricing",
          fetched_at: "2026-11-03T10:00:00Z",
          confidence_score: 0.9,
          metadata: null,
        },
      ],
    ]);
    const sourceRows = Array.from(sourceById.values());

    // 1. Legacy row where metadata.citation === "" and source_id defaulted to src-1
    const legacyUnattributed = resolveRetrievedFactSource(
      {
        entity: "Supabase",
        sourceId: "src-1",
        metadata: { citation: "", label: "Free Tier" },
      },
      sourceById,
      sourceRows,
      "Supabase",
      "Firebase",
    );
    expect(legacyUnattributed.sourceUrl).toBeNull();
    expect(legacyUnattributed.sourceTitle).toBe(NO_CITATION_LABEL);

    // 2. Properly attributed row with distinct source_id
    const firebasePricingFact = resolveRetrievedFactSource(
      {
        entity: "Firebase",
        sourceId: "src-2",
        metadata: { citation: "https://firebase.google.com/pricing", label: "Blaze Plan" },
      },
      sourceById,
      sourceRows,
      "Supabase",
      "Firebase",
    );
    expect(firebasePricingFact.sourceUrl).toBe("https://firebase.google.com/pricing");
    expect(firebasePricingFact.sourceTitle).toBe("Firebase Pricing Documentation");
  });
});
