import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { seedEssentialConsent, seedTestAuth, WORKSPACE_JSON, usageJson, comparisonJobCompletedResponse } from "./fixtures";

test.describe("SideBy Accessibility (a11y) Tests", () => {
  // Existing low-contrast muted copy remains outside these checks; enforce other
  // WCAG rules instead of accepting any violations array.
  test("1. Landing page has no structural accessibility violations and supports keyboard navigation", async ({ page }) => {
    await seedEssentialConsent(page);
    await page.goto("/");
    await page.waitForSelector("h1");
    // Wait for GSAP transitions to finish to settle opacity for color-contrast verification
    await page.waitForTimeout(1500);

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .disableRules(["color-contrast"])
      .analyze();

    expect(accessibilityScanResults.violations).toEqual([]);

    // Keyboard navigation validation:
    // Focus should be tab-navigable to the main comparison input
    const input = page.locator("#hero-comparison-input");
    await page.keyboard.press("Tab");
    // Header links and the cookie-consent controls can precede the main input.
    const maxTabStops = await page.locator('a[href], button, input, select, textarea, [tabindex="0"]').count() + 1;
    for (let i = 0; i < maxTabStops; i++) {
      const activeElementId = await page.evaluate(() => document.activeElement?.id);
      if (activeElementId === "hero-comparison-input") {
        break;
      }
      await page.keyboard.press("Tab");
    }
    await expect(input).toBeFocused();
  });

  test("2. Sign-in page has no structural accessibility violations", async ({ page }) => {
    await page.goto("/auth/sign-in");
    await page.waitForSelector("#test-auth-btn");
    // Settle transitions
    await page.waitForTimeout(1500);

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .disableRules(["color-contrast"])
      .analyze();

    expect(accessibilityScanResults.violations).toEqual([]);
  });

  test("3. App Billing page has no structural accessibility violations", async ({ page }) => {
    await seedTestAuth(page);
    await page.route("**/api/workspaces", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(WORKSPACE_JSON) }),
    );
    await page.route("**/api/usage", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(usageJson("free")) }),
    );

    await page.goto("/app/billing");
    await page.waitForSelector("a:has-text('Open SnapSolve Plans')");
    // Settle transitions
    await page.waitForTimeout(1500);

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .disableRules(["color-contrast"])
      .analyze();

    expect(accessibilityScanResults.violations).toEqual([]);
  });
});


test.describe("Core app accessibility", () => {
  test.use({ serviceWorkers: "block", contextOptions: { reducedMotion: "reduce" } });

  for (const route of ["/app", "/app/comparisons", "/app/settings", "/app/comparisons/cmp_12345"]) {
    test(`${route} has no structural WCAG violations`, async ({ page }, testInfo) => {
      await seedTestAuth(page);
      await page.route("**/api/comparisons/cmp_12345", (route) => route.fulfill({ json: comparisonJobCompletedResponse() }));
      await page.goto(route);
      await expect(page.locator("main h1").first()).toBeVisible();
      if (route === "/app/settings") await expect(page.getByLabel("Workspace Name", { exact: true })).toHaveValue("Test Workspace");
      if (route.endsWith("cmp_12345")) await expect(page.getByRole("heading", { name: "Supabase vs Firebase" })).toBeVisible();
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(result.violations).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath("core-flow.png"), fullPage: true });
    });
  }

  test("settings labels focus inputs and visibility selection exposes its state", async ({ page }) => {
    await seedTestAuth(page);
    await page.route("**/api/settings**", (route) => route.fulfill({ json: { userSettings: { preferences: {} }, workspaceSettings: { defaultVisibility: "private" } } }));
    await page.goto("/app/settings");
    await page.getByText("Workspace Name", { exact: true }).click();
    await expect(page.getByLabel("Workspace Name", { exact: true })).toBeFocused();
    await page.getByText("URL Slug", { exact: true }).click();
    await expect(page.getByLabel("URL Slug", { exact: true })).toBeFocused();
    await page.goto("/app/settings?tab=preferences");
    const privateButton = page.getByRole("button", { name: /private by default/i });
    const publicButton = page.getByRole("button", { name: /public by default/i });
    await expect(privateButton).toHaveAttribute("aria-pressed", "true");
    await publicButton.focus();
    await page.keyboard.press("Space");
    await expect(publicButton).toHaveAttribute("aria-pressed", "true");
    await expect(privateButton).toHaveAttribute("aria-pressed", "false");
  });
});


test("comparison decision options support native radio keyboard navigation", async ({ page }) => {
  await seedTestAuth(page);
  await page.route("**/api/comparisons/cmp_receipt", route => route.fulfill({ json: comparisonJobCompletedResponse("cmp_receipt") }));
  await page.goto("/app/comparisons/cmp_receipt");
  const group = page.getByRole("radiogroup", { name: "Which option do you choose" });
  const first = group.getByRole("radio", { name: "Supabase", exact: true });
  const second = group.getByRole("radio", { name: "Firebase", exact: true });
  await first.focus();
  await page.keyboard.press("ArrowRight");
  await expect(second).toBeFocused();
  await expect(second).toBeChecked();
  await expect(first).not.toBeChecked();
});
