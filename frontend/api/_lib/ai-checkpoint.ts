/**
 * Resume support for comparison research.
 *
 * Search and page extraction are already cached, so the expensive part of a
 * retry is repeating model calls that had succeeded. This keeps the response of
 * every *completed* step for an hour, keyed by the exact prompt. A response is
 * only saved once its step succeeds, so output that made a step fail is never
 * replayed into the next attempt.
 */
import { createHash } from "node:crypto";
import type { AIProvider } from "./ai-adapter.js";
import { redisDel, redisGet, redisSet } from "./redis.js";

const TTL_SECONDS = 60 * 60;

type SavedResponse = { data: unknown; model: string };
type SavedResponses = Record<string, SavedResponse>;

export interface AICheckpoint {
  provider: AIProvider;
  /** Persist responses produced since the last commit (call after a step succeeds). */
  commit(): Promise<void>;
  /** Drop saved responses so the next run of this comparison researches afresh. */
  clear(): Promise<void>;
  /** How many model calls were answered from a previous attempt. */
  reused(): number;
}

export async function createAICheckpoint(comparisonId: string, provider: AIProvider): Promise<AICheckpoint> {
  const key = `comparison-ai:v1:${comparisonId}`;
  let committed: SavedResponses = {};
  let pending: SavedResponses = {};
  let reused = 0;

  // Resume is an optimisation: a store outage must never fail the research.
  try {
    committed = (await redisGet<SavedResponses>(key)) ?? {};
  } catch {
    committed = {};
  }

  const resumable: AIProvider = {
    name: provider.name,
    estimateCost: (input, output, model) => provider.estimateCost(input, output, model),
    healthCheck: () => provider.healthCheck(),
    generateText: (messages, options) => provider.generateText(messages, options),
    generateObject: async (messages, schema, options) => {
      const id = createHash("sha256")
        .update(JSON.stringify([messages, options?.maxTokens ?? null]))
        .digest("hex");
      const saved = committed[id];
      if (saved) {
        const parsed = schema.safeParse(saved.data);
        if (parsed.success) {
          reused += 1;
          return {
            data: parsed.data,
            raw: "",
            model: saved.model,
            provider: provider.name,
            inputTokens: 0,
            outputTokens: 0,
            latencyMs: 0,
            estimatedCost: 0,
          };
        }
      }
      const result = await provider.generateObject(messages, schema, options);
      pending[id] = { data: result.data, model: result.model };
      return result;
    },
  };

  return {
    provider: resumable,
    reused: () => reused,
    async commit() {
      if (Object.keys(pending).length === 0) return;
      committed = { ...committed, ...pending };
      pending = {};
      try {
        await redisSet(key, committed, TTL_SECONDS);
      } catch {
        // Losing a checkpoint only costs a repeated call.
      }
    },
    async clear() {
      committed = {};
      pending = {};
      try {
        await redisDel(key);
      } catch {
        // The entry expires on its own.
      }
    },
  };
}
