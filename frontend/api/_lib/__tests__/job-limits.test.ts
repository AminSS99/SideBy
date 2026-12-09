import { afterEach, describe, expect, it, vi } from "vitest";
import { getJobLimits } from "../job-limits.js";

const defaults = { maxCostUsd: 0.5, maxTimeMs: 300_000, maxSearchCalls: 12, maxAiCalls: 10 };
const keys = ["MAX_JOB_COST_USD", "MAX_JOB_TIME_MS", "MAX_SEARCH_CALLS", "MAX_AI_CALLS"];
afterEach(() => vi.unstubAllEnvs());

describe("paid research guardrail settings", () => {
  it.each(["NaN", "Infinity", "-1", "invalid"])("retains limits for malformed settings: %s", (value) => {
    for (const key of keys) vi.stubEnv(key, value);
    expect(getJobLimits()).toEqual(defaults);
  });

  it("rejects fractional call and time limits while allowing fractional dollars", () => {
    for (const key of keys) vi.stubEnv(key, "1.5");
    expect(getJobLimits()).toEqual({ ...defaults, maxCostUsd: 1.5 });
  });

  it("preserves explicitly configured zero limits", () => {
    for (const key of keys) vi.stubEnv(key, "0");
    expect(getJobLimits()).toEqual({ maxCostUsd: 0, maxTimeMs: 0, maxSearchCalls: 0, maxAiCalls: 0 });
  });
});

describe("request admission", () => {
  it("reserves the final slot synchronously and refuses the next request", async () => {
    const { reserveJobCall } = await import("../job-limits.js");
    const state = { totalCost: 0, startTime: Date.now(), aiCalls: 0, searchCalls: 0 };
    reserveJobCall(state, "ai", { ...defaults, maxAiCalls: 1 });
    expect(state.aiCalls).toBe(1);
    expect(() => reserveJobCall(state, "ai", { ...defaults, maxAiCalls: 1 })).toThrow(/budget/);
    expect(state.aiCalls).toBe(1);
  });
  it("blocks work at zero call, time, or cost budgets", async () => {
    const { reserveJobCall } = await import("../job-limits.js");
    for (const limits of [{ ...defaults, maxAiCalls: 0 }, { ...defaults, maxTimeMs: 0 }, { ...defaults, maxCostUsd: 0 }]) {
      const state = { totalCost: 0, startTime: Date.now(), aiCalls: 0, searchCalls: 0 };
      expect(() => reserveJobCall(state, "ai", limits)).toThrow(/budget/);
      expect(state.aiCalls).toBe(0);
    }
  });
});

describe("retry budget checkpoints", () => {
  it("a new worker inherits spent calls, dollars, and the original clock", async () => {
    const { restoreJobBudget, reserveJobCall } = await import("../job-limits.js");
    const now = Date.now();
    const restored = restoreJobBudget({ totalCost: 0.1, startTime: now - 1000, searchCalls: 7, aiCalls: 10 }, true, now);
    expect(restored.startTime).toBe(now - 1000);
    expect(restored.totalCost).toBe(0.1);
    expect(() => reserveJobCall(restored, "ai", defaults)).toThrow(/budget/);
    expect(restoreJobBudget(restored, false, now)).toMatchObject({ totalCost: 0, startTime: now, searchCalls: 0, aiCalls: 0 });
  });
  it.each([null, {}, { totalCost: 0, startTime: 10, searchCalls: -1, aiCalls: 0 }])("does not grant fresh retry allowances from a missing or invalid checkpoint: %j", async saved => {
    const { restoreJobBudget } = await import("../job-limits.js");
    expect(() => restoreJobBudget(saved, true)).toThrow(/Previous attempt budget/);
  });
  it("serializes concurrent checkpoints so the last saved count cannot go backwards", async () => {
    const { createBudgetCheckpoint } = await import("../job-limits.js");
    const state = { totalCost: 0, startTime: Date.now(), searchCalls: 0, aiCalls: 0 };
    const saved: number[] = [];
    let release: () => void = () => {};
    const checkpoint = createBudgetCheckpoint(state, async snapshot => {
      if (saved.length === 0) await new Promise<void>(resolve => { release = resolve; });
      saved.push(snapshot.aiCalls);
    });
    state.aiCalls = 1;
    const first = checkpoint();
    await Promise.resolve();
    state.aiCalls = 2;
    const second = checkpoint();
    release();
    await Promise.all([first, second]);
    expect(saved).toEqual([1, 2]);
  });
  it("recovers after a transient save failure so subsequent checkpoints still run", async () => {
    const { createBudgetCheckpoint } = await import("../job-limits.js");
    const state = { totalCost: 0, startTime: Date.now(), searchCalls: 0, aiCalls: 0 };
    const saved: number[] = [];
    let attempt = 0;
    const checkpoint = createBudgetCheckpoint(state, async snapshot => {
      attempt += 1;
      if (attempt === 1) throw new Error("transient DB outage");
      saved.push(snapshot.aiCalls);
    });
    state.aiCalls = 1;
    await expect(checkpoint()).rejects.toThrow("transient DB outage");
    state.aiCalls = 2;
    await checkpoint();
    expect(saved).toEqual([2]);
  });
});
