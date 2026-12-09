import { describe, expect, it } from "vitest";
import { buildBenchmarkEvidencePackets } from "../benchmark-evidence.js";
import { benchmarkTestSnapshot, benchmarkTestRows, benchmarkTestNames, benchmarkTestProvider } from "../../../src/lib/__tests__/benchmark-fixtures.js";
import { getComparisonBenchmarks } from "../../../src/lib/ai-benchmarks.js";

describe("provider measurements in research context", () => {
  it("keeps exact identities, units, scope and real zero values in cited source packets", () => {
    const [packet] = buildBenchmarkEvidencePackets(benchmarkTestSnapshot);
    expect(packet.url).toBe("https://www.vals.ai/benchmarks/vals_index");
    expect(packet.content).toContain('"value":0');
    expect(packet.content).toContain('"unit":"seconds"');
    expect(packet.content).toContain('"model":"GPT-4.1"');
    expect(packet.content).toContain('"version":"test-v1"');
    expect(packet.content).toContain('"sourceUpdatedAt":"2026-12-02T00:00:00Z"');
    expect(packet.content).toContain('"evaluatedAt":null');
    expect(packet.content).not.toContain('"evaluatedAt":"');
    expect(packet.content).toContain("Model scores do not establish chatbot subscription capabilities");
  });

  it("bounds source context while retaining both models and never inventing a measurement", () => {
    const rows = Array.from({ length: 30 }, (_, index) => benchmarkTestRows.slice(0, 2).map(row => ({ ...row, metric: { key: `metric-${index}`, label: `Metric ${index}` } }))).flat();
    const snapshot = getComparisonBenchmarks({ entities: benchmarkTestNames }, [benchmarkTestProvider(rows)]);
    const [packet] = buildBenchmarkEvidencePackets(snapshot);
    expect(packet.content.length).toBeLessThanOrEqual(2800);
    const lines = packet.content.split("\n").filter(line => line.startsWith("{"));
    expect(lines.length).toBeGreaterThan(1);
    expect(JSON.parse(lines[0]).model).toBe(benchmarkTestNames.a.name);
    expect(JSON.parse(lines[1]).model).toBe(benchmarkTestNames.b.name);
  });
});
