import { expect, test, type Page } from "@playwright/test";
import { seedTestAuth } from "./fixtures";

/**
 * Settings → Notifications with push enabled on this device. The browser
 * subscription and permission are emulated; no push service is contacted.
 */
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e-device";

async function emulateSubscribedDevice(page: Page) {
  await page.addInitScript((endpoint) => {
    Object.defineProperty(Notification, "permission", { configurable: true, get: () => "granted" });
    const subscription = {
      endpoint,
      options: {},
      toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: async () => true,
    };
    const registration = { pushManager: { getSubscription: async () => subscription } };
    Object.defineProperty(navigator.serviceWorker, "ready", { configurable: true, get: () => Promise.resolve(registration) });
  }, ENDPOINT);
}

test.describe("notification preferences", () => {
  test.use({ serviceWorkers: "block" });

  test("shows smart-suggestion controls and saves changes", async ({ page, browserName }, testInfo) => {
    test.skip(browserName === "webkit", "Push API unavailable in Playwright WebKit");
    await seedTestAuth(page, undefined, { exposeServiceWorker: true });
    await emulateSubscribedDevice(page);

    let saved: Record<string, unknown> | null = null;
    await page.route("**/api/push/status", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ configured: true, publicVapidKey: null, devices: [{ endpoint: ENDPOINT }] }),
      }),
    );
    await page.route("**/api/push/activity", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
    await page.route("**/api/push/preferences", async (route) => {
      const request = route.request();
      if (request.method() === "PUT") {
        saved = request.postDataJSON() as Record<string, unknown>;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            preferences: { frequency: "balanced", allowResults: true, allowSuggestions: true, allowReminders: true, ...saved },
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          preferences: { frequency: "balanced", allowResults: true, allowSuggestions: true, allowReminders: true },
        }),
      });
    });

    await page.goto("/app/settings?tab=notifications");

    const group = page.getByRole("radiogroup", { name: "How often SideBy suggests comparisons" });
    await expect(group).toBeVisible({ timeout: 15_000 });
    await expect(group.getByRole("radio", { name: /Balanced/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("img", { name: /Preview of SideBy notifications/ })).toBeVisible();

    if (process.env.NOTIFICATION_SCREENSHOT_DIR) {
      await page.waitForTimeout(2500); // let the preview timeline land its cards
      await page.screenshot({ path: `${process.env.NOTIFICATION_SCREENSHOT_DIR}/prefs-${testInfo.project.name}.png`, fullPage: true });
    }

    await group.getByRole("radio", { name: /Light/ }).click();
    await expect(group.getByRole("radio", { name: /Light/ })).toHaveAttribute("aria-checked", "true");
    expect(saved).toEqual({ frequency: "light" });

    const reminders = page.getByRole("switch", { name: /Reminders/ });
    await expect(reminders).toHaveAttribute("aria-checked", "true");
    await reminders.click();
    await expect(reminders).toHaveAttribute("aria-checked", "false");
    expect(saved).toEqual({ allowReminders: false });

    // No horizontal page scroll at any width.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
