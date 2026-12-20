import { describe, it, expect } from "vitest";
import { normalizeStatus, resolveDodoWebhookPlan, shouldAlertOnPastDue } from "../../_routes/webhooks/dodo.js";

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

describe("normalizeStatus", () => {
  it("fails closed to canceled for unrecognized, empty, or pending statuses", () => {
    expect(normalizeStatus("active")).toBe("active");
    expect(normalizeStatus("trialing")).toBe("trialing");
    expect(normalizeStatus("on_hold")).toBe("past_due");
    expect(normalizeStatus("paused")).toBe("paused");
    expect(normalizeStatus("cancelled")).toBe("canceled");
    expect(normalizeStatus("pending")).toBe("canceled");
    expect(normalizeStatus("mystery_state")).toBe("canceled");
    expect(normalizeStatus(undefined)).toBe("canceled");
    expect(normalizeStatus("")).toBe("canceled");
  });
});

describe("resolveDodoWebhookPlan", () => {
  it("fails closed when env product IDs are unset (no hardcoded fallback)", () => {
    expect(resolveDodoWebhookPlan("pdt_0Nrzf6obybKr33FbatC7E", {})).toBeNull();
    expect(resolveDodoWebhookPlan("pdt_0Nrzf73Gpe7AI1SIhwero", {})).toBeNull();
    expect(resolveDodoWebhookPlan("pdt_0NfcicJrWuxt3UI16T5Yk", {})).toBeNull();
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
