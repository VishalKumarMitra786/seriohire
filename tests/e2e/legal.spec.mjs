import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const pages = ['terms', 'privacy', 'refunds', 'contact'];
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.abort()); });
async function a11y(page, label) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map(v => v.id), `axe on ${label}`).toEqual([]);
  const aaa = await new AxeBuilder({ page }).withRules(['color-contrast-enhanced']).analyze();
  expect(aaa.violations.map(v => v.id), `AAA contrast on ${label}`).toEqual([]);
}
for (const p of pages) {
  test(`hash route #/${p} renders and is accessible`, async ({ page }) => {
    await page.goto(`/#/${p}`);
    await expect(page.locator('h1#h')).toBeVisible(); await expect(page.locator('main h2').first()).toBeVisible();
    await a11y(page, `#/${p}`);
  });
  test(`static /${p}.html is accessible and has metadata`, async ({ page }) => {
    await page.goto(`/${p}.html`);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new RegExp(`${p}\\.html$`));
    await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /.+/);
    await expect(page.locator('a.skip')).toHaveCount(1);
    await a11y(page, `/${p}.html`);
  });
}
test('footer links on home reach the legal pages and keep browse link', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer >> text=Browse all open jobs')).toBeVisible();
  await page.click('footer >> text=Terms'); await expect(page.locator('h1')).toHaveText('Terms of Service');
});
for (const p of pages) {
  test(`R22 /${p}.html has no sideways scroll at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/${p}.html`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
}
