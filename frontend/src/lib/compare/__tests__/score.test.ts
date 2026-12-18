import { describe, expect, it } from "vitest";
import {
  arrangeRows, buildRows, overallLeader, rowLeader, strengths, tippingPoints, toCsv, weightedTotals, type BoardFact,
} from "../score";

const fact = (entity: "a" | "b", value = "Documented value"): BoardFact => ({
  entity,
  label: "Spec",
  value,
  sourceUrl: "https://example.com/spec",
  sourceTitle: "Spec sheet",
  confidence: 0.9,
});

const result = {
  categories: [
    { name: "Speed", facts: [fact("a"), fact("b")] },
    { name: "Price", facts: [fact("a"), fact("b")] },
    { name: "Support", facts: [fact("a"), fact("b")] },
    { name: "Ecosystem", facts: [fact("a")] },
  ],
  dimensions: [
    { subject: "Speed", a: 80, b: 60 },
    { subject: "Price", a: 50, b: 75 },
    { subject: "Support", a: 70, b: 69 },
    { subject: "Ecosystem", a: 90, b: 20 },
  ],
};

describe("compare board scoring", () => {
  const rows = buildRows(result);

  it("never scores a dimension that lacks evidence on one side", () => {
    expect(rows[3].scores).toBeNull();
    expect(rows[3].missing).toEqual(["b"]);
    expect(weightedTotals(rows, {})?.counted).toBe(3);
  });

  it("shows no scores at all when the research produced none", () => {
    const bare = buildRows({ categories: result.categories });
    expect(bare.every((row) => row.scores === null)).toBe(true);
    expect(weightedTotals(bare, {})).toBeNull();
  });

  it("does not rank scope comparisons", () => {
    const scope = buildRows({ ...result, taxonomy: { comparisonMode: "scope" } });
    expect(weightedTotals(scope, {})).toBeNull();
  });

  it("weights priorities and ignores dimensions weighted zero", () => {
    const totals = weightedTotals(rows, { Speed: 2, Support: 0 })!;
    expect(totals.counted).toBe(2);
    expect(totals.a).toBeCloseTo((80 * 2 + 50) / 3);
    expect(totals.b).toBeCloseTo((60 * 2 + 75) / 3);
  });

  it("treats near ties as even", () => {
    expect(rowLeader(rows[2])).toBe("even");
    expect(overallLeader({ a: 70, b: 71 })).toBe("even");
  });

  it("names the priorities that would change the leader", () => {
    expect(overallLeader(weightedTotals(rows, {})!)).toBe("even");
    expect(tippingPoints(rows, {})).toEqual([
      { name: "Speed", leader: "a" },
      { name: "Price", leader: "b" },
    ]);
  });

  it("filters small differences but keeps evidence gaps visible", () => {
    const names = arrangeRows(rows, { sort: "gap", onlyDifferences: true, weights: {} }).map((row) => row.name);
    expect(names).toEqual(["Price", "Speed", "Ecosystem"]);
  });

  it("sorts by priority without mutating the research order", () => {
    expect(arrangeRows(rows, { sort: "priority", onlyDifferences: false, weights: { Support: 2 } })[0].name).toBe("Support");
    expect(rows[0].name).toBe("Speed");
  });

  it("lists where each option wins", () => {
    expect(strengths(rows, "a")).toEqual([{ name: "Speed", lead: 20 }]);
    expect(strengths(rows, "b")).toEqual([{ name: "Price", lead: 25 }]);
  });

  it("exports CSV that a spreadsheet will not execute", () => {
    const csv = toCsv(buildRows({ categories: [{ name: "=HYPERLINK(1)", facts: [fact("a", 'say "hi"'), fact("b", "+1")] }] }), { a: "A", b: "B" });
    expect(csv).toContain(`"'=HYPERLINK(1)"`);
    expect(csv).toContain(`"say ""hi"""`);
    expect(csv).toContain(`"'+1"`);
    expect(csv).toContain('"not scored"');
  });
});
