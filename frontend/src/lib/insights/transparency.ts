/**
 * Research transparency ledger.
 *
 * Splits everything a comparison shows into three honest buckets:
 * - verified: facts carrying a retrievable citation (corroborated or not);
 * - ai_generated: interpretive text the model wrote (verdicts, category
 *   summaries) — useful, but not a sourced fact;
 * - unavailable: entity × category cells where research found no fact.
 */
import type { VerificationSummary } from "./verification.js";
import { ENTITY_KEYS, type InsightEntityKey, type InsightResult } from "./types.js";

export type LedgerGap = { entity: InsightEntityKey; category: string };

export type TransparencyLedger = {
  verified: number;
  corroborated: number;
  unsourced: number;
  aiGenerated: number;
  aiStatements: Array<{ scope: "verdict" | "category"; field: string; text: string }>;
  unavailable: LedgerGap[];
  contradictions: number;
};

export const buildTransparencyLedger = (
  result: Pick<InsightResult, "categories" | "verdict" | "contradictions">,
  verification: VerificationSummary,
): TransparencyLedger => {
  const aiStatements: TransparencyLedger["aiStatements"] = [];
  for (const [field, value] of Object.entries(result.verdict ?? {})) {
    if (typeof value === "string" && value.trim()) aiStatements.push({ scope: "verdict", field, text: value.trim() });
  }
  for (const category of result.categories ?? []) {
    if (category.verdict?.trim()) aiStatements.push({ scope: "category", field: category.name, text: category.verdict.trim() });
  }
  const unavailable: LedgerGap[] = [];
  for (const category of result.categories ?? []) {
    for (const entity of ENTITY_KEYS) {
      if (!(category.facts ?? []).some((fact) => fact.entity === entity)) unavailable.push({ entity, category: category.name });
    }
  }
  return {
    verified: verification.total - verification.counts.unsourced,
    corroborated: verification.counts.corroborated,
    unsourced: verification.counts.unsourced,
    aiGenerated: aiStatements.length,
    aiStatements,
    unavailable,
    contradictions: (result.contradictions ?? []).filter((item) => typeof item === "string" && item.trim()).length,
  };
};
