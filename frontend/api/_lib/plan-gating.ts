/**
 * Server-side feature gating helpers for SideBy plans.
 * Public SEO endpoints (/explore, public /compare/:slug) MUST NOT call
 * `applyCitationGate` — it is exclusively for authenticated private views.
 */
import type { VercelResponse } from "@vercel/node";
import {
  FLOW_MAX_VISIBLE_CITATIONS,
  buildPlanLimitPayload,
  buildSnapSolveBillingUrl,
  canUseFeature,
  fromDbPlan,
  getPlanEntitlements,
  type CanonicalPlan,
  type PaidCanonicalPlan,
  type PlanFeatureGate,
} from "../../src/lib/snapsolve-plans.js";
import type { BillingPlan } from "./subscription.js";

export type PlanGateMetadata = {
  plan: CanonicalPlan;
  maxVisibleCitations: number | null;
  totalSources: number;
  lockedSources: number;
  weightedSliders: boolean;
  exportsEnabled: boolean;
  followUpPreviewTurns: number | null;
  upgradeUrl: string;
};

export function sendPlanLimitReached(
  response: VercelResponse,
  args: {
    feature: PlanFeatureGate;
    limit: number;
    used: number;
    requiredPlan?: PaidCanonicalPlan;
    error?: string;
  },
) {
  const payload = buildPlanLimitPayload(args);
  response.setHeader("X-Plan-Limit-Feature", payload.feature);
  return response.status(402).json(payload);
}

export function buildPlanGateMetadata(
  plan: BillingPlan | CanonicalPlan | string | null | undefined,
  totalSources = 0,
): PlanGateMetadata {
  const ent = getPlanEntitlements(plan);
  const lockedSources =
    ent.maxVisibleCitations === null
      ? 0
      : Math.max(0, totalSources - ent.maxVisibleCitations);
  return {
    plan: ent.id,
    maxVisibleCitations: ent.maxVisibleCitations,
    totalSources,
    lockedSources,
    weightedSliders: ent.weightedSliders,
    exportsEnabled: ent.exportsEnabled,
    followUpPreviewTurns: ent.id === "flow" ? (ent.followUpsPerMonth ?? 1) : null,
    upgradeUrl: buildSnapSolveBillingUrl("pulse"),
  };
}

/**
 * Redacts citations beyond the first `FLOW_MAX_VISIBLE_CITATIONS` (2) for Flow
 * users so locked primary URLs never leak through DevTools Network payloads.
 * Paid plans (`pulse` / `core` / `orbit`) receive the full result untouched.
 */
export function applyCitationGate<T extends Record<string, unknown>>(
  rawResult: T,
  plan: BillingPlan | CanonicalPlan | string | null | undefined,
): { result: T; planGate: PlanGateMetadata } {
  const canonical = fromDbPlan(plan);
  const sources = Array.isArray(rawResult.sources)
    ? (rawResult.sources as Array<Record<string, unknown>>)
    : [];
  const planGate = buildPlanGateMetadata(canonical, sources.length);

  if (canUseFeature(canonical, "citations")) {
    return { result: rawResult, planGate };
  }

  const maxVisible = FLOW_MAX_VISIBLE_CITATIONS;
  const allowedUrls = new Set<string>();
  const gatedSources = sources.map((source, index) => {
    const url = typeof source?.url === "string" ? source.url.trim() : "";
    if (index < maxVisible) {
      if (url) allowedUrls.add(url);
      return { ...source, locked: false };
    }
    let hostLabel = "Verified source";
    if (url) {
      try {
        const host = new URL(url).hostname.replace(/^www\./, "");
        const parts = host.split(".");
        hostLabel = parts.length >= 2 ? `${parts[0].slice(0, 2)}••••.${parts[parts.length - 1]}` : "••••";
      } catch {
        hostLabel = "Verified source";
      }
    }
    return {
      title: `Source #${index + 1} · Locked on Flow`,
      url: null,
      domain: hostLabel,
      reliability: source?.reliability ?? "verified",
      confidence: source?.confidence,
      fetchedAt: source?.fetchedAt,
      summary: "Upgrade to Pulse to unlock this primary source citation and URL.",
      locked: true,
    };
  });

  const categories = Array.isArray(rawResult.categories)
    ? (rawResult.categories as Array<Record<string, unknown>>).map((category) => {
        const facts = Array.isArray(category?.facts)
          ? (category.facts as Array<Record<string, unknown>>)
          : [];
        return {
          ...category,
          facts: facts.map((fact) => {
            const factUrl = typeof fact?.sourceUrl === "string" ? fact.sourceUrl.trim() : "";
            const isAllowed = !factUrl || allowedUrls.has(factUrl);
            if (isAllowed) return fact;
            return {
              ...fact,
              sourceUrl: null,
              source: "Locked source · Upgrade to Pulse",
              sourceTitle: "Upgrade to Pulse to reveal citation",
              citationLocked: true,
            };
          }),
        };
      })
    : rawResult.categories;

  return {
    result: {
      ...rawResult,
      sources: gatedSources,
      categories,
    },
    planGate,
  };
}
