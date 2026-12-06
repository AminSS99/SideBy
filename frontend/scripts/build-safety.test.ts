import { describe, expect, it } from "vitest";
import { assertSafeDeploymentBuild } from "./build-safety";

describe("deployment build safety", () => {
  it("blocks hosted production and preview builds with browser test auth enabled", () => {
    for (const VERCEL_ENV of ["production", "preview"]) {
      expect(() => assertSafeDeploymentBuild("build", { VERCEL: "1", VERCEL_ENV, VITE_ENABLE_TEST_AUTH: "true" })).toThrow("VITE_ENABLE_TEST_AUTH");
    }
  });
  it("allows hosted builds with test auth disabled", () => {
    expect(() => assertSafeDeploymentBuild("build", { VERCEL: "1" })).not.toThrow();
    expect(() => assertSafeDeploymentBuild("build", { VERCEL: "1", VITE_ENABLE_TEST_AUTH: "false" })).not.toThrow();
  });
  it("preserves local fixture builds and development", () => {
    expect(() => assertSafeDeploymentBuild("build", { CI: "true", VITE_ENABLE_TEST_AUTH: "true" })).not.toThrow();
    expect(() => assertSafeDeploymentBuild("serve", { VERCEL: "1", VITE_ENABLE_TEST_AUTH: "true" })).not.toThrow();
  });
});
