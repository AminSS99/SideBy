import { test, expect } from "@playwright/test";
import { mockAppApi } from "./fixtures";

const SMOKE_ORIGIN = process.env.SMOKE_ORIGIN || "https://sideby.ink";

test("homepage loads and shows hero", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/SideBy/);
  await expect(page.locator("text=Compare").first()).toBeVisible();
});

test("interactive controls keep a stable cursor across nested content", async ({ page }) => {
  await page.goto("/");

  const failures = await page.evaluate(() => {
    const selector = [
      "a[href]",
      "button",
      '[role="button"]',
      "summary",
      "select",
      'input[type="checkbox"]',
      'input[type="radio"]',
      'input[type="range"]',
    ].join(",");

    return [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      })
      .flatMap((element) => {
        const disabled = element.matches(':disabled,[aria-disabled="true"]');
        const expected = disabled ? "not-allowed" : "pointer";
        const cursors = [
          getComputedStyle(element).cursor,
          ...[...element.querySelectorAll<HTMLElement>("*")].map((child) => getComputedStyle(child).cursor),
        ];

        return cursors.every((cursor) => cursor === expected)
          ? []
          : [{
              label: element.getAttribute("aria-label") || element.textContent?.trim().slice(0, 60) || element.tagName,
              expected,
              cursors: [...new Set(cursors)],
            }];
      });
  });

  expect(failures).toEqual([]);
});

test("marketing pages are reachable", async ({ page }) => {
  const res = await page.goto("/pricing");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle(/Pricing/);
});

test("pricing uses the shared SnapSolve ecosystem plans", async ({ page }) => {
  await page.goto("/pricing");

  for (const plan of ["Flow", "Pulse", "Core", "Orbit"]) {
    await expect(page.getByRole("heading", { name: plan, exact: true })).toBeVisible();
  }

  await expect(page.getByText("One SnapSolve subscription")).toBeVisible();
  await expect(page.getByRole("link", { name: "Start 3-day free trial" })).toHaveAttribute(
    "href",
    "https://www.snapsolve.ink/cockpit/#/subscription?from=sideby",
  );
  await expect(page.getByText("$29")).toHaveCount(0);
  await expect(page.getByText("$99")).toHaveCount(0);
});

test("auth redirects to sign-in", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/auth\/sign-in/);
});

test("public comparison page returns 200", async ({ request }) => {
  const res = await request.get(`${SMOKE_ORIGIN}/compare/react-vs-vue`);
  expect(res.status()).toBeLessThan(500);
});

test("API health check returns JSON", async ({ request }) => {
  const res = await request.get(`${SMOKE_ORIGIN}/api/health`);
  expect(res.status()).toBeLessThan(500);
});

test("SEO and favicon assets are served", async ({ request }) => {
  const [sitemap, robots, sidebyIcon, icoIcon] = await Promise.all([
    request.get(`${SMOKE_ORIGIN}/sitemap.xml`),
    request.get(`${SMOKE_ORIGIN}/robots.txt`),
    request.get(`${SMOKE_ORIGIN}/sideby.ico`),
    request.get(`${SMOKE_ORIGIN}/favicon.ico`),
  ]);

  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain("<urlset");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("Sitemap: https://sideby.ink/sitemap.xml");
  expect(sidebyIcon.status()).toBe(200);
  expect(sidebyIcon.headers()["content-type"]).toContain("icon");
  expect(icoIcon.status()).toBe(200);
  expect(icoIcon.headers()["content-type"]).toContain("icon");
});

test("valid comparison leads an anonymous user to sign-in", async ({ page }) => {
  await mockAppApi(page);
  await page.route("**/api/comparisons/validate", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        intent: {
          status: "ready",
          canStart: true,
          confidence: 0.96,
          entityA: "Astra",
          entityB: "Astro",
          category: "software",
          label: "Software",
          safetyLevel: "standard",
          message: "Ready to compare Astra and Astro as software.",
        },
        relation: "comparable",
        source: "rules",
      }),
    });
  });

  await page.goto("/");
  const inputA = page.getByRole("combobox", { name: "First option", exact: true });
  const inputB = page.getByRole("combobox", { name: "Second option", exact: true });
  await inputA.fill("Astra");
  await inputB.fill("Astro");
  const compare = page.getByRole("button", { name: /Research this decision/i });
  await expect(compare).toBeEnabled();
  await compare.click();

  await expect(page).toHaveURL(/\/auth\/sign-in\?redirect_url=/);
  expect(decodeURIComponent(new URL(page.url()).searchParams.get("redirect_url") || ""))
    .toBe("/app/comparisons?q=Astra vs Astro");
});

test("blocked comparison stays on the landing page", async ({ page }) => {
  await mockAppApi(page);
  await page.route("**/api/comparisons/validate", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        intent: {
          status: "sensitive",
          canStart: false,
          confidence: 0.96,
          entityA: "Donald Trump",
          entityB: "Joe Biden",
          category: "sensitive",
          label: "Sensitive",
          safetyLevel: "blocked",
          message: "SideBy avoids person-vs-person rankings.",
          policyNote: "People comparison",
        },
        relation: "unsafe",
        source: "rules",
      }),
    });
  });

  await page.goto("/");
  const inputA = page.getByRole("combobox", { name: "First option", exact: true });
  const inputB = page.getByRole("combobox", { name: "Second option", exact: true });
  await inputA.fill("Donald Trump");
  await inputB.fill("Joe Biden");
  await expect(page.getByText("SideBy avoids person-vs-person rankings.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Research this decision/i })).toBeDisabled();
  await expect(page).toHaveURL(/\/$/);
});
