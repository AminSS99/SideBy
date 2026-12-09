import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { COMPARISON_RESULT, seedTestAuth } from "./fixtures";
import { benchmarkTestNames, benchmarkTestSnapshot } from "../src/lib/__tests__/benchmark-fixtures";

const ID = "11111111-2222-4333-8444-555555555555";
const result = {
  ...COMPARISON_RESULT,
  slug: "benchmark-models-fixture", query: "Claude Sonnet 4.5 vs GPT-4.1", context: "AI model benchmarks",
  taxonomy: { ...COMPARISON_RESULT.taxonomy, category: "ai_tool", label: "AI Tools" },
  entities: { a: { ...COMPARISON_RESULT.entities.a, ...benchmarkTestNames.a }, b: { ...COMPARISON_RESULT.entities.b, ...benchmarkTestNames.b } },
  benchmarks: benchmarkTestSnapshot,
};

async function setup(page: Page, snapshot = true) {
  await seedTestAuth(page);
  const report = { ...result, benchmarks: snapshot ? result.benchmarks : undefined };
  await page.route(`**/api/comparisons/${ID}`, route => route.fulfill({ json: { id: ID, status: "completed", progress: 100, activeStep: 8, query: result.query, result: report, visibility: "private", activity: [] } }));
  await page.route(`**/api/comparisons/${ID}/benchmarks`, route => route.fulfill({ json: { comparisonId: ID, ...benchmarkTestSnapshot } }));
  await page.route(`**/api/comparisons/${ID}/related`, route => route.fulfill({ json: { mine: [], public: [], suggestions: [] } }));
  await page.route(`**/api/comparisons/${ID}/votes`, route => route.fulfill({ json: { tally: { total: 0 }, ballots: [], myVote: null, canFinalize: false } }));
  await page.route(`**/api/comparisons/${ID}/activity`, route => route.fulfill({ json: { events: [] } }));
  await page.route(`**/api/comparisons/${ID}/price-history`, route => route.fulfill({ json: { points: [] } }));
  await page.route("**/api/priority-profiles", route => route.fulfill({ json: { profiles: [] } }));
  await page.route("**/api/preferences", route => route.fulfill({ json: { preferences: {} } }));
  await page.route("**/api/notifications**", route => route.fulfill({ json: { unread: 0, notifications: [] } }));
  await page.route("**/api/price-alerts**", route => route.fulfill({ json: { alerts: [] } }));
  await page.route(`**/api/comparisons/${ID}/fact-flags`, route => route.fulfill({ json: { flags: [] } }));
  await page.route(`**/api/comparisons/by-slug/${result.slug}`, route => route.fulfill({ json: { id: ID, query: result.query, result } }));
}

for (const width of [390, 1440]) {
  test.describe(`AI benchmark charts @${width}`, () => {
    test.use({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });

    test("saved measurements switch metric and expose cited table without fetching fresh data", async ({ page }) => {
      await setup(page);
      const requests: string[] = [];
      page.on("request", request => { if (request.url().endsWith("/benchmarks")) requests.push(request.url()); });
      await page.goto(`/app/comparisons/${ID}`);
      const panel = page.locator("#ai-benchmarks");
      await expect(panel.getByRole("heading", { name: "AI benchmark lab" })).toBeVisible();
      await panel.scrollIntoViewIfNeeded();
      expect((await panel.getByRole("combobox").boundingBox())!.width).toBeGreaterThan(200);
      await expect(panel.getByRole("figure")).toHaveAccessibleName(/72 %.*65 %/);
      const value = await panel.getByRole("combobox").locator("option").filter({ hasText: "Test latency" }).getAttribute("value");
      await panel.getByRole("combobox").selectOption(value!);
      await expect(panel.getByText("Lower is better", { exact: true })).toBeVisible();
      await expect(panel.getByRole("figure")).toHaveAccessibleName(/0 seconds.*1.25 seconds/);
      await expect.poll(() => panel.locator("figure svg").first().locator("rect").nth(1).evaluate(element => (element as SVGRectElement).getBBox().width)).toBe(0);
      await expect(panel.getByText("Claude Sonnet 4.5 leads on this metric")).toBeVisible();
      if (process.env.STUDIO_SHOTS) await panel.screenshot({ path: `${process.env.STUDIO_SHOTS}/benchmarks-chart-${width}.png` });
      await panel.getByRole("button", { name: /All measurements/ }).click();
      await expect(panel.getByRole("table")).toBeVisible();
      await expect(panel.getByRole("row")).toHaveCount(5);
      await expect(panel.getByRole("link", { name: "Vals AI" }).first()).toHaveAttribute("href", "https://www.vals.ai/benchmarks/vals_index");
      const violations = await new AxeBuilder({ page }).include("#ai-benchmarks").analyze();
      expect(violations.violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      expect(requests).toHaveLength(0);
      if (process.env.STUDIO_SHOTS) await panel.screenshot({ path: `${process.env.STUDIO_SHOTS}/benchmarks-table-${width}.png` });
    });

    test("older reports load the authorized benchmark endpoint", async ({ page }) => {
      await setup(page, false);
      const request = page.waitForRequest(`**/api/comparisons/${ID}/benchmarks`);
      await page.goto(`/app/comparisons/${ID}`);
      await request;
      await expect(page.locator("#ai-benchmarks").getByRole("figure")).toBeVisible();
      await expect(page.locator("#ai-benchmarks").getByText("Latest available provider snapshot")).toBeVisible();
    });

    test("published reports render saved benchmarks", async ({ page }) => {
      await setup(page);
      await page.goto(`/compare/${result.slug}`);
      const panel = page.locator("#ai-benchmarks");
      await expect(panel.getByRole("figure")).toHaveAccessibleName(/72 %.*65 %/);
      await expect(panel.getByText("Measurements saved with this report")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    });
  });
}
