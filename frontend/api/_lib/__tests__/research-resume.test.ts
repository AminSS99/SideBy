import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { AIProvider } from "../ai-adapter.js";

const store = new Map<string, unknown>();
vi.mock("../redis.js", () => ({
  redisGet: vi.fn(async (key: string) => store.get(key) ?? null),
  redisSet: vi.fn(async (key: string, value: unknown) => void store.set(key, structuredClone(value))),
  redisDel: vi.fn(async (key: string) => void store.delete(key)),
}));
vi.mock("../log.js", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const schema = z.object({ name: z.string() });
const messages = [{ role: "user" as const, content: "a vs b" }];

function fakeProvider() {
  const generateObject = vi.fn(async () => ({
    data: { name: "first" }, raw: "{}", model: "m", provider: "fake",
    inputTokens: 10, outputTokens: 5, latencyMs: 1, estimatedCost: 0.01,
  }));
  return { provider: { name: "fake", generateObject } as unknown as AIProvider, generateObject };
}

describe("research resume", () => {
  beforeEach(() => store.clear());

  it("answers a completed step from the previous attempt without calling or charging the model", async () => {
    const { createAICheckpoint } = await import("../ai-checkpoint.js");
    const { provider, generateObject } = fakeProvider();
    const first = await createAICheckpoint("c1", provider);
    await first.provider.generateObject(messages, schema);
    await first.commit();

    const retry = await createAICheckpoint("c1", provider);
    const beforeRequest = vi.fn();
    const result = await retry.provider.generateObject(messages, schema, { beforeRequest });

    expect(result).toMatchObject({ data: { name: "first" }, estimatedCost: 0 });
    expect(generateObject).toHaveBeenCalledTimes(1);
    expect(beforeRequest).not.toHaveBeenCalled();
    expect(retry.reused()).toBe(1);
  });

  it("never replays output from a step that did not succeed, or after completion", async () => {
    const { createAICheckpoint } = await import("../ai-checkpoint.js");
    const { provider, generateObject } = fakeProvider();
    const failed = await createAICheckpoint("c2", provider);
    await failed.provider.generateObject(messages, schema);

    const retry = await createAICheckpoint("c2", provider);
    await retry.provider.generateObject(messages, schema);
    await retry.commit();
    await retry.clear();

    const refresh = await createAICheckpoint("c2", provider);
    await refresh.provider.generateObject(messages, schema);
    expect(generateObject).toHaveBeenCalledTimes(3);
  });
});
