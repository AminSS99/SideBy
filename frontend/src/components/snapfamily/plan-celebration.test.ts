// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimPlanCelebration } from "./plan-celebration";

describe("claimPlanCelebration", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("celebrates a move from Flow to a paid plan once", () => {
    expect(claimPlanCelebration("u1", "flow")).toBe(false);
    expect(claimPlanCelebration("u1", "pulse")).toBe(true);
    expect(claimPlanCelebration("u1", "pulse")).toBe(false);
    expect(claimPlanCelebration("u1", "pulse", true)).toBe(false);
  });

  it("stays silent for a subscriber it has never seen, and for another user", () => {
    expect(claimPlanCelebration("u1", "core")).toBe(false);
    claimPlanCelebration("u1", "flow");
    expect(claimPlanCelebration("u2", "pulse")).toBe(false);
  });

  it("does not greet a known subscriber after an outage reported Flow", () => {
    claimPlanCelebration("u1", "core");
    claimPlanCelebration("u1", "flow");
    expect(claimPlanCelebration("u1", "core")).toBe(false);
  });

  it("celebrates a checkout return without a baseline, and a later higher plan", () => {
    expect(claimPlanCelebration("u1", "pulse", true)).toBe(true);
    expect(claimPlanCelebration("u1", "core")).toBe(false);
    expect(claimPlanCelebration("u1", "orbit", true)).toBe(true);
  });

  it("does not repeat a plan after cancelling and coming back", () => {
    claimPlanCelebration("u1", "pulse", true);
    claimPlanCelebration("u1", "flow");
    expect(claimPlanCelebration("u1", "pulse")).toBe(false);
  });

  it("never celebrates Flow, unknown plans or a checkout that did not finish", () => {
    expect(claimPlanCelebration("u1", "flow", true)).toBe(false);
    expect(claimPlanCelebration("u1", "platinum", true)).toBe(false);
  });

  it("survives a damaged record and blocked storage", () => {
    window.localStorage.setItem("snapfamily:plan-seen:v1:u1", "{oops");
    expect(claimPlanCelebration("u1", "pulse")).toBe(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(claimPlanCelebration("u1", "pulse")).toBe(false);
    expect(claimPlanCelebration("u1", "pulse", true)).toBe(true);
  });
});
