import { test, expect, type Page } from "@playwright/test";
import { seedTestAuth } from "./fixtures";
import { COPY_LIMITS, renderDiscoveryCopy } from "../api/_lib/discovery-copy";

test.describe.configure({ timeout: 90_000 });

const SHOT_DIR = process.env.DISCOVERY_SHOTS;
const DISCOVERY_ID = "6f1f3f0c-1c3e-4a52-9d52-0a8f4c6f9a11";
const LANGS = ["en", "ru", "az"] as const;
type Lang = (typeof LANGS)[number];

const KICKER: Record<Lang, string> = {
  en: "We found something for you",
  ru: "Мы кое-что для вас нашли",
  az: "Sizin üçün nəsə tapdıq",
};
const NOT_INTERESTED: Record<Lang, string> = { en: "Not interested", ru: "Не интересно", az: "Maraqlı deyil" };
const DISMISS: Record<Lang, string> = { en: "Dismiss this discovery", ru: "Закрыть эту находку", az: "Bu kəşfi bağla" };

const svg = (label: string, fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="400" height="400" fill="${fill}"/><circle cx="200" cy="170" r="70" fill="rgba(255,255,255,.18)"/><text x="200" y="330" font-size="52" text-anchor="middle" fill="#fff" font-family="sans-serif">${label}</text></svg>`;

const entity = (name: string, mark: string, hex: string, imageUrl: string | null) => ({ name, mark, hex, imageUrl, logoUrl: null });

function discoveryFor(lang: Lang) {
  const copy = renderDiscoveryCopy(lang, "close_call", 0, { a: "Pixel 9", b: "Galaxy S25", gap: lang === "en" ? "1.8" : "1,8" });
  return {
    id: DISCOVERY_ID,
    kind: "close_call",
    ...copy,
    url: "/app/comparisons/cmp_close_001",
    visual: {
      a: entity("Pixel 9", "P9", "#3b82f6", "https://images.example.test/pixel9.svg"),
      b: entity("Galaxy S25", "GS", "#a855f7", null),
    },
    createdAt: "2026-12-11T08:00:00.000Z",
    expiresAt: "2026-12-14T08:00:00.000Z",
  };
}

interface Harness {
  events: Array<{ id: string; event: string }>;
}

async function setup(page: Page, lang: Lang): Promise<Harness> {
  const harness: Harness = { events: [] };
  await seedTestAuth(page);
  await page.route("https://images.example.test/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/svg+xml", body: svg("Pixel 9", "#1d4ed8") }),
  );
  await page.route("**/api/push/activity", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.route("**/api/discoveries/current**", (route) => {
    const requested = new URL(route.request().url()).searchParams.get("lang");
    expect(requested).toBe(lang);
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ discovery: discoveryFor(lang) }) });
  });
  await page.route("**/api/discoveries/event", (route) => {
    harness.events.push(route.request().postDataJSON() as { id: string; event: string });
    return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  });
  await page.route("**/api/comparisons/cmp_close_001**", (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: '{"error":"not mocked"}' }),
  );
  return harness;
}

const openComparisons = async (page: Page, lang: Lang, width: number) => {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await page.goto(`/app/comparisons?lang=${lang}`);
};

for (const lang of LANGS) {
  test.describe(`discovery card (${lang})`, () => {
    const copy = discoveryFor(lang);

    test("shows the localized card at 390px and 1440px without overflow", async ({ page }, testInfo) => {
      const harness = await setup(page, lang);
      for (const width of [390, 1440]) {
        await openComparisons(page, lang, width);
        const card = page.getByRole("region", { name: /./ }).filter({ hasText: KICKER[lang] });
        await expect(card).toBeVisible({ timeout: 15_000 });
        await expect(card.getByRole("heading", { name: copy.title })).toBeVisible();
        await expect(card.getByText(copy.body)).toBeVisible();
        await expect(card.getByRole("button", { name: copy.cta })).toBeVisible();
        await expect(card.getByRole("button", { name: NOT_INTERESTED[lang] })).toBeVisible();
        await expect(card.getByRole("button", { name: DISMISS[lang] })).toBeVisible();
        expect(copy.title.length).toBeLessThanOrEqual(COPY_LIMITS.title);
        expect(copy.body.length).toBeLessThanOrEqual(COPY_LIMITS.body);
        await expect(card).toHaveAttribute("aria-live", "polite");

        await page.waitForTimeout(1500);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);

        const box = await card.boundingBox();
        expect(box && box.width).toBeGreaterThan(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);

        if (SHOT_DIR) {
          await page.screenshot({ path: `${SHOT_DIR}/${lang}-${width}-${testInfo.project.name}.png`, clip: { x: 0, y: 0, width, height: Math.min(900, box!.y + box!.height + 120) } });
        }
      }
      await expect.poll(() => harness.events.some((e) => e.event === "shown" && e.id === DISCOVERY_ID)).toBe(true);
    });

    test("primary action records 'opened' and deep-links", async ({ page }) => {
      const harness = await setup(page, lang);
      await openComparisons(page, lang, 390);
      await page.getByRole("button", { name: copy.cta }).click();
      await expect(page).toHaveURL(/\/app\/comparisons\/cmp_close_001/);
      await expect.poll(() => harness.events.map((e) => e.event)).toContain("opened");
    });

    test("dismiss removes the card and records 'dismissed'", async ({ page }) => {
      const harness = await setup(page, lang);
      await openComparisons(page, lang, 1440);
      await page.getByRole("button", { name: DISMISS[lang] }).click();
      await expect(page.getByText(copy.title)).toHaveCount(0);
      await expect.poll(() => harness.events.map((e) => e.event)).toContain("dismissed");
    });

    test("not interested removes the card and records 'not_interested'", async ({ page }) => {
      const harness = await setup(page, lang);
      await openComparisons(page, lang, 390);
      await page.getByRole("button", { name: NOT_INTERESTED[lang] }).click();
      await expect(page.getByText(copy.title)).toHaveCount(0);
      await expect.poll(() => harness.events.map((e) => e.event)).toContain("not_interested");
    });
  });
}

test("keyboard: actions are reachable and focus is visible", async ({ page }) => {
  await setup(page, "en");
  await openComparisons(page, "en", 1440);
  const primary = page.getByRole("button", { name: discoveryFor("en").cta });
  await primary.focus();
  await expect(primary).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: NOT_INTERESTED.en })).toBeFocused();
});

test("reduced motion: card is present immediately and the sheen is not rendered", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page, "en");
  await openComparisons(page, "en", 390);
  await expect(page.getByRole("heading", { name: discoveryFor("en").title })).toBeVisible({ timeout: 15_000 });
  const sheen = page.locator(".sb-discovery-sheen");
  await expect(sheen).toBeHidden();
});

for (const lang of LANGS) {
  test(`idle toast variant (${lang}) appears off the card page and records feedback`, async ({ page }) => {
    const harness = await setup(page, lang);
    const copy = discoveryFor(lang);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    const loaded = page.waitForResponse("**/api/discoveries/current**");
    await page.goto(`/app/settings?lang=${lang}`);
    await expect(page.locator("main")).toBeVisible({ timeout: 15_000 });
    // The idle timer starts once the discovery is in; skipping ahead earlier misses it.
    await loaded;
    await page.waitForTimeout(500);
    await page.clock.fastForward(50_000);
    const toast = page.locator("[data-sonner-toast]").filter({ hasText: copy.title });
    await expect(toast).toBeVisible({ timeout: 10_000 });
    await expect(toast.getByText(copy.body)).toBeVisible();
    if (SHOT_DIR) {
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${SHOT_DIR}/toast-${lang}-390.png` });
    }
    await toast.getByRole("button", { name: NOT_INTERESTED[lang] }).click();
    await expect.poll(() => harness.events.map((e) => e.event)).toEqual(expect.arrayContaining(["shown", "not_interested"]));
  });
}

test("opting out of Discoveries clears the cached card and cancels the idle toast", async ({ page }) => {
  await setup(page, "en");
  await page.route("**/api/push/status", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ configured: true, publicVapidKey: null, devices: [] }) }),
  );
  let enabled = true;
  await page.route("**/api/push/preferences", async (route) => {
    const request = route.request();
    if (request.method() === "PUT") enabled = (request.postDataJSON() as { allowDiscoveries: boolean }).allowDiscoveries;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ preferences: { frequency: "balanced", allowResults: true, allowSuggestions: true, allowReminders: true, allowDiscoveries: enabled } }),
    });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.install();
  await page.goto("/app/settings?tab=notifications&lang=en");
  const toggle = page.getByRole("switch", { name: /Discoveries/ });
  await expect(toggle).toBeVisible({ timeout: 15_000 });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await page.clock.fastForward(60_000);
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: discoveryFor("en").title })).toHaveCount(0);
  await page.locator('a[href="/app/comparisons"]').first().click();
  await expect(page).toHaveURL(/\/app\/comparisons/);
  await expect(page.getByRole("heading", { name: discoveryFor("en").title })).toHaveCount(0);
});
