import { test, expect } from '@playwright/test';
// R23 QA: no layout shift from the strip at 320px, where the numbers wrap to two lines (CSS reserves the two-line height below 22rem).
test.beforeEach(async ({ context }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own viewport');
  await context.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' }));
});
test('no layout shift from the strip at 320px when the numbers arrive late', async ({ page, context }) => {
  await context.route('**/js/store.js', async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, body: (await r.text()).replace('siteStats() { return this.publicStats(); },', 'async siteStats() { await new Promise((ok) => setTimeout(ok, 1500)); return this.publicStats(); },') }); });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/#/'); await page.evaluate(() => localStorage.setItem('jb_demo_v1', JSON.stringify({ users: {}, jobs: [], apps: [], talent: [], invites: [], session: null, stats: { jobsPosted: 1240, offersMade: 123456 } })));
  await page.addInitScript(() => { window.__cls = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__cls.push({ t: e.startTime, v: e.value }); }).observe({ type: 'layout-shift', buffered: true }); });
  await page.reload(); await page.waitForTimeout(800); const t0 = await page.evaluate(() => performance.now());
  await expect(page.locator('section.stats')).toBeVisible({ timeout: 4000 }); await page.waitForTimeout(500);
  expect(await page.evaluate((t) => window.__cls.filter((e) => e.t > t).reduce((a, e) => a + e.v, 0), t0)).toBe(0);
});
