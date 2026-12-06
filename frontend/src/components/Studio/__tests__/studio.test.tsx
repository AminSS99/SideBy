// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { analyzeComparison, recommend } from "@/lib/insights";
import { phoneComparison, saasComparison } from "@/lib/insights/__tests__/fixtures";
import { DEFAULT_RESEARCH_PREFERENCES } from "@/lib/researchPreferences";
import { SpecSheet } from "../SpecSheet";
import { ValueAnalysis } from "../ValueAnalysis";
import { ProsConsView } from "../ProsConsView";
import { StudioTabs } from "../primitives";

beforeAll(() => {
  // framer-motion's whileInView needs IntersectionObserver.
  class IO {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  (globalThis as unknown as { IntersectionObserver: typeof IO }).IntersectionObserver = IO;
});
afterEach(cleanup);

const names = { a: phoneComparison.entities.a.name, b: phoneComparison.entities.b.name };

describe("SpecSheet", () => {
  const insights = analyzeComparison(phoneComparison);

  it("renders cited values with their source and marks measured winners", () => {
    render(<SpecSheet rows={insights.specs} summary={insights.specSummary} names={names} />);
    const row = screen.getByRole("rowheader", { name: /Battery capacity/ }).closest("tr")!;
    expect(within(row).getByText("4,700 mAh")).toBeTruthy();
    expect(within(row).getAllByRole("link").map((link) => link.getAttribute("href"))).toContain("https://store.google.com/pixel_9");
    expect(within(row).getByText(/^\+\d+%$/)).toBeTruthy();
  });

  it("labels a missing side as unavailable instead of inventing a value", () => {
    render(<SpecSheet rows={insights.specs} summary={insights.specSummary} names={names} />);
    const row = screen.getByRole("rowheader", { name: /Connectivity/ }).closest("tr")!;
    expect(within(row).getByText("Not available")).toBeTruthy();
  });

  it("filters to differences and by text", () => {
    render(<SpecSheet rows={insights.specs} summary={insights.specSummary} names={names} />);
    fireEvent.change(screen.getByPlaceholderText("Filter specs"), { target: { value: "weight" } });
    expect(screen.getAllByRole("rowheader")).toHaveLength(1);
    fireEvent.change(screen.getByPlaceholderText("Filter specs"), { target: { value: "zzz" } });
    expect(screen.getByText("No specs match these filters.")).toBeTruthy();
  });
});

describe("ValueAnalysis", () => {
  it("shows cited entry prices with a citation, and the TCO projection as computed", () => {
    const insights = analyzeComparison(phoneComparison);
    render(<ValueAnalysis pricing={insights.pricing} value={insights.value} names={names} preferences={DEFAULT_RESEARCH_PREFERENCES} />);
    expect(screen.getAllByText("Cited fact").length).toBeGreaterThan(0);
    expect(screen.getByText("Total cost of ownership")).toBeTruthy();
    expect(screen.getAllByText("Computed").length).toBeGreaterThan(0);
  });

  it("explains why value is not computed when prices are missing", () => {
    const bare = { ...phoneComparison, categories: phoneComparison.categories.filter((category) => category.name !== "Price") };
    const insights = analyzeComparison(bare);
    render(<ValueAnalysis pricing={insights.pricing} value={insights.value} names={names} preferences={DEFAULT_RESEARCH_PREFERENCES} />);
    if (!insights.pricing.byEntity.a.entry && !insights.pricing.byEntity.b.entry) {
      expect(screen.getByText(/No prices were cited/)).toBeTruthy();
      expect(screen.queryByText("Total cost of ownership")).toBeNull();
    }
    expect(screen.getAllByText("Not available").length).toBeGreaterThan(0);
  });
});

describe("ProsConsView", () => {
  it("only lists points that carry evidence", () => {
    const insights = analyzeComparison(saasComparison);
    render(<ProsConsView prosCons={insights.prosCons} names={{ a: saasComparison.entities.a.name, b: saasComparison.entities.b.name }} />);
    const items = [...insights.prosCons.a.pros, ...insights.prosCons.a.cons, ...insights.prosCons.b.pros, ...insights.prosCons.b.cons];
    for (const item of items) expect(item.evidence.length).toBeGreaterThan(0);
    expect(screen.getAllByText("Advantages")).toHaveLength(2);
  });
});

describe("recommendation labels", () => {
  it("is always flagged as computed from priorities, never as a fact", () => {
    const insights = analyzeComparison(phoneComparison, { weights: { battery: 10 } });
    const rec = recommend({ result: phoneComparison, ranking: insights.ranking, pricing: insights.pricing });
    expect(rec.basis).toBe("computed_from_priorities");
  });
});

describe("StudioTabs", () => {
  it("supports arrow-key navigation", () => {
    let value: "x" | "y" = "x";
    const { rerender } = render(
      <StudioTabs<"x" | "y"> tabs={[{ id: "x", label: "X" }, { id: "y", label: "Y" }]} value={value} onChange={(next) => (value = next)} label="Tabs" idPrefix="t" />,
    );
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(value).toBe("y");
    rerender(<StudioTabs<"x" | "y"> tabs={[{ id: "x", label: "X" }, { id: "y", label: "Y" }]} value={value} onChange={(next) => (value = next)} label="Tabs" idPrefix="t" />);
    expect(screen.getByRole("tab", { name: "Y" }).getAttribute("aria-selected")).toBe("true");
  });
});
