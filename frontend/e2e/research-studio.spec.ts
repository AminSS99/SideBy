import { test, expect, type Page, type Route } from "@playwright/test";
import { DEVICE_COMPARISON_RESULT, seedTestAuth } from "./fixtures";

/**
 * Research Studio + research-workspace pages, against mocked APIs.
 * Screenshots land in $STUDIO_SHOTS when set (manual visual QA).
 */
const CMP_ID = "11111111-2222-4333-8444-555555555555";
const SHOTS = process.env.STUDIO_SHOTS;

const RESULT = {
  ...DEVICE_COMPARISON_RESULT,
  categories: [
    ...DEVICE_COMPARISON_RESULT.categories,
    {
      name: "Price",
      winner: "b",
      verdict: "Pixel is cheaper at launch.",
      facts: [
        { entity: "a", label: "Launch price", value: "$999", source: "Apple", sourceUrl: "https://apple.com/iphone-16-pro/specs", sourceTitle: "iPhone 16 Pro Tech Specs", confidence: 0.9, freshness: "Fresh" },
        { entity: "b", label: "Launch price", value: "$999", source: "Google", sourceUrl: "https://store.google.com/pixel_9_pro/specs", sourceTitle: "Pixel 9 Pro Tech Specs", confidence: 0.9, freshness: "Fresh" },
      ],
    },
    {
      name: "Build",
      winner: "a",
      verdict: "iPhone is lighter.",
      facts: [
        { entity: "a", label: "Weight", value: "199 g", source: "Apple", sourceUrl: "https://apple.com/iphone-16-pro/specs", sourceTitle: "iPhone 16 Pro Tech Specs", confidence: 0.95, freshness: "Fresh" },
        { entity: "b", label: "Weight", value: "221 g", source: "GSMArena", sourceUrl: "https://www.gsmarena.com/google_pixel_9_pro", sourceTitle: "GSMArena Pixel 9 Pro", confidence: 0.85, freshness: "Fresh" },
      ],
    },
  ],
};

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function mockStudio(page: Page) {
  await page.route(`**/api/comparisons/${CMP_ID}`, (route) =>
    json(route, { id: CMP_ID, status: "completed", progress: 100, activeStep: 8, query: RESULT.query, result: RESULT, visibility: "private", activity: [] }),
  );
  await page.route(`**/api/comparisons/${CMP_ID}/votes**`, (route) =>
    json(route, {
      tally: { a: 2, b: 1, abstain: 0, total: 3, leader: "a" },
      ballots: [
        { isMine: true, name: null, choice: "a", rationale: "Lighter", updatedAt: "2026-11-30T10:00:00.000Z" },
        { isMine: false, name: "Sam", choice: "a", rationale: null, updatedAt: "2026-11-30T10:00:00.000Z" },
        { isMine: false, name: "Kai", choice: "b", rationale: "Brighter screen", updatedAt: "2026-11-30T10:00:00.000Z" },
      ],
      myVote: "a",
      canFinalize: true,
    }),
  );
  await page.route(`**/api/comparisons/${CMP_ID}/activity**`, (route) =>
    json(route, { events: [{ id: "e1", type: "vote", actor: "Sam", isMine: false, summary: "voted for iPhone 16 Pro", at: "2026-11-30T10:00:00.000Z" }] }),
  );
  await page.route(`**/api/comparisons/${CMP_ID}/related**`, (route) =>
    json(route, { mine: [{ id: "22222222-2222-4333-8444-555555555555", slug: "x", query: "iPhone 16 Pro vs Galaxy S24", entityA: "iPhone 16 Pro", entityB: "Galaxy S24", samePair: false, updatedAt: "2026-11-01T00:00:00.000Z" }], public: [] }),
  );
  await page.route(`**/api/comparisons/${CMP_ID}/price-history**`, (route) => json(route, { points: [] }));
  await page.route(`**/api/comparisons/${CMP_ID}/fact-flags**`, (route) => json(route, { flags: [] }));
  await page.route("**/api/price-alerts**", (route) => json(route, { alerts: [] }));
  await page.route("**/api/priority-profiles**", (route) =>
    json(route, { profiles: [{ id: "p1", name: "Battery first", description: null, weights: { battery: 9, price: 4 }, mustHaves: ["USB-C"], budget: null, isDefault: false, updatedAt: "2026-11-01T00:00:00.000Z" }] }),
  );
  await page.route("**/api/preferences**", (route) =>
    json(route, { preferences: { currency: "USD", persona: "general", units: "metric", tcoYears: 3, seats: 1, showTransparencyLabels: true, autoCheckPriceAlerts: true } }),
  );
  await page.route("**/api/notifications**", (route) =>
    json(route, { unread: 1, notifications: [{ id: "n1", kind: "price_alert", title: "Pixel 9 Pro dropped below $900", body: "Cited price is now $899.", link: `/app/comparisons/${CMP_ID}`, read: false, createdAt: new Date().toISOString() }] }),
  );
  await page.route("**/api/collections**", (route) =>
    json(route, { collections: [{ id: "c1", name: "Phones 2026", description: "Flagships shortlist", color: "amber", isPublic: true, shareSlug: "abcd2345efgh", itemCount: 3, containsComparison: true, createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z" }] }),
  );
  await page.route("**/api/comparison-templates**", (route) => json(route, { mine: [], shared: [] }));
  await page.route("**/api/library**", (route) =>
    json(route, {
      items: [
        { id: CMP_ID, query: RESULT.query, slug: "s", status: "completed", visibility: "private", isFavorited: true, category: "consumer_electronics", sourceCount: 6, factsCount: 8, confidence: 0.88, cost: 0.03, entityA: "iPhone 16 Pro", entityB: "Pixel 9 Pro", bestOverall: "iPhone 16 Pro", createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z" },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
      pages: 1,
      facets: { categories: [{ key: "consumer_electronics", count: 1 }], statuses: [{ key: "completed", count: 1 }] },
    }),
  );
  await page.route("**/api/ai-ledger**", (route) =>
    json(route, {
      days: 30,
      daily: Array.from({ length: 30 }, (_, index) => ({ day: `2026-11-${String(index + 1).padStart(2, "0")}`, cost: index % 4 === 0 ? 0 : 0.01 + (index % 5) * 0.008, tokens: 4000, comparisons: index % 3 })),
      categories: [{ category: "consumer_electronics", cost: 0.21, comparisons: 9 }, { category: "software", cost: 0.12, comparisons: 5 }],
      top: [{ id: CMP_ID, query: RESULT.query, status: "completed", cost: 0.041, tokensIn: 3800, tokensOut: 1600, searches: 8, createdAt: "2026-11-01T00:00:00.000Z" }],
      totals: { cost: 0.33, tokensIn: 52000, tokensOut: 21000, searches: 120, comparisons: 14, reused: 2, averageCost: 0.024 },
    }),
  );
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

for (const width of [390, 1440]) {
  test.describe(`research studio @${width}`, () => {
    test.use({ viewport: { width, height: width < 600 ? 844 : 900 } });

    test.beforeEach(async ({ page }) => {
      await seedTestAuth(page);
      await mockStudio(page);
    });

    test("studio tabs render labelled, cited analysis", async ({ page }) => {
      await page.goto(`/app/comparisons/${CMP_ID}`);
      if (width < 1024) await page.getByRole("tab", { name: /Matrix|Intelligence/i }).first().click();
      const studio = page.locator("#research-studio");
      await studio.scrollIntoViewIfNeeded();
      await expect(studio.getByRole("heading", { name: "Decide with evidence" })).toBeVisible();
      await expect(studio.getByText("Best fit for your priorities")).toBeVisible();
      if (SHOTS) {
        await page.waitForTimeout(900);
        await studio.screenshot({ path: `${SHOTS}/studio-fit-${width}.png` });
      }

      await studio.getByRole("tab", { name: "Specs" }).click();
      await expect(studio.getByRole("rowheader", { name: /Weight/ })).toBeVisible();
      if (SHOTS) {
        await page.waitForTimeout(900);
        await studio.screenshot({ path: `${SHOTS}/studio-specs-${width}.png` });
      }

      await studio.getByRole("tab", { name: "Price & value" }).click();
      await expect(studio.getByText("Total cost of ownership")).toBeVisible();
      if (SHOTS) {
        await page.waitForTimeout(900);
        await studio.screenshot({ path: `${SHOTS}/studio-value-${width}.png` });
      }

      await studio.getByRole("tab", { name: "Trust" }).click();
      await expect(studio.getByText("Transparency ledger")).toBeVisible();
      if (SHOTS) {
        await page.waitForTimeout(1300);
        await studio.screenshot({ path: `${SHOTS}/studio-trust-${width}.png` });
      }
      await noHorizontalScroll(page);
    });

    test("mixed seat and flat subscription prices remain non-comparable", async ({ page }) => {
      const mixed = {
        ...RESULT,
        categories: [{
          name: "Pricing",
          winner: "tie",
          verdict: "",
          facts: [
            { entity: "a", label: "Entry price", value: "$10 per user per month", sourceUrl: "https://seat.example/pricing", confidence: 0.9 },
            { entity: "b", label: "Entry price", value: "$30 per month", sourceUrl: "https://flat.example/pricing", confidence: 0.9 },
          ],
        }],
      };
      await page.route(`**/api/comparisons/${CMP_ID}`, route => json(route, {
        id: CMP_ID, status: "completed", query: mixed.query, result: mixed, visibility: "private", activity: [],
      }));
      await page.goto(`/app/comparisons/${CMP_ID}`);
      if (width < 1024) await page.getByRole("tab", { name: /Matrix|Intelligence/i }).first().click();
      const studio = page.locator("#research-studio");
      await studio.getByRole("tab", { name: "Price & value" }).click();
      const warning = studio.getByText("Per-seat and flat-rate prices need the same seat basis before they can be compared.");
      await expect(warning).toBeVisible();
      await expect(studio.getByText("Lower price", { exact: true })).toHaveCount(0);
      await studio.getByLabel("Seats").fill("10");
      await expect(studio.getByText("Lower price", { exact: true })).toHaveCount(0);
      await warning.scrollIntoViewIfNeeded();
      await expect(warning).toBeInViewport();
      await noHorizontalScroll(page);
      await shot(page, `studio-unit-basis-${width}`);
    });

    test("profile switch changes weights live", async ({ page }) => {
      await page.goto(`/app/comparisons/${CMP_ID}`);
      if (width < 1024) await page.getByRole("tab", { name: /Matrix|Intelligence/i }).first().click();
      const studio = page.locator("#research-studio");
      await studio.getByLabel("Priority profile").selectOption("p1");
      await expect(studio.getByRole("button", { name: "Remove USB-C" })).toBeVisible();
    });

    test("team + alerts panels and header actions", async ({ page }) => {
      await page.goto(`/app/comparisons/${CMP_ID}`);
      const actions = page.locator(".wb-actions");
      await expect(actions.getByRole("button", { name: "Save" })).toBeVisible();
      await expect(actions.getByRole("link", { name: "Report" })).toBeVisible();
      const team = page.getByRole("region", { name: "Team decision" });
      await team.scrollIntoViewIfNeeded();
      await page.waitForTimeout(700);
      await team.screenshot(SHOTS ? { path: `${SHOTS}/team-${width}.png` } : undefined);
      const alerts = page.getByRole("region", { name: "Price alerts" });
      await alerts.scrollIntoViewIfNeeded();
      await alerts.screenshot(SHOTS ? { path: `${SHOTS}/alerts-panel-${width}.png` } : undefined);
      await noHorizontalScroll(page);
    });

    test("notification bell opens the inbox", async ({ page }) => {
      await page.goto("/app/library");
      await page.getByRole("button", { name: /Notifications, 1 unread/ }).click();
      await expect(page.getByText("Pixel 9 Pro dropped below $900")).toBeVisible();
      await shot(page, `inbox-${width}`);
    });

    for (const path of ["library", "collections", "collections/c1", "templates", "credits", "alerts", "preferences", `comparisons/${CMP_ID}/report`]) {
      test(`page /app/${path}`, async ({ page }) => {
        if (path === "collections/c1") {
          await page.route("**/api/collections/c1", (route) =>
            json(route, {
              collection: { id: "c1", name: "Phones 2026", description: "Flagships shortlist", color: "amber", isPublic: true, shareSlug: "abcd2345efgh", createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z" },
              items: [{ comparisonId: CMP_ID, query: RESULT.query, slug: "s", status: "completed", visibility: "private", entityA: "iPhone 16 Pro", entityB: "Pixel 9 Pro", bestOverall: "iPhone 16 Pro", note: null, updatedAt: "2026-11-01T00:00:00.000Z", addedAt: "2026-11-01T00:00:00.000Z" }],
              leaderboard: [
                { key: "iphone-16-pro", name: "iPhone 16 Pro", rating: 1612, wins: 3, losses: 1, ties: 0, matches: 4, averageScore: 82, rank: 1 },
                { key: "pixel-9-pro", name: "Pixel 9 Pro", rating: 1540, wins: 2, losses: 2, ties: 0, matches: 4, averageScore: 79, rank: 2 },
                { key: "galaxy-s24", name: "Galaxy S24", rating: 1388, wins: 0, losses: 2, ties: 0, matches: 2, averageScore: 71, rank: 3 },
              ],
              hiddenCount: 0,
            }),
          );
        }
        await page.goto(`/app/${path}`);
        await expect(page.locator("h1").first()).toBeVisible();
        await page.waitForTimeout(1200);
        await shot(page, `page-${path.replace(/\//g, "_").replace(CMP_ID, "id")}-${width}`);
        await noHorizontalScroll(page);
      });
    }
  });
}
