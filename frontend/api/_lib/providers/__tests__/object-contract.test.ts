import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each(["deepseek", "openrouter"] as const)("%s sends the required fact schema to the model before generation", async (provider) => {
  vi.resetModules();
  vi.stubEnv("DEEPSEEK_API_KEY", "test-only");
  vi.stubEnv("OPENROUTER_API_KEY", "test-only");
  const calls: Array<{ messages: Array<{ role: string; content: string }> }> = [];
  const fact = { entity: "React", dimension: "License", value: "MIT", confidence: 0.9 };
  vi.stubGlobal("fetch", async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push(body);
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ facts: [fact] }) } }] }));
  });
  const adapter = provider === "deepseek"
    ? new (await import("../deepseek.js")).DeepSeekAdapter()
    : new (await import("../openrouter.js")).OpenRouterAdapter();
  const result = await adapter.generateObject([{ role: "user", content: "Extract sourced facts." }], z.array(z.object({
    entity: z.string(), dimension: z.string(), value: z.string(), confidence: z.number().min(0).max(1),
  })));
  expect(result.data).toEqual([fact]);
  const contract = calls[0].messages.find((message) => message.role === "system" && message.content.includes('"required"'))?.content || "";
  expect(contract).toContain('"confidence"');
  expect(contract).toContain('"value"');
  expect(contract).toContain('"maximum":1');
});

it.each(["deepseek", "openrouter"] as const)("%s includes JSON repair requests in job admission", async (provider) => {
  vi.resetModules();
  vi.stubEnv("DEEPSEEK_API_KEY", "test-only");
  vi.stubEnv("OPENROUTER_API_KEY", "test-only");
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "invalid" } }] })));
  vi.stubGlobal("fetch", fetchMock);
  const adapter = provider === "deepseek"
    ? new (await import("../deepseek.js")).DeepSeekAdapter()
    : new (await import("../openrouter.js")).OpenRouterAdapter();
  const { reserveJobCall } = await import("../../job-limits.js");
  const state = { totalCost: 0, startTime: Date.now(), aiCalls: 0, searchCalls: 0 };
  await expect(adapter.generateObject([{ role: "user", content: "Extract" }], z.object({ value: z.string() }), {
    beforeRequest: () => reserveJobCall(state, "ai", { maxAiCalls: 1, maxSearchCalls: 12, maxCostUsd: 0.5, maxTimeMs: 300000 }),
  })).rejects.toThrow(/budget/);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(state.aiCalls).toBe(1);
});


it.each(["deepseek", "openrouter"] as const)("%s accounts for successful JSON repair usage", async provider => {
  vi.resetModules();
  vi.stubEnv("DEEPSEEK_API_KEY", "fixture");
  vi.stubEnv("OPENROUTER_API_KEY", "fixture");
  let attempts = 0;
  vi.stubGlobal("fetch", vi.fn(async () => {
    attempts++;
    return new Response(JSON.stringify({
      choices: [{ message: { content: attempts === 1 ? "broken json" : '{"value":"repaired"}' } }],
      usage: { prompt_tokens: attempts * 10, completion_tokens: attempts + 1 },
    }));
  }));
  const adapter = provider === "deepseek"
    ? new (await import("../deepseek.js")).DeepSeekAdapter()
    : new (await import("../openrouter.js")).OpenRouterAdapter();
  const result = await adapter.generateObject([{ role: "user", content: "Extract" }], z.object({ value: z.string() }));
  expect(result.data).toEqual({ value: "repaired" });
  expect(result.inputTokens).toBe(30);
  expect(result.outputTokens).toBe(5);
  expect(result.estimatedCost).toBeGreaterThan(0);
});

it.each(["deepseek", "openrouter"] as const)("%s records paid usage even when all JSON parsing fails", async provider => {
  vi.resetModules();
  vi.stubEnv("DEEPSEEK_API_KEY", "fixture");
  vi.stubEnv("OPENROUTER_API_KEY", "fixture");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    choices: [{ message: { content: "broken" } }], usage: { prompt_tokens: 10, completion_tokens: 5 },
  }))));
  const adapter = provider === "deepseek"
    ? new (await import("../deepseek.js")).DeepSeekAdapter()
    : new (await import("../openrouter.js")).OpenRouterAdapter();
  const record = vi.fn();
  await expect(adapter.generateObject([{ role: "user", content: "Extract" }], z.object({ value: z.string() }), { onResponse: record })).rejects.toThrow(/validate AI output/);
  expect(record).toHaveBeenCalledTimes(2);
  for (const [usage] of record.mock.calls) expect(usage.estimatedCost).toBeGreaterThan(0);
});

it("OpenRouter uses provider-reported cost even for a model without a local price entry", async () => {
  vi.resetModules();
  vi.stubEnv("OPENROUTER_API_KEY", "fixture");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    choices: [{ message: { content: "answer" } }], usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.0123 }, model: "vendor/new-model",
  }))));
  const { OpenRouterAdapter } = await import("../openrouter.js");
  const result = await new OpenRouterAdapter().generateText([{ role: "user", content: "Explain" }]);
  expect(result.estimatedCost).toBe(0.0123);
});
