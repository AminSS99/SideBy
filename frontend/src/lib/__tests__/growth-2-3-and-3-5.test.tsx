// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  buildCanonicalComparisonUrl,
  formatComparisonMarkdownTable,
} from "../../../api/_lib/export-engine";
import {
  buildCanonicalSideByUrl,
  formatClientMarkdownReport,
  formatClientMarkdownTable,
} from "@/lib/markdownExport";
import { ExportModal } from "@/components/Comparison/ExportModal";
import {
  ORIZONTE_COMPARE_REF_URL,
  OrizonteTrackerCta,
  isSaasOrSoftwareComparison,
} from "@/components/Comparison/OrizonteTrackerCta";
import type { ComparisonData } from "@/components/Comparison/types";
import { I18nProvider } from "@/i18n";

const copyTextMock = vi.fn().mockResolvedValue(true);

vi.mock("@/lib/clipboard", () => ({
  copyText: (...args: unknown[]) => copyTextMock(...args),
}));

const sampleComparison: ComparisonData = {
  slug: "supabase-vs-firebase",
  query: "Supabase vs Firebase",
  context: "SaaS backend",
  taxonomy: {
    category: "developer_tool",
    label: "Developer Tools",
    status: "ready",
    safetyLevel: "standard",
    confidence: 0.95,
    sourceRequirements: [],
  },
  entities: {
    a: { name: "Supabase", subtitle: "Open-source Postgres", mark: "S", hex: "#3ecf8e" },
    b: { name: "Firebase", subtitle: "Google BaaS", mark: "F", hex: "#ffca28" },
  },
  sourceCount: 4,
  updatedAt: "2026-12-02T10:00:00.000Z",
  verdict: {
    bestOverall: "Supabase for SQL",
    bestValue: "Supabase",
    developers: "Supabase",
    teams: "Firebase",
    students: "Supabase",
    powerUsers: "Supabase",
    summary: "Supabase leads on relational Postgres; Firebase excels at mobile realtime.",
  },
  dimensions: [{ subject: "Pricing", a: 88, b: 82, fullMark: 100 }],
  consensus: ["Both offer generous free tiers."],
  contradictions: [],
  categories: [
    {
      name: "Pricing",
      winner: "a",
      verdict: "Supabase has predictable Postgres pricing.",
      facts: [
        {
          entity: "a",
          label: "Free tier",
          value: "500 MB DB | 2 projects",
          source: "supabase.com",
          sourceUrl: "https://supabase.com/pricing",
          sourceTitle: "Supabase Pricing",
          confidence: 0.95,
          freshness: "Fresh",
        },
        {
          entity: "b",
          label: "Free tier",
          value: "Spark plan\nNo-cost",
          source: "firebase.google.com",
          sourceUrl: "https://firebase.google.com/pricing",
          sourceTitle: "Firebase Pricing",
          confidence: 0.94,
          freshness: "Fresh",
        },
      ],
    },
  ],
  sources: [],
};

describe("Idea 2.3 — Markdown Table Export + Canonical Backlink + Widget Link Fix", () => {
  afterEach(() => {
    cleanup();
    copyTextMock.mockClear();
  });

  it("formats server Markdown comparison tables with escaped cells and canonical /compare/:slug footer", () => {
    expect(buildCanonicalComparisonUrl("supabase-vs-firebase")).toBe(
      "https://sideby.ink/compare/supabase-vs-firebase",
    );

    const md = formatComparisonMarkdownTable({
      query: "Supabase vs Firebase",
      slug: "supabase-vs-firebase",
      entities: [
        { id: "e1", normalizedName: "Supabase" },
        { id: "e2", normalizedName: "Firebase" },
      ],
      dimensions: [{ id: "d1", name: "Pricing" }],
      scores: [
        { dimensionId: "d1", entityId: "e1", score: 88, rationale: "Predictable | Postgres" },
        { dimensionId: "d1", entityId: "e2", score: 82, rationale: "Usage-based\nscaling" },
      ],
      verdict: { body: "Supabase leads for SQL workloads." },
    });

    expect(md).toContain("| Dimension | Supabase | Firebase |");
    expect(md).toContain("Predictable \\| Postgres");
    expect(md).toContain("Usage-based scaling");
    expect(md).toContain("https://sideby.ink/compare/supabase-vs-firebase");
  });

  it("formats client Markdown table & full report with canonical backlink and copies via ExportModal", async () => {
    expect(buildCanonicalSideByUrl(sampleComparison)).toBe(
      "https://sideby.ink/compare/supabase-vs-firebase",
    );

    const tableMd = formatClientMarkdownTable(sampleComparison);
    expect(tableMd).toContain("| Criteria | Supabase | Firebase |");
    expect(tableMd).toContain("500 MB DB \\| 2 projects");
    expect(tableMd).toContain("Spark plan No-cost");
    expect(tableMd).toContain("https://sideby.ink/compare/supabase-vs-firebase");

    const reportMd = formatClientMarkdownReport(sampleComparison);
    expect(reportMd).toContain("https://sideby.ink/compare/supabase-vs-firebase");

    render(
      <I18nProvider>
        <ExportModal isOpen onClose={vi.fn()} result={sampleComparison} />
      </I18nProvider>,
    );

    const copyBtn = screen.getByRole("button", { name: /Copy Markdown Table/i });
    expect(copyBtn.className).toContain("min-h-11");
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(copyTextMock).toHaveBeenCalledTimes(1);
    });
    expect(copyTextMock.mock.calls[0][0]).toContain(
      "https://sideby.ink/compare/supabase-vs-firebase",
    );
  });

  it("points sideby-widget.js 'Made by SnapSolve Ink' anchors to https://snapsolve.ink?ref=sideby_widget", () => {
    const widgetSrc = readFileSync(
      path.resolve(process.cwd(), "public/sideby-widget.js"),
      "utf8",
    );
    const snapSolveMatches = widgetSrc.match(/https:\/\/snapsolve\.ink\?ref=sideby_widget/g) ?? [];
    expect(snapSolveMatches.length).toBe(2);
    expect(widgetSrc).not.toContain('href="https://sideby.ink"');
  });
});

describe("Idea 3.5 — SideBy to Orizonte 1-line Contextual Tracker CTA", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the subtle Orizonte free renewal tracker link on SaaS/software comparisons", () => {
    expect(isSaasOrSoftwareComparison(sampleComparison)).toBe(true);

    render(
      <I18nProvider>
        <OrizonteTrackerCta result={sampleComparison} />
      </I18nProvider>,
    );

    const link = screen.getByRole("link", {
      name: /Already paying for one of these\? Track renewals free in Orizonte/i,
    });
    expect(link.getAttribute("href")).toBe(ORIZONTE_COMPARE_REF_URL);
    expect(link.getAttribute("href")).toBe("https://orizonte.ink/?ref=sideby_compare");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link.className).toContain("min-h-11");
  });

  it("does not render on non-SaaS comparisons (e.g. places or education)", () => {
    const placeComparison = {
      query: "Lisbon vs Barcelona for remote workers",
      taxonomy: {
        category: "place" as const,
        label: "Places",
        status: "ready" as const,
        safetyLevel: "informational" as const,
        confidence: 0.95,
        sourceRequirements: [],
      },
    };

    expect(isSaasOrSoftwareComparison(placeComparison)).toBe(false);

    const { container } = render(
      <I18nProvider>
        <OrizonteTrackerCta result={placeComparison} />
      </I18nProvider>,
    );
    expect(container.querySelector("[data-orizonte-cta]")).toBeNull();
  });
});
