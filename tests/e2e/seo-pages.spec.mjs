import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// R22: the crawlable pages behind the site links (sitelinks). Every one must be accessible, keyboard operable and fit a 320px screen.
const pages = ['pricing', 'about', 'post-a-job', 'find-people'];
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.abort()); });
async function a11y(page, label) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map(v => v.id), `axe on ${label}`).toEqual([]);
  const aaa = await new AxeBuilder({ page }).withRules(['color-contrast-enhanced']).analyze();
  expect(aaa.violations.map(v => v.id), `AAA contrast on ${label}`).toEqual([]);
}
for (const p of pages) {
  for (const scheme of ['light', 'dark']) {
    test(`R22 /${p}.html is accessible (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`/${p}.html`);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new RegExp(`/${p}\\.html$`));
      await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /.{50,}/);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /og-image\.png$/);
      await expect(page.locator('a.skip')).toHaveCount(1);
      await a11y(page, `/${p}.html ${scheme}`);
    });
  }
  test(`R22 /${p}.html has no sideways scroll at 320px and its buttons are 44px tall`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/${p}.html`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    for (const b of await page.locator('main a.btn').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
  });
}
test('R22 skip link is the first tab stop and the footer links reach every page by keyboard', async ({ page }) => {
  await page.goto('/pricing.html');
  await page.keyboard.press('Tab'); await expect(page.locator('a.skip')).toBeFocused();
  for (const [name, href] of [['Pricing', '/pricing.html'], ['About', '/about.html'], ['Post a job', '/post-a-job.html'], ['Find people', '/find-people.html'], ['Contact', '/contact.html']]) {
    await expect(page.locator(`footer a:text-is("${name}")`)).toHaveAttribute('href', href);
  }
  await page.locator('footer a:text-is("About")').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toHaveText('About SerioHire');
});
test('R22 home footer links to the new pages and the page head has the share image', async ({ page }) => {
  await page.goto('/');
  for (const name of ['Pricing', 'About', 'Post a job', 'Find people']) await expect(page.locator(`footer a:text-is("${name}")`)).toBeVisible();
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /og-image\.png$/);
  await page.click('footer a:text-is("Pricing")'); await expect(page.locator('h1')).toHaveText('Pricing');
});