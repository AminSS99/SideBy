/* eslint-disable react-refresh/only-export-components */
import React from "react";
import { ArrowUpRight } from "@/components/icons";
import {
  analyzeComparisonQuery,
  type ComparisonCategory,
} from "@/lib/comparisonTaxonomy";
import type { ComparisonData } from "./types";
import { useT } from "@/i18n";

export const ORIZONTE_COMPARE_REF_URL = "https://orizonte.ink/?ref=sideby_compare";

const SAAS_SOFTWARE_CATEGORIES = new Set<ComparisonCategory>([
  "software",
  "developer_tool",
  "ai_tool",
  "company_service",
]);

export function isSaasOrSoftwareComparison(
  result: Pick<ComparisonData, "taxonomy" | "query">,
): boolean {
  const category =
    result.taxonomy?.category ?? analyzeComparisonQuery(result.query).category;
  return SAAS_SOFTWARE_CATEGORIES.has(category);
}

interface OrizonteTrackerCtaProps {
  result: Pick<ComparisonData, "taxonomy" | "query">;
}

/**
 * Idea 3.5 (SideBy-only): subtle 1-line contextual link on SaaS & software comparisons
 * pointing to Orizonte's free renewal tracker (no paywall claims).
 */
export const OrizonteTrackerCta: React.FC<OrizonteTrackerCtaProps> = ({ result }) => {
  const t = useT();

  if (!isSaasOrSoftwareComparison(result)) {
    return null;
  }

  return (
    <div
      data-orizonte-cta="true"
      className="print-hidden mb-8 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-1.5 text-xs text-white/70 sm:mb-10"
    >
      <a
        href={ORIZONTE_COMPARE_REF_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 w-full flex-wrap items-center justify-between gap-2 py-2 text-left transition-colors hover:text-[#fffaf1]"
      >
        <span>
          <span className="text-white/65">{t("cta.orizontePrefix")}</span>{" "}
          <span className="font-semibold text-orange-300 underline decoration-orange-400/40 underline-offset-4">
            {t("cta.orizonteLink")}
          </span>
        </span>
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-orange-300" aria-hidden="true" />
      </a>
    </div>
  );
};
