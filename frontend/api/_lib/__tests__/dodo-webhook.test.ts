import { describe, it, expect } from "vitest";
import { resolveDodoWebhookPlan, shouldAlertOnPastDue } from "../../_routes/webhooks/dodo.js";
import { LIVE_DODO_PRODUCT_IDS } from "../../../src/lib/snapsolve-plans.js";

describe("shouldAlertOnPastDue", () => {
  it("alerts on a genuine transition into past_due from active", () => {
    expect(shouldAlertOnPastDue("active", "past_due")).toBe(true);
  });

  it("alerts on a genuine transition into past_due from null (first event)", () => {
    expect(shouldAlertOnPastDue(null, "past_due")).toBe(true);
  });

  it("alerts on a genuine transition into past_due from trialing", () => {
    expect(shouldAlertOnPastDue("trialing", "past_due")).toBe(true);
  });

  it("does NOT alert when the subscription is already past_due (duplicate/retry)", () => {
    expect(shouldAlertOnPastDue("past_due", "past_due")).toBe(false);
  });

  it("does NOT alert when transitioning out of past_due to active", () => {
    expect(shouldAlertOnPastDue("past_due", "active")).toBe(false);
  });

  it("does NOT alert for non-past_due states", () => {
    expect(shouldAlertOnPastDue("active", "active")).toBe(false);
    expect(shouldAlertOnPastDue(null, "active")).toBe(false);
    expect(shouldAlertOnPastDue("past_due", "canceled")).toBe(false);
  });

  it("does NOT alert for an unknown/empty previous status moving to a healthy state", () => {
    expect(shouldAlertOnPastDue(undefined, "active")).toBe(false);
  });
});

describe("resolveDodoWebhookPlan", () => {
  it("maps live SnapSolve Core product IDs to canonical tiers", () => {
    expect(resolveDodoWebhookPlan(LIVE_DODO_PRODUCT_IDS.pulse)).toBe("pulse");
    expect(resolveDodoWebhookPlan(LIVE_DODO_PRODUCT_IDS.core)).toBe("core");
    expect(resolveDodoWebhookPlan(LIVE_DODO_PRODUCT_IDS.orbit)).toBe("orbit");
  });

  it("supports canonical env overrides for staging/sandbox product IDs", () => {
    const env = {
      DODO_PULSE_PRODUCT_ID: "pdt_stage_pulse",
      DODO_CORE_PRODUCT_ID: "pdt_stage_core",
      DODO_ORBIT_PRODUCT_ID: "pdt_stage_orbit",
    };
    expect(resolveDodoWebhookPlan("pdt_stage_pulse", env)).toBe("pulse");
    expect(resolveDodoWebhookPlan("pdt_stage_core", env)).toBe("core");
    expect(resolveDodoWebhookPlan("pdt_stage_orbit", env)).toBe("orbit");
  });

  it("fails closed on unknown, missing, or legacy product IDs", () => {
    const legacyEnv = {
      DODO_PRO_PRODUCT_ID: "legacy-pro-id",
      DODO_TEAM_PRODUCT_ID: "legacy-team-id",
      DODO_ENTERPRISE_PRODUCT_ID: "legacy-ent-id",
    };
    expect(resolveDodoWebhookPlan(null, legacyEnv)).toBeNull();
    expect(resolveDodoWebhookPlan(undefined, legacyEnv)).toBeNull();
    expect(resolveDodoWebhookPlan("unknown", legacyEnv)).toBeNull();
    expect(resolveDodoWebhookPlan("pdt_random_attacker", legacyEnv)).toBeNull();
    expect(resolveDodoWebhookPlan("legacy-pro-id", legacyEnv)).toBeNull();
    expect(resolveDodoWebhookPlan("legacy-team-id", legacyEnv)).toBeNull();
    expect(resolveDodoWebhookPlan("legacy-ent-id", legacyEnv)).toBeNull();
  });
});
