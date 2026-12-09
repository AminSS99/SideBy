import { expect, test } from '@playwright/test';
import { seedTestAuth } from './fixtures';

test.use({ serviceWorkers: 'block' });

test('mobile navigation stays reachable after scrolling and tracks route changes', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 750 });
  await seedTestAuth(page);
  await page.goto('/app/comparisons');
  const nav = page.locator('.shell-bottom-nav');
  await expect(nav.getByRole('link', { name: 'Compare', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
  await expect.poll(() => page.locator('.shell-header').evaluate(el => Math.round(el.getBoundingClientRect().top))).toBe(0);
  const box = (await nav.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.y + box.height).toBeLessThanOrEqual(750);
  await nav.getByRole('link', { name: 'History', exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(nav.getByRole('link', { name: 'History', exact: true })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('button').click();
  await expect(page.getByRole('dialog', { name: /navigation drawer/i })).toBeVisible();
});

test('search stays within a short mobile viewport and keeps its close control separate', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await seedTestAuth(page);
  await page.goto('/app/comparisons');
  await page.locator('.shell-header button').filter({ has: page.locator('kbd') }).click();
  const dialog = page.getByRole('dialog', { name: 'Command menu' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('combobox')).toBeFocused();
  const rect = (await dialog.boundingBox())!;
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.y + rect.height).toBeLessThanOrEqual(500);
  expect(await dialog.getByRole('combobox').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  const inputBox = (await dialog.getByRole('combobox').boundingBox())!;
  const closeBox = (await dialog.getByRole('button', { name: 'Close', exact: true }).boundingBox())!;
  expect(inputBox.x + inputBox.width - 40).toBeLessThanOrEqual(closeBox.x + 1);
  await dialog.getByRole('combobox').fill('settings');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/app\/settings/);
  await expect(dialog).not.toBeVisible();
});

test('marketing header stays visible on scroll and mobile links fit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(() => window.scrollTo({ top: 1500, behavior: 'instant' }));
  await expect.poll(() => page.locator('header').first().evaluate(el => Math.round(el.getBoundingClientRect().top))).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await expect(page.locator('.sideby-bottom-nav').getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
});
