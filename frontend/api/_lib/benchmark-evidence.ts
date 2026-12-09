import type { ComparisonBenchmarks } from "../../src/lib/ai-benchmarks.js";

export type BenchmarkEvidencePacket = { url: string; title: string; content: string; entityName: string };

/** Build concise, attributed source packets from validated measurements, never prose guesses. */
export function buildBenchmarkEvidencePackets(snapshot: ComparisonBenchmarks): BenchmarkEvidencePacket[] {
  const packets = new Map<string, BenchmarkEvidencePacket>();
  const entities = [snapshot.entities.a, snapshot.entities.b];
  // Interleave models so the bounded AI context contains evidence for both.
  for (let index = 0; index < 24; index++) {
    for (const entity of entities) {
      const row = entity.observations[index];
      if (!row) continue;
      let packet = packets.get(row.sourceUrl);
      if (!packet) {
        packet = { url: row.sourceUrl, title: `${row.provider} independent benchmark measurements`, content: "Measured provider data. Model scores do not establish chatbot subscription capabilities.\n", entityName: entity.name ?? row.modelName };
        packets.set(row.sourceUrl, packet);
      }
      const line = JSON.stringify({ model: row.modelName, modelId: row.modelId, metric: row.metric.label, value: row.value, unit: row.unit, direction: row.direction, version: row.version, cohort: row.cohort, evaluatedAt: null, sourceUpdatedAt: row.observedAt, retrievedAt: row.fetchedAt }) + "\n";
      if (packet.content.length + line.length <= 2800) packet.content += line;
    }
  }
  return [...packets.values()];
}
