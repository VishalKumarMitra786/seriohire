import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openMenu, openAccount } from './nav.mjs';
// R23 home page totals: two calendar cards, Jobs and Applicants (docs/design/DESIGN-SYSTEM.md). Demo mode. One project: viewports are set inside.
const demoOnly = (ctx) => ctx.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' }));
test.beforeEach(async ({ context }, info) => { test.skip(info.project.name !== 'desktop', 'sets its own viewports'); await demoOnly(context); });
const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const db = (stats) => JSON.stringify({ users: {}, jobs: [], apps: [], talent: [], invites: [], session: null, stats: { offersMade: 0, ...stats } });
const seed = async (page, stats) => { await page.goto('/#/'); await page.evaluate((v) => localStorage.setItem('jb_demo_v1', v), db(stats)); await page.reload(); await expect(page.locator('h1')).toBeVisible(); };
const quick = async (page, email, name) => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', name); await page.click('button:has-text("Send link")');
  await expect(page.locator('header.site .credit:visible')).toBeVisible();
};
const box = (page) => page.locator('section.stats');
const text = async (page) => (await box(page).innerText()).replace(/\s+/g, ' ').trim();
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const MANY = { jobsPosted: 1240, applicants: 123456 };

test('visitor home: two cards in the hero with Jobs and Applicants, en-IN numbers, plain static text', async ({ page }) => {
  await seed(page, { ...MANY, offersMade: 9 });
  await expect(page.locator('.hero section.stats')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Site totals' })).toHaveCount(1);
  await expect(page.locator('.cal dt')).toHaveText(['Jobs', 'Applicants']);
  await expect(page.locator('.cal dd')).toHaveText(['1,240', '1,23,456']);
  expect(await text(page)).toMatch(/Totals since we opened\.$/);
  expect(await page.locator('body').innerText()).not.toMatch(/offers made|jobs posted|just opened/i);
  const dom = await box(page).evaluate((s) => ({ live: s.querySelectorAll('[aria-live],[role]').length, focusable: s.querySelectorAll('a,button,input,select,textarea,[tabindex]').length, anim: [...s.querySelectorAll('*')].some((e) => getComputedStyle(e).animationName !== 'none') }));
  expect(dom).toEqual({ live: 0, focusable: 0, anim: false });
  await expect(page.locator('section.stats + header, header section.stats')).toHaveCount(0); // the old strip is gone
});

test('member home has the cards under the quick links; other pages and search results have none', async ({ page }) => {
  await seed(page, MANY); await quick(page, 'asha@x.com', 'Asha Rao');
  await page.goto('/#/'); await expect(page.locator('.welcome nav.quick + section.stats')).toBeVisible();
  for (const r of ['#/wallet', '#/post', '#/my', '#/terms', '#/privacy', '#/?q=cook&loc=']) { await page.goto('/' + r); await expect(page.locator('h1')).toBeVisible(); await expect(box(page), r).toHaveCount(0); }
  await openAccount(page); await page.click('#out'); await page.goto('/#/signin'); await expect(page.locator('#email')).toBeVisible(); await expect(box(page)).toHaveCount(0);
});

test('nothing yet: the invitation and no zero; 1 shows as 1; a zero card is not shown', async ({ page }) => {
  await seed(page, { jobsPosted: 0, applicants: 0 });
  await expect(page.locator('.stats-new')).toBeVisible(); expect(await text(page)).toBe('We have just opened. Be the first to post.');
  await seed(page, { jobsPosted: 1, applicants: 1 }); await expect(page.locator('.cal dd')).toHaveText(['1', '1']); await expect(page.locator('.stats-new')).toBeHidden();
  await seed(page, { jobsPosted: 42, applicants: 0 }); expect(await text(page)).toBe('Jobs 42 Totals since we opened.');
  await expect(page.locator('.cal:visible')).toHaveCount(1);
});

test('bad data: no cards, no error text, no zero, no console error', async ({ page }) => {
  const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(String(e)));
  await seed(page, { jobsPosted: -1, applicants: 0 });
  await expect(box(page)).toBeHidden();
  await page.goto('/#/terms'); await page.goto('/#/'); await expect(page.locator('#h')).toBeVisible(); await expect(box(page)).toHaveCount(0); // known to be off: not even a gap
  expect(errs).toEqual([]);
});

for (const [name, late] of [['numbers', MANY], ['one zero', { jobsPosted: 42, applicants: 0 }], ['nothing yet', { jobsPosted: 0, applicants: 0 }], ['failure', { jobsPosted: -1, applicants: 0 }]]) {
  test(`no layout shift when a slow read ends with ${name}: the page is usable and the space is already there`, async ({ page, context }) => {
    await context.route('**/js/store.js', async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, body: (await r.text()).replace('siteStats() { return this.publicStats(); },', 'async siteStats() { await new Promise((ok) => setTimeout(ok, 1500)); return this.publicStats(); },') }); });
    await page.addInitScript(() => { window.__cls = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__cls.push({ t: e.startTime, v: e.value }); }).observe({ type: 'layout-shift', buffered: true }); });
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 }); await seed(page, late);
      await expect(box(page)).toHaveAttribute('data-state', 'load'); await expect(box(page)).toBeHidden();
      const where = () => page.evaluate(() => ({ h: document.querySelector('section.stats').getBoundingClientRect().height, next: document.getElementById('how').getBoundingClientRect().top }));
      await page.waitForTimeout(400); // the page's own 200ms enter slide must be over before measuring
      const before = await where(); await page.waitForTimeout(300); const t0 = await page.evaluate(() => performance.now());
      await expect(box(page)).not.toHaveAttribute('data-state', 'load', { timeout: 4000 }); await page.waitForTimeout(300);
      expect(await where(), `${width}px`).toEqual(before);
      expect(await page.evaluate((t) => window.__cls.filter((e) => e.t > t).reduce((a, e) => a + e.v, 0), t0), `${width}px`).toBe(0);
    }
  });
}

for (const [scheme, width] of [['light', 320], ['dark', 320], ['light', 390], ['dark', 390], ['light', 1280], ['dark', 1280]]) {
  test(`axe AAA, signed out and signed in, ${scheme} ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 }); await page.emulateMedia({ colorScheme: scheme });
    for (const [s, label] of [[MANY, 'many'], [{ jobsPosted: 1, applicants: 0 }, 'one'], [{ jobsPosted: 0, applicants: 0 }, 'invitation']]) {
      await seed(page, s); await expect(box(page)).toBeVisible(); await axeAll(page, `signed out ${label} ${scheme} ${width}`);
      expect(await noSideways(page)).toBe(true);
    }
    await seed(page, MANY); await quick(page, 'asha@x.com', 'Asha Rao'); await page.goto('/#/'); await expect(box(page)).toBeVisible();
    await axeAll(page, `signed in home ${scheme} ${width}`); expect(await noSideways(page)).toBe(true);
  });
}

for (const width of [320, 390, 1280]) {
  test(`200% text at ${width}px: the home page does not scroll sideways and nothing is clipped in the cards`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 }); await seed(page, MANY);
    const check = async () => {
      await page.addStyleTag({ content: 'html{font-size:200%}' }); await expect(box(page)).toBeVisible();
      expect(await box(page).evaluate((s) => [s, ...s.querySelectorAll('dt,dd,.cal,p')].every((e) => e.scrollWidth <= e.clientWidth + 1))).toBe(true);
      expect(await noSideways(page)).toBe(true);
    };
    await check();
    await quick(page, 'asha@x.com', 'Asha Rao'); await page.goto('/#/'); await check();
  });
}

test('end to end counting: a post and a first application change the numbers on reload; a second application does not', async ({ page }) => {
  const pdf = { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') };
  const out = async () => { await openAccount(page); await page.click('#out'); };
  const post = async (title) => { await page.goto('/#/post'); await page.fill('#t', title); await page.fill('#l', 'Pune'); await page.fill('#d', 'Cook lunch for ten people.'); await page.click('button:has-text("Post job")'); await expect(page.locator('h1')).toHaveText('My jobs'); };
  const applyNth = async (n) => { await page.goto('/#/'); await page.locator('.cards .btn:has-text("Apply")').nth(n).click(); await page.setInputFiles('#r', pdf); await page.click('button:has-text("Submit application")'); await expect(page.locator('h1')).toHaveText('My applications'); };
  const home = async () => { await page.goto('/#/'); await page.reload(); await expect(box(page)).toBeVisible(); };
  await seed(page, { jobsPosted: 0, applicants: 0 });
  await quick(page, 'boss@x.com', 'Pia'); await post('Cook'); await post('Driver');
  await home(); expect(await text(page)).toBe('Jobs 2 Totals since we opened.');
  await out(); await quick(page, 'dev@y.com', 'Sam'); await applyNth(0);
  await home(); await expect(page.locator('.cal dd')).toHaveText(['2', '1']);
  await applyNth(1); await home(); await expect(page.locator('.cal dd')).toHaveText(['2', '1']);
});
