import { configuredQuota } from "./plan-limits.js";

/** Invalid deployment settings must never turn paid-work limits into NaN/Infinity. */
export function getJobLimits() {
  const cost = Number(process.env.MAX_JOB_COST_USD ?? "0.50");
  return {
    maxCostUsd: Number.isFinite(cost) && cost >= 0 ? cost : 0.5,
    maxTimeMs: configuredQuota("MAX_JOB_TIME_MS", 300_000),
    maxSearchCalls: configuredQuota("MAX_SEARCH_CALLS", 12),
    maxAiCalls: configuredQuota("MAX_AI_CALLS", 10),
  };
}

export class JobBudgetExceededError extends Error {}

/**
 * The requester stopped the run. It shares the budget error's handling: no
 * fallback swallows it and nothing retries it.
 */
export class JobCancelledError extends JobBudgetExceededError {}

/** Reserve before dispatch so concurrent work cannot overshoot the call count. */
export function reserveJobCall(state: { totalCost: number; startTime: number; searchCalls: number; aiCalls: number }, kind: "search" | "ai", limits = getJobLimits()): void {
  if (state.totalCost >= limits.maxCostUsd || Date.now() - state.startTime >= limits.maxTimeMs) {
    throw new JobBudgetExceededError("Job cost or time budget exhausted.");
  }
  const key = kind === "search" ? "searchCalls" : "aiCalls";
  const maximum = kind === "search" ? limits.maxSearchCalls : limits.maxAiCalls;
  if (state[key] >= maximum) throw new JobBudgetExceededError(`${kind} call budget exhausted.`);
  state[key]++;
}

export type JobBudgetState = {
  totalCost: number;
  startTime: number;
  searchCalls: number;
  aiCalls: number;
};

/** Automatic retries inherit the original budget, even on another worker. */
export function restoreJobBudget(saved: unknown, retrying: boolean, now = Date.now()): JobBudgetState {
  if (!retrying) return { totalCost: 0, startTime: now, searchCalls: 0, aiCalls: 0 };
  if (!saved || typeof saved !== "object") throw new JobBudgetExceededError("Previous attempt budget is unavailable; start a new comparison.");
  const state = saved as Partial<JobBudgetState>;
  if (typeof state.totalCost !== "number" || !Number.isFinite(state.totalCost) || state.totalCost < 0 ||
      typeof state.startTime !== "number" || !Number.isFinite(state.startTime) || state.startTime <= 0 || state.startTime > now ||
      !Number.isSafeInteger(state.searchCalls) || state.searchCalls! < 0 ||
      !Number.isSafeInteger(state.aiCalls) || state.aiCalls! < 0) {
    throw new JobBudgetExceededError("Previous attempt budget is invalid; start a new comparison.");
  }
  return { totalCost: state.totalCost, startTime: state.startTime, searchCalls: state.searchCalls!, aiCalls: state.aiCalls! };
}

/** Serialize checkpoints so fan-out cannot overwrite a newer count with an older one. */
export function createBudgetCheckpoint(state: JobBudgetState, save: (snapshot: JobBudgetState) => Promise<void>): () => Promise<void> {
  let tail = Promise.resolve();
  return () => {
    const next = tail.then(() => save({ ...state }));
    tail = next.catch(() => {});
    return next;
  };
}
