import { test, expect, type Page } from "@playwright/test";
import { seedTestAuth, mockAppApi, WORKSPACE_JSON, usageJson, comparisonJobCompletedResponse } from "./fixtures";

const COMPARISON_ID = "cmp_images_001";
const SHOT_DIR = process.env.PRODUCT_IMAGES_SHOTS;

const svg = (label: string, fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900"><rect width="1200" height="900" fill="${fill}"/><text x="600" y="470" font-size="96" text-anchor="middle" fill="#fff">${label}</text></svg>`;

const image = (name: string, role: string, extra: Record<string, unknown> = {}) => ({
  url: `https://images.example.test/${name}`,
  role,
  alt: `${name} ${role}`,
  source: "Wikimedia Commons",
  sourceUrl: `https://commons.wikimedia.org/wiki/File:${name}`,
  width: 1200,
  height: 900,
  license: "CC BY-SA 4.0",
  attribution: "Jane Doe · CC BY-SA 4.0",
  fetchedAt: "2026-12-09T00:00:00.000Z",
  ...extra,
});

function responseWith(images: { a?: unknown[]; b?: unknown[] }) {
  const job = comparisonJobCompletedResponse(COMPARISON_ID);
  const result = JSON.parse(JSON.stringify(job.result));
  if (images.a) result.entities.a.images = images.a;
  if (images.b) result.entities.b.images = images.b;
  result.imagesCheckedAt = "2026-12-09T00:00:00.000Z";
  return { ...job, result };
}

async function setup(page: Page, body: unknown) {
  await seedTestAuth(page);
  await mockAppApi(page);
  await page.route("**/api/workspaces", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(WORKSPACE_JSON) }));
  await page.route("**/api/usage", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(usageJson("free")) }));
  await page.route("https://images.example.test/**", (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (name.startsWith("missing")) return route.fulfill({ status: 404, body: "not found" });
    return route.fulfill({ status: 200, contentType: "image/svg+xml", body: svg(name, name.startsWith("b") ? "#2a4d69" : "#7a3b1d") });
  });
  await page.route(`**/api/comparisons/${COMPARISON_ID}`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }));
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.use({ serviceWorkers: "block" });

for (const locale of [
  { lang: "en", open: "Enlarge image", alt: "Supabase product photo", thumb: "Show image 2 of 2: internals", internalAlt: "Supabase internals", close: "Close" },
  { lang: "az", open: "Şəkli böyüt", alt: "Supabase məhsul şəkli", thumb: "2/2 şəkli göstər: daxili quruluş", internalAlt: "Supabase daxili quruluş", close: "Bağla" },
  { lang: "ru", open: "Увеличить изображение", alt: "Supabase, фото продукта", thumb: "Показать изображение 2 из 2: внутреннее устройство", internalAlt: "Supabase, внутреннее устройство", close: "Закрыть" },
]) {
  test(`localized image gallery ${locale.lang}`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page, responseWith({ a: [image("a-hero.svg", "product"), image("a-pcb.svg", "internals")], b: [image("b-hero.svg", "product")] }));
    await page.goto(`/app/comparisons/${COMPARISON_ID}?lang=${locale.lang}`);
    const gallery = page.getByTestId("entity-gallery").first();
    const trigger = gallery.getByRole("button", { name: `${locale.open}: ${locale.alt}`, exact: true });
    await expect(trigger.locator("img")).toBeVisible();
    await expect(trigger.locator("img")).toHaveAttribute("alt", locale.alt);
    await gallery.getByRole("button", { name: locale.thumb, exact: true }).click();
    await gallery.getByRole("list").getByRole("button").first().click();
    await gallery.getByRole("button", { name: locale.thumb, exact: true }).click();
    await expect(gallery.getByRole("button", { name: `${locale.open}: ${locale.internalAlt}`, exact: true }).locator("img")).toHaveCSS("opacity", "1");
    await gallery.getByRole("button", { name: `${locale.open}: ${locale.internalAlt}`, exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("img")).toHaveAttribute("alt", locale.internalAlt);
    await expect(dialog.getByRole("link", { name: /Jane Doe/ })).toBeVisible();
    await dialog.getByRole("button", { name: locale.close, exact: true }).click();
    await expect(dialog).toBeHidden();
    await assertNoHorizontalOverflow(page);
    expect(pageErrors).toEqual([]);
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/localized-${locale.lang}-390.png`, fullPage: false });
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`entity images at ${viewport.width}px`, () => {
    test.use({ viewport });

    test("shows a hero with attribution, a keyboard operable gallery and no overflow", async ({ page }) => {
      await setup(page, responseWith({ a: [image("a-hero.svg", "product"), image("a-pcb.svg", "internals", { attribution: undefined, license: "CC0" })], b: [image("b-hero.svg", "product")] }));
      await page.goto(`/app/comparisons/${COMPARISON_ID}`);

      const galleries = page.getByTestId("entity-gallery");
      await expect(galleries).toHaveCount(2);
      const hero = galleries.first().getByRole("button", { name: /Enlarge image/ }).locator("img");
      await expect(hero).toBeVisible();
      await expect(hero).toHaveAttribute("alt", /Supabase product photo/);
      await expect(hero).toHaveAttribute("referrerpolicy", "no-referrer");
      await expect(galleries.first().getByRole("link", { name: /Jane Doe/ })).toHaveAttribute("href", /commons\.wikimedia\.org/);

      const thumbs = galleries.first().getByRole("button", { name: /Show image/ });
      await expect(thumbs).toHaveCount(2);
      await thumbs.nth(1).focus();
      await page.keyboard.press("Enter");
      await expect(galleries.first().getByRole("button", { name: /Enlarge image/ }).locator("img")).toHaveAttribute("alt", /Supabase internals/);
      await expect(galleries.first().getByRole("link", { name: /Source: Wikimedia Commons/ })).toBeVisible();

      await galleries.first().getByRole("button", { name: /Enlarge image/ }).focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await page.keyboard.press("ArrowLeft");
      await expect(dialog.locator("img").first()).toHaveAttribute("alt", /Supabase product photo/);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();

      await assertNoHorizontalOverflow(page);
      if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/with-images-${viewport.width}.png`, fullPage: false });
    });

    test("falls back to the logo or monogram when an image 404s or is absent", async ({ page }) => {
      await setup(page, responseWith({ a: [image("missing-a.svg", "product")] }));
      await page.goto(`/app/comparisons/${COMPARISON_ID}`);
      await expect(page.getByText("Supabase", { exact: true }).first()).toBeVisible();
      await expect(page.getByTestId("entity-gallery")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Enlarge image/ })).toHaveCount(0);
      await assertNoHorizontalOverflow(page);
      if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/fallback-${viewport.width}.png`, fullPage: false });
    });
  });
}

test("Russian results translate automatically and mobile feedback labels do not overlap", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const job = responseWith({ b: [image("b-product.svg", "product")] });
  job.result.entities.a.name = "SnapSolve";
  const localized = { ...job.result, verdict: { ...job.result.verdict, summary: "Итог исследования на русском" } };
  await setup(page, job);
  await page.route(`**/api/comparisons/${COMPARISON_ID}/translate`, async (route) => {
    expect(route.request().postDataJSON()).toEqual({ language: "ru" });
    return route.fulfill({ json: { result: localized, translated: true } });
  });
  await page.goto(`/app/comparisons/${COMPARISON_ID}?lang=ru`);
  await expect(page.getByText("Итог исследования на русском").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Лицом к лицу" }).locator('img[src="/snapsolve-mark.png"]')).toBeVisible();
  await expect(page.getByTestId("entity-gallery")).toHaveCount(1);

  const question = page.getByText("Было ли это сравнение полезным?", { exact: true });
  const rating = page.getByText("Нормально", { exact: true });
  await question.scrollIntoViewIfNeeded();
  const [questionBox, ratingBox] = await Promise.all([question.boundingBox(), rating.boundingBox()]);
  expect(questionBox).not.toBeNull();
  expect(ratingBox).not.toBeNull();
  expect(questionBox!.y + questionBox!.height).toBeLessThanOrEqual(ratingBox!.y);
  await assertNoHorizontalOverflow(page);
});
