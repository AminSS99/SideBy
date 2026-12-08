import { expect, test, type Page } from "@playwright/test";
import { seedTestAuth } from "./fixtures";

/**
 * The installed-app notification prompt. Standalone display mode and the
 * permission state are emulated; the real push service is never contacted.
 */
async function emulateInstalledApp(page: Page, permission: NotificationPermission) {
  await page.addInitScript((initialPermission) => {
    const realMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      if (query.includes("display-mode: standalone")) {
        return realMatchMedia("(min-width: 0px)");
      }
      return realMatchMedia(query);
    };
    if ("Notification" in window) {
      Object.defineProperty(Notification, "permission", {
        configurable: true,
        get: () => initialPermission,
      });
    }
  }, permission);
  await page.route("**/api/push/status", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ configured: true, publicVapidKey: null, devices: [] }),
    }),
  );
}

test.describe("installed-app push prompt", () => {
  // Requests issued by a controlling service worker bypass page.route mocks.
  test.use({ serviceWorkers: "block" });

  test("offers notifications in the installed app and snoozes on Not now", async ({ page, browserName }, testInfo) => {
    // Playwright's WebKit has no Push API; real iOS Home Screen apps (16.4+) do.
    test.skip(browserName === "webkit", "Push API unavailable in Playwright WebKit");
    await seedTestAuth(page, undefined, { exposeServiceWorker: true });
    await emulateInstalledApp(page, "default");
    await page.goto("/app");

    const prompt = page.getByRole("dialog", { name: "Get notified when research is ready" });
    await expect(prompt).toBeVisible({ timeout: 15_000 });
    await expect(prompt.getByRole("button", { name: "Turn on" })).toBeVisible();

    if (process.env.PUSH_PROMPT_SCREENSHOT_DIR) {
      await page.screenshot({
        path: `${process.env.PUSH_PROMPT_SCREENSHOT_DIR}/push-prompt-${testInfo.project.name}.png`,
      });
    }

    await prompt.getByRole("button", { name: "Not now" }).first().click();
    await expect(prompt).toBeHidden();

    await page.reload();
    await page.waitForTimeout(5_000);
    await expect(prompt).toBeHidden();
  });

  test("stays hidden in a regular browser tab", async ({ page }) => {
    await seedTestAuth(page, undefined, { exposeServiceWorker: true });
    await page.route("**/api/push/status", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ configured: true, publicVapidKey: null, devices: [] }),
      }),
    );
    await page.goto("/app");
    await page.waitForTimeout(5_000);
    await expect(page.getByRole("dialog", { name: "Get notified when research is ready" })).toBeHidden();
  });
});
