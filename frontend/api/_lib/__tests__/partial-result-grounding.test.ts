import { expect, it, vi } from "vitest";
import type { DbClient } from "../../../src/db/index.js";
vi.mock("../log.js", () => ({ logger: { warn: vi.fn() } }));
import { buildPartialResult } from "../job-engine.js";

async function partial(scores: unknown[]) {
  const results: unknown[][] = [
    [{ slug: "react-vue", query: "React vs Vue" }],
    [{ id: "a", normalizedName: "React" }, { id: "b", normalizedName: "Vue" }],
    [], [], [{ id: "price", name: "Pricing" }], scores, [],
  ];
  const db = { select: () => {
    const rows = results.shift() ?? [];
    const chain = { from: () => chain, where: () => chain, limit: async () => rows, orderBy: async () => rows, then: (resolve: (rows: unknown[]) => unknown) => Promise.resolve(rows).then(resolve) };
    return chain;
  } } as unknown as DbClient;
  return buildPartialResult(db, "fixture-comparison");
}

it("does not manufacture a winner or midpoint chart when a job fails before scoring", async () => {
  const result = await partial([]);
  expect(result?.verdict).toMatchObject({ bestOverall: "Undetermined" });
  expect(result?.dimensions).toEqual([]);
});
it("preserves only scores actually recorded for both options, including zero", async () => {
  expect((await partial([{ dimensionId: "price", entityId: "a", score: "0" }]))?.dimensions).toEqual([]);
  expect((await partial([
    { dimensionId: "price", entityId: "a", score: "0" },
    { dimensionId: "price", entityId: "b", score: "80" },
  ]))?.dimensions).toEqual([{ subject: "Pricing", a: 0, b: 80, fullMark: 100 }]);
});
