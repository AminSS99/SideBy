import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { seedTestAuth, comparisonJobCompletedResponse } from './fixtures';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });
test('primary surfaces have readable text contrast', async ({ page }) => {
  test.setTimeout(90_000);
  await seedTestAuth(page);
  await page.route('**/api/comparisons/cmp_audit', route => route.fulfill({ json: comparisonJobCompletedResponse('cmp_audit') }));
  await page.route('**/api/comparisons/by-slug/supabase-vs-firebase', route => route.fulfill({ json: { ...comparisonJobCompletedResponse('cmp_audit'), isPublic: true } }));
  for (const path of ['/', '/app', '/app/comparisons', '/app/settings', '/app/comparisons/cmp_audit', '/compare/supabase-vs-firebase']) {
    await page.goto(path);
    await page.locator('main h1').first().waitFor();
    if (path.includes('cmp_audit') || path.includes('/compare/')) await page.getByRole('heading', { name: 'Supabase vs Firebase', exact: true }).waitFor();
    if (path === '/app') await page.getByText('Total historical runs', { exact: true }).waitFor();
    if (path === '/app/settings') await page.getByLabel('Workspace Name', { exact: true }).waitFor();
    if (path === '/compare/supabase-vs-firebase') {
      const jsonLdText = await page.locator('#jsonld-comparison').textContent();
      const parsed = JSON.parse(jsonLdText || '{}') as { '@graph'?: Array<{ '@type'?: string }> };
      const types = new Set((parsed['@graph'] || []).map(node => node['@type']));
      expect(types.has('WebPage')).toBe(true);
      expect(types.has('BreadcrumbList')).toBe(true);
      expect(types.has('ItemList')).toBe(true);
      expect(types.has('FAQPage')).toBe(true);
      expect(types.has('Product')).toBe(false);
      const overflowX = await page.locator('div.min-h-screen').first().evaluate(el => getComputedStyle(el).overflowX);
      expect(overflowX).toBe('clip');
    }
    const result = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(result.violations, `Text contrast on ${path}`).toEqual([]);
  }
});
