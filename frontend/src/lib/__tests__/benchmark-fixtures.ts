import { getComparisonBenchmarks, type BenchmarkObservation, type BenchmarkProviderData } from "../ai-benchmarks.js";

/** Synthetic measurements for tests only. Never imported by product routes. */
export const benchmarkTestNames = { a: { name: "Claude Sonnet 4.5" }, b: { name: "GPT-4.1" } };
export const benchmarkTestRow = (overrides: Partial<BenchmarkObservation> = {}): BenchmarkObservation => ({
  provider: "vals", modelName: benchmarkTestNames.a.name, modelId: "claude-sonnet-4.5",
  metric: { key: "test-accuracy", label: "Test accuracy" }, value: 72, unit: "%", direction: "higher",
  sourceUrl: "https://www.vals.ai/benchmarks/vals_index", fetchedAt: "2026-12-03T00:00:00Z", observedAt: "2026-12-02T00:00:00Z",
  version: "test-v1", cohort: "test-models", methodology: "Synthetic UI test measurements", provenance: "provider", ...overrides,
});
export const benchmarkTestProvider = (rows: BenchmarkObservation[]): BenchmarkProviderData => ({
  provider: "vals", status: "available", reason: null, sourceUrl: "https://www.vals.ai/benchmarks/vals_index", fetchedAt: "2026-12-03T00:00:00Z", sourceLinks: [], observations: rows,
});
export const benchmarkTestRows = [
  benchmarkTestRow(), benchmarkTestRow({ modelName: benchmarkTestNames.b.name, modelId: "gpt-4.1", value: 65 }),
  benchmarkTestRow({ metric: { key: "test-latency", label: "Test latency" }, value: 0, unit: "seconds", direction: "lower" }),
  benchmarkTestRow({ modelName: benchmarkTestNames.b.name, modelId: "gpt-4.1", metric: { key: "test-latency", label: "Test latency" }, value: 1.25, unit: "seconds", direction: "lower" }),
];
export const benchmarkTestSnapshot = getComparisonBenchmarks({ entities: benchmarkTestNames }, [benchmarkTestProvider(benchmarkTestRows)]);
