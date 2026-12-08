import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import { openMenu } from './nav.mjs';
// R23 site totals strip (docs/design/public-counter-and-inr.md part 1). Demo mode. One project only: viewports are set inside the tests.
const demoOnly = (ctx) => ctx.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' }));
test.beforeEach(async ({ context }, info) => { test.skip(info.project.name !== 'desktop', 'sets its own viewports'); await demoOnly(context); });
const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const seed = async (page, stats) => {
  await page.goto('/#/'); await page.evaluate((s) => localStorage.setItem('jb_demo_v1', JSON.stringify({ users: {}, jobs: [], apps: [], talent: [], invites: [], session: null, stats: s })), stats);
  await page.reload();
};
const signIn = async (page, email = 'asha@x.com', name = 'Asha Rao') => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', name); await page.click('button:has-text("Send link")');
  await expect(page.locator('header.site .credit:visible')).toBeVisible(); await page.goto('/#/'); await expect(page.locator('h1')).toContainText('Hi,');
};
const strip = (page) => page.locator('section.stats');
const text = async (page) => (await strip(page).innerText()).replace(/\s+/g, ' ').trim();

test('1240 and 123456: labels and en-IN numbers, one line of plain text, named region above the header', async ({ page }) => {
  await seed(page, { jobsPosted: 1240, offersMade: 123456 });
  await expect(strip(page)).toBeVisible();
  expect(await text(page)).toBe('Jobs posted 1,240 Offers made 1,23,456');
  await expect(page.getByRole('region', { name: 'Site totals' })).toHaveCount(1);
  await expect(page.locator('#stats-new')).toBeHidden();
  const dom = await page.evaluate(() => { const s = document.querySelector('section.stats'); return { before: s.nextElementSibling.matches('header.site'), skipFirst: s.previousElementSibling.matches('a.skip'), inHeader: !!s.closest('header'), inMain: !!s.closest('main'), pos: getComputedStyle(s).position,
    live: s.querySelectorAll('[aria-live],[role=status],[role=alert]').length + (s.hasAttribute('aria-live') ? 1 : 0), focusable: s.querySelectorAll('a,button,input,select,textarea,[tabindex]').length, role: s.getAttribute('role') }; });
  expect(dom).toMatchObject({ before: true, skipFirst: true, inHeader: false, inMain: false, pos: 'static', live: 0, focusable: 0, role: null });
  await expect(page.locator('header.site')).toHaveCSS('position', 'sticky'); // header unchanged on desktop
  expect(await text(page)).not.toMatch(/\b(hired|placed|successful|filled)\b/i);
});

test('0 and 0: the honest invitation and no numbers; 1 shows as 1; a zero is never shown', async ({ page }) => {
  await seed(page, { jobsPosted: 0, offersMade: 0 });
  expect(await text(page)).toBe('We have just opened. Be the first to post.');
  await expect(page.locator('#stats-body')).toBeHidden();
  await seed(page, { jobsPosted: 1, offersMade: 1 }); expect(await text(page)).toBe('Jobs posted 1 Offers made 1');
  await seed(page, { jobsPosted: 42, offersMade: 0 }); expect(await text(page)).toBe('Jobs posted 42');
  await seed(page, { jobsPosted: 0, offersMade: 12 }); expect(await text(page)).toBe('Offers made 12');
  await seed(page, { jobsPosted: 7, offersMade: 3 }); expect(await text(page)).toBe('Jobs posted 7 Offers made 3');
});

test('bad data hides the strip: no error text, no zero, page works, no console error', async ({ page }) => {
  const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(String(e)));
  await seed(page, { jobsPosted: -1, offersMade: 0 });
  await expect(strip(page)).toBeHidden(); await expect(strip(page)).toHaveAttribute('data-state', 'off');
  await expect(page.locator('h1')).toBeVisible(); expect(await page.locator('body').innerText()).not.toContain('Jobs posted');
  expect(errs).toEqual([]);
});

test('the strip is on every page and is not re-rendered or announced on route changes', async ({ page }) => {
  await seed(page, { jobsPosted: 5, offersMade: 2 }); await expect(strip(page)).toBeVisible(); // wait for the one write before watching
  await page.evaluate(() => { window.__mut = 0; new MutationObserver((m) => { window.__mut += m.length; }).observe(document.querySelector('section.stats'), { subtree: true, childList: true, characterData: true, attributes: true }); });
  for (const r of ['#/terms', '#/privacy', '#/signin', '#/refunds']) { await page.goto('/' + r); await expect(strip(page)).toBeVisible(); expect(await text(page)).toBe('Jobs posted 5 Offers made 2'); }
  expect(await page.evaluate(() => window.__mut)).toBe(0);
});

test('focus order is unchanged: skip link first, then the brand; nothing in the strip takes focus; skip link still works', async ({ page }) => {
  await seed(page, { jobsPosted: 5, offersMade: 2 });
  await page.focus('header.site a.brand');
  await page.keyboard.press('Shift+Tab'); await expect(page.locator('a.skip')).toBeFocused(); // nothing between the skip link and the brand
  await page.keyboard.press('Enter'); await expect(page).toHaveURL(/#main$/);
});

test('no layout shift when the numbers arrive late: space is reserved, nothing visible or announced before', async ({ page, context }) => {
  await context.route('**/js/store.js', async (route) => { const r = await route.fetch(); const body = (await r.text()).replace('siteStats() { return this.publicStats(); },', 'async siteStats() { await new Promise((ok) => setTimeout(ok, 1500)); return this.publicStats(); },'); await route.fulfill({ response: r, body }); });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/#/'); await page.evaluate(() => localStorage.setItem('jb_demo_v1', JSON.stringify({ users: {}, jobs: [], apps: [], talent: [], invites: [], session: null, stats: { jobsPosted: 1240, offersMade: 310 } })));
    await page.addInitScript(() => { window.__cls = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls.push({ t: e.startTime, v: e.value }); }).observe({ type: 'layout-shift', buffered: true }); });
    await page.reload();
    await expect(strip(page)).toHaveAttribute('data-state', 'load'); await expect(strip(page)).toBeHidden(); // visibility:hidden: not seen, not read
    const h0 = await page.evaluate(() => ({ strip: document.querySelector('section.stats').getBoundingClientRect().height, header: document.querySelector('header.site').getBoundingClientRect().top }));
    expect(h0.strip).toBeGreaterThanOrEqual(34);
    await page.waitForTimeout(800); const t0 = await page.evaluate(() => performance.now());
    await expect(strip(page)).toBeVisible({ timeout: 4000 }); await page.waitForTimeout(500);
    const h1 = await page.evaluate(() => ({ strip: document.querySelector('section.stats').getBoundingClientRect().height, header: document.querySelector('header.site').getBoundingClientRect().top }));
    expect(h1).toEqual(h0);
    const late = await page.evaluate((t) => window.__cls.filter((e) => e.t > t).reduce((a, e) => a + e.v, 0), t0);
    expect(late, `layout shift after the numbers arrive at ${width}px`).toBe(0);
  }
});

for (const [scheme, width] of [['light', 320], ['dark', 320], ['light', 390], ['dark', 390], ['light', 1280], ['dark', 1280]]) {
  test(`axe AAA, signed out and signed in, ${scheme} ${width}px: many, one and the invitation`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 }); await page.emulateMedia({ colorScheme: scheme });
    for (const [s, label] of [[{ jobsPosted: 1240, offersMade: 123456 }, 'many'], [{ jobsPosted: 1, offersMade: 1 }, 'one'], [{ jobsPosted: 0, offersMade: 0 }, 'invitation']]) {
      await seed(page, s); await expect(strip(page)).toBeVisible();
      await axeAll(page, `signed out ${label} ${scheme} ${width}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); // no sideways scroll
    }
    await seed(page, { jobsPosted: 1240, offersMade: 123456 }); await signIn(page); await expect(strip(page)).toBeVisible();
    await axeAll(page, `signed in home ${scheme} ${width}`);
    await page.goto('/#/wallet'); await expect(page.locator('h1')).toBeVisible(); await expect(strip(page)).toBeVisible(); await axeAll(page, `signed in wallet ${scheme} ${width}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('400% zoom equivalent (320 CSS px wide, WCAG reflow width): strip wraps, nothing clipped', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 }); await seed(page, { jobsPosted: 1240, offersMade: 123456 });
  expect(await page.evaluate(() => { const s = document.querySelector('section.stats'); return s.scrollWidth <= s.clientWidth; })).toBe(true);
});

test('end to end counting: a post and the first Offered change the numbers on reload; toggling does not', async ({ page }) => {
  fs.writeFileSync('/tmp/r23-resume.pdf', '%PDF-1.4 test');
  const quick = async (email, name) => { await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', name); await page.click('button:has-text("Send link")'); await expect(page.locator('header.site .credit:visible')).toBeVisible(); };
  const out = async () => { await openMenu(page); await page.click('#out'); };
  await seed(page, { jobsPosted: 0, offersMade: 0 });
  await quick('boss@x.com', 'Pia');
  await page.goto('/#/post'); await page.fill('#t', 'Cook'); await page.fill('#l', 'Pune'); await page.fill('#d', 'Cook lunch for ten people.'); await page.click('button:has-text("Post job")');
  await expect(page.locator('h1')).toHaveText('My jobs'); await page.reload(); expect(await text(page)).toBe('Jobs posted 1');
  await out(); await quick('dev@y.com', 'Sam');
  await page.goto('/#/'); await page.click('.btn:has-text("Apply") >> nth=0'); await page.setInputFiles('#r', '/tmp/r23-resume.pdf'); await page.click('button:has-text("Submit application")');
  await expect(page.locator('.badge')).toHaveText('Applied'); await out(); await quick('boss@x.com', 'Pia');
  await page.goto('/#/myjobs'); await page.selectOption('select[data-app]', 'offered');
  await page.reload(); expect(await text(page)).toBe('Jobs posted 1 Offers made 1');
  await page.selectOption('select[data-app]', 'rejected'); await page.selectOption('select[data-app]', 'offered'); await page.selectOption('select[data-app]', 'interview'); await page.selectOption('select[data-app]', 'offered');
  await page.reload(); expect(await text(page)).toBe('Jobs posted 1 Offers made 1');
});
