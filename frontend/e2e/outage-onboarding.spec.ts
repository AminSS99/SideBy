import { expect, test, type Page } from "@playwright/test";
import { seedTestAuth, TEST_USER_ID, WORKSPACE_JSON } from "./fixtures";

const DOWN = {
  status: 503,
  contentType: "application/json",
  headers: { "Retry-After": "60" },
  body: JSON.stringify({ error: "SideBy cannot reach its database right now. Please try again in a few minutes.", code: "DATABASE_UNAVAILABLE" }),
};

async function workspacesAnswer(page: Page, reply: () => object) {
  await page.unroute("**/api/workspaces");
  await page.route("**/api/workspaces", (route) => route.fulfill(reply()));
}
/** Signed in, with the one-time plan popup already closed so it cannot cover the page. */
async function signIn(page: Page) {
  await seedTestAuth(page);
  await page.evaluate((id) => localStorage.setItem(`sideby.plan-chooser.seen:${id}`, "1"), TEST_USER_ID);
}
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

/** The two option boxes of the composer hold the question from the address. */
async function expectQuestion(page: Page) {
  await expect(page.getByRole("combobox").nth(0)).toHaveValue("Notion");
  await expect(page.getByRole("combobox").nth(1)).toHaveValue("Obsidian");
}

const TITLES = {
  en: "We can't open your workspaces right now",
  ru: "Сейчас не получается открыть ваши рабочие области",
  az: "İş sahələrinizi hazırda aça bilmirik",
};

for (const [lang, title] of Object.entries(TITLES)) {
  test(`an outage explains itself and recovers in place (${lang})`, async ({ page }) => {
    await signIn(page);
    await page.evaluate((value) => localStorage.setItem("sideby.lang", value), lang);
    let down = true;
    await workspacesAnswer(page, () => (down ? DOWN : json(WORKSPACE_JSON)));

    await page.goto("/app/comparisons?q=Notion%20vs%20Obsidian");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page).toHaveURL(/\/app\/comparisons\?q=Notion/);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${lang}.png` });

    down = false;
    await page.locator("main button").click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toHaveCount(0);
    // The question that was in the address is still there to run.
    await expectQuestion(page);
  });
}

test("a question survives an outage that is only noticed after the page has opened", async ({ page }) => {
  await signIn(page);
  let down = true;
  await page.unroute("**/api/workspaces");
  await page.route("**/api/workspaces", async (route) => {
    if (down) await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill(down ? DOWN : json(WORKSPACE_JSON));
  });
  await page.goto("/app/comparisons?q=Notion%20vs%20Obsidian");
  await expect(page.getByRole("heading", { level: 1, name: TITLES.en })).toBeVisible();
  down = false;
  await page.locator("main button").click();
  await expectQuestion(page);
});

for (const path of ["/onboarding", "/onboarding/discovery"]) {
  test(`someone with a workspace is sent from ${path} to the app`, async ({ page }) => {
    await signIn(page);
    // The redirect can beat the load event, so only wait for the response.
    await page.goto(path, { waitUntil: "commit" });
    await expect(page).toHaveURL(/\/app$/);
  });
}

test("a new user reaches the app even if the answer to 'create' is lost", async ({ page }) => {
  await signIn(page);
  await page.evaluate((id) => {
    localStorage.setItem(`sideby.onboarding.discovery.v1:${id}`, JSON.stringify({ source: "search", detail: null, capturedAt: "2026-01-01" }));
  }, TEST_USER_ID);
  let created = 0;
  await page.unroute("**/api/workspaces");
  await page.route("**/api/workspaces", (route) => {
    if (route.request().method() === "POST") {
      created += 1;
      return route.fulfill(json({ error: "Something went wrong on our side. Please try again in a moment." }, 500));
    }
    return route.fulfill(json(created ? WORKSPACE_JSON : { workspaces: [] }));
  });

  await page.goto("/app/comparisons?q=Notion%20vs%20Obsidian");
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByRole("button", { name: "Continue to workspace" }).click();
  await page.locator("#workspace-name").fill("Test Workspace");
  await page.locator("#workspace-name").press("Enter");
  await expect(page).toHaveURL(/\/app\/comparisons/);
  expect(created).toBe(1);
  await expectQuestion(page);
});
