import { describe, expect, it } from "vitest";
import {
  PLAN_ENTITLEMENTS,
  SNAPSOLVE_BILLING_BASE_URL,
  buildSnapSolveBillingUrl,
  buildSnapSolveCancelUrl,
  formatPlanPrice,
} from "./snapsolve-plans";
import { PRICING_TIERS } from "./marketing-schema";
import { en } from "../i18n/locales/en";
import { az } from "../i18n/locales/az";
import { ru } from "../i18n/locales/ru";

describe("SnapSolve plans, Orbit $39.99, URL allowlist, and billing policy copy", () => {
  it("aligns Orbit priceMonthly and priceLabel to 39.99 and formats decimals safely", () => {
    expect(PLAN_ENTITLEMENTS.orbit.priceMonthly).toBe(39.99);
    expect(PLAN_ENTITLEMENTS.orbit.priceLabel).toBe("$39.99");
    expect(formatPlanPrice(0)).toBe("0");
    expect(formatPlanPrice(9)).toBe("9");
    expect(formatPlanPrice(19)).toBe("19");
    expect(formatPlanPrice(39.99)).toBe("39.99");
    expect(formatPlanPrice(Number.NaN)).toBe("0");
    expect(formatPlanPrice(Number.POSITIVE_INFINITY)).toBe("0");
  });

  it("links Pulse, Core, and Orbit to SnapSolve Cockpit checkout (never /contact)", () => {
    for (const id of ["pulse", "core", "orbit"] as const) {
      const tier = PRICING_TIERS.find((t) => t.id === id);
      expect(tier, id).toBeDefined();
      expect(tier?.external, id).toBe(true);
      expect(tier?.href, id).toBe(`${SNAPSOLVE_BILLING_BASE_URL}?from=sideby&plan=${id}`);
    }
    expect(PRICING_TIERS.find((t) => t.id === "orbit")?.price).toBe("$39.99");
  });

  it("enforces https, no userinfo, and allowed SnapSolve hostnames on billing and cancel URLs", () => {
    const disallowed = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "http://snapsolve.ink/cockpit/#/subscription",
      "https://evil.example/cockpit/#/subscription",
      "https://snapsolve.ink.evil.example/cockpit/#/subscription",
      "https://attacker@snapsolve.ink/cockpit/#/subscription",
      "not-a-valid-url",
    ];

    for (const baseUrl of disallowed) {
      expect(buildSnapSolveBillingUrl("orbit", { baseUrl, workspaceId: "ws_1" }), baseUrl).toBe(
        `${SNAPSOLVE_BILLING_BASE_URL}?from=sideby&plan=orbit&workspace=ws_1`,
      );
      expect(buildSnapSolveCancelUrl({ baseUrl, workspaceId: "ws_1" }), baseUrl).toBe(
        `${SNAPSOLVE_BILLING_BASE_URL}?from=sideby&action=cancel&workspace=ws_1`,
      );
    }

    expect(buildSnapSolveCancelUrl()).toBe(
      `${SNAPSOLVE_BILLING_BASE_URL}?from=sideby&action=cancel`,
    );

    expect(
      buildSnapSolveBillingUrl("pulse", { baseUrl: "https://www.snapsolve.ink/cockpit/#/subscription" }),
    ).toBe("https://www.snapsolve.ink/cockpit/#/subscription?from=sideby&plan=pulse");
    expect(
      buildSnapSolveCancelUrl({ baseUrl: "https://www.snapsolve.ink/cockpit/#/subscription" }),
    ).toBe("https://www.snapsolve.ink/cockpit/#/subscription?from=sideby&action=cancel");
  });

  it("unlocks Orbit and includes strict No Refund Policy copy across EN, AZ, and RU", () => {
    for (const dict of [en, az, ru]) {
      expect(dict["pricing.orbit.status"]).not.toMatch(/Future tier|Gələcək plan|Будущий тариф/i);
      expect(dict["pricing.orbit.cta"]).not.toMatch(/Not available|mövcud deyil|недоступно/i);
      expect(dict["pricing.orbit.terms"]).toContain("39.99");
      expect(dict["billing.policy.headline"]).toBeTruthy();
      expect(dict["billing.policy.cancelNote"]).toBeTruthy();
    }

    expect(en["pricing.pulse.terms"]).toContain("strict No Refund Policy");
    expect(en["pricing.core.terms"]).toContain("strict No Refund Policy");
    expect(en["pricing.orbit.terms"]).toContain("strict No Refund Policy");
    expect(en["pricing.faq.a3"]).toMatch(/^Three\./);
    expect(en["pricing.faq.a3"]).toContain("$39.99");
    expect(en["pricing.faq.a4"]).toContain("strict No Refund Policy");
    expect(en["pricing.faq.a4"]).toContain("confirmation email");
  });
});
