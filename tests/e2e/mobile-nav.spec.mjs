import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
// R21 compact header. Sizes are set per test (the project viewport only picks the default).
const demoOnly = (ctx) => ctx.route('**/js/config.local.js', (r) => r.abort());
test.beforeEach(async ({ context }) => { await demoOnly(context); });
const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const signIn = async (page) => {
  await page.goto('/#/signin'); await page.fill('#email', 'nav@x.com'); await page.click('.newname summary'); await page.fill('#name', 'Nia Vee'); await page.click('button:has-text("Send link")');
  await expect(page.locator('#hdr-credits')).toHaveCount(1); await page.waitForSelector('#acct-btn', { state: 'visible' });
};
const menu = (page) => page.locator('#menu-btn');
const expanded = (page) => menu(page).getAttribute('aria-expanded');
const headerH = (page) => page.evaluate(() => document.querySelector('header.site').getBoundingClientRect().height);
const SIGNED_IN = ['Jobs', 'Find people', 'Post job', 'Post skills', 'My jobs', 'My applications'];

test('collapsed by default: Menu visible, links hidden and unreachable, header is one slim row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await page.goto('/#/');
  await expect(menu(page)).toHaveText('Menu'); expect(await expanded(page)).toBe('false');
  await expect(menu(page)).toHaveAttribute('aria-controls', 'site-nav');
  await expect(page.locator('#site-nav')).toBeHidden();
  expect(await headerH(page)).toBeLessThanOrEqual(64);
  await expect(page.locator('#hdr-credits')).toBeHidden(); // signed out
  await expect(page.getByRole('link', { name: 'Jobs', exact: true })).toHaveCount(0);
});

test('open and close with click, Enter and Space; label never changes; links pushed down in flow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await signIn(page); await page.goto('/#/');
  const mainTop = () => page.evaluate(() => document.getElementById('main').getBoundingClientRect().top);
  const closedTop = await mainTop();
  await menu(page).click(); expect(await expanded(page)).toBe('true'); await expect(menu(page)).toHaveText('Menu');
  expect(await mainTop()).toBeGreaterThan(closedTop + 200);
  for (const name of SIGNED_IN) await expect(page.locator('#site-nav').getByText(name, { exact: true })).toBeVisible();
  await expect(page.locator('#out')).toBeHidden(); // R28: Sign out lives in the account menu
  await expect(page.locator('#site-nav select')).toHaveCount(0); // R24: no Display currency
  await menu(page).click(); expect(await expanded(page)).toBe('false');
  await menu(page).focus(); await page.keyboard.press('Enter'); expect(await expanded(page)).toBe('true');
  await page.keyboard.press('Enter'); expect(await expanded(page)).toBe('false');
  await page.keyboard.press('Space'); expect(await expanded(page)).toBe('true');
});

test('signed out menu holds Jobs and Sign in only (R24: no currency)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await page.goto('/#/'); await menu(page).click();
  await expect(page.locator('#site-nav li')).toHaveCount(2);
  await expect(page.locator('#site-nav a')).toHaveText(['Jobs', 'Sign in']);
  await expect(page.locator('#site-nav select')).toHaveCount(0); await expect(page.getByText('Display currency')).toHaveCount(0);
});

test('Escape returns focus to Menu only when focus was inside; no-op when closed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await page.goto('/#/');
  await page.keyboard.press('Escape'); expect(await expanded(page)).toBe('false');
  await menu(page).click(); await page.locator('#site-nav a').first().focus();
  await page.keyboard.press('Escape'); expect(await expanded(page)).toBe('false'); await expect(menu(page)).toBeFocused();
  await menu(page).click(); await page.locator('#main a, #main button, #main input').first().focus();
  const outside = await page.evaluate(() => document.activeElement.outerHTML);
  await page.keyboard.press('Escape'); expect(await expanded(page)).toBe('false');
  expect(await page.evaluate(() => document.activeElement.outerHTML)).toBe(outside);
  await expect(menu(page)).not.toBeFocused();
});

test('choosing a link closes the panel and puts focus on Menu (also for the current page); Sign out works', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await signIn(page); await page.goto('/#/');
  await menu(page).click(); await page.locator('#site-nav').getByText('Post job', { exact: true }).click();
  expect(await expanded(page)).toBe('false'); await expect(page).toHaveURL(/#\/post$/);
  await expect(page.locator('h1')).toBeFocused(); // router moves focus to the h1 after hashchange
  await menu(page).click(); await page.locator('#site-nav a[aria-current="page"]').first().focus();
  await page.locator('#site-nav a', { hasText: 'Post job' }).click(); // same page: no hashchange
  expect(await expanded(page)).toBe('false'); await expect(menu(page)).toBeFocused();
  await page.click('#acct-btn'); await page.click('#out');
  expect(await expanded(page)).toBe('false'); await expect(page.locator('#hdr-credits')).toBeHidden();
  await expect(page.locator('h1')).toContainText('Seriously');
});

const intlOn = (ctx) => ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const FIREBASE_CONFIG = null; export const INTERNATIONAL_PAYMENTS = true; export const SIGNIN_METHODS = [\'email\'];' }));
test('R5 under INTERNATIONAL_PAYMENTS=true: changing currency keeps the panel open and focus on the select', async ({ page, context }) => {
  await intlOn(context);
  await page.setViewportSize({ width: 390, height: 800 }); await page.goto('/#/'); await menu(page).click();
  await page.selectOption('#vc', 'USD');
  expect(await expanded(page)).toBe('true'); await expect(page.locator('#vc')).toBeFocused(); await expect(page.locator('#vc')).toHaveValue('USD');
});

test('R24 no currency select or "Display currency" at 390px or desktop, signed in or out', async ({ page }) => {
  for (const w of [390, 1280]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.goto('/#/');
    if (w < 1248) await menu(page).click();
    await expect(page.locator('select#vc, select.vc')).toHaveCount(0); await expect(page.getByText('Display currency')).toHaveCount(0);
  }
  await signIn(page);
  for (const w of [390, 1280]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.goto('/#/');
    if (w < 1248) await menu(page).click();
    await expect(page.locator('select#vc, select.vc')).toHaveCount(0); await expect(page.getByText('Display currency')).toHaveCount(0);
    await expect(page.locator('#site-nav li')).toHaveCount(7);
  }
});

test('R24 keyboard order has no gap where the dropdown was (desktop, signed in)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 }); await signIn(page); await page.goto('/#/post');
  await page.locator('#site-nav a').first().focus();
  const seen = [];
  for (let i = 0; i < 9; i++) { seen.push(await page.evaluate(() => document.activeElement.textContent.trim().replace(/\s+/g, ' '))); await page.keyboard.press('Tab'); }
  const out = seen.findIndex(t => /My applications/.test(t)); expect(out).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.activeElement.tagName), 'no select in the tab order').not.toBe('SELECT');
  expect(seen.slice(0, out + 1).every(t => t.length > 0), 'no empty stop').toBe(true);
});

test('hashchange closes; resize up resets and back shows it closed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await page.goto('/#/'); await menu(page).click();
  await page.evaluate(() => { location.hash = '#/terms'; }); await expect(page.locator('h1')).toBeVisible(); expect(await expanded(page)).toBe('false');
  await menu(page).click(); expect(await expanded(page)).toBe('true');
  await page.setViewportSize({ width: 1400, height: 800 });
  await expect(menu(page)).toBeHidden(); await expect(page.locator('#site-nav')).toBeVisible(); await expect(menu(page)).toHaveAttribute('aria-expanded', 'false'); // matchMedia change fires async
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(menu(page)).toBeVisible(); await expect(page.locator('#site-nav')).toBeHidden();
});

test('one credit pill is exposed at a time and it matches the wallet', async ({ page }) => {
  await signIn(page);
  for (const [w, label] of [[390, 'narrow'], [1400, 'wide']]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.goto('/#/');
    await expect(page.locator('header.site .credit-pill:visible'), label).toHaveCount(1);
    const name = await page.getByRole('link', { name: /credits?$/ }).filter({ has: page.locator('.credit-pill') }).count();
    expect(name, `${label}: one accessible credit link`).toBe(1);
  }
  await page.setViewportSize({ width: 390, height: 800 }); await page.click('#hdr-credits'); await expect(page.locator('h1')).toHaveText('Credits');
  await expect(page.locator('#hdr-credits')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#hdr-credits .credit')).toHaveText(await page.locator('.balance .credit, main .credit').first().innerText());
});

test('header height at 390 and 320 (signed in and out) and no sideways scroll', async ({ page }) => {
  for (const signed of [false, true]) {
    if (signed) await signIn(page);
    for (const [w, max] of [[390, 64], [320, 120]]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.goto('/#/');
      expect(await headerH(page), `${signed} ${w}`).toBeLessThanOrEqual(max);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `scroll ${w}`).toBeLessThanOrEqual(w);
      await menu(page).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `open scroll ${w}`).toBeLessThanOrEqual(w);
      await menu(page).click();
    }
  }
});

test('not sticky under 78rem; sticky from 78rem with scroll-padding at least the header height', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1000, height: 800 }); await page.goto('/#/');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('header.site')).position)).toBe('static');
  for (const w of [1250, 1280]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.goto('/#/');
    await expect(menu(page)).toBeHidden();
    const m = await page.evaluate(() => ({ pos: getComputedStyle(document.querySelector('header.site')).position, h: document.querySelector('header.site').getBoundingClientRect().height, sp: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) }));
    expect(m.pos).toBe('sticky'); expect(m.sp).toBeGreaterThanOrEqual(m.h);
  }
});

test('desktop: focused element is never under the sticky header while tabbing a long page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 }); await signIn(page);
  await page.goto('/#/');
  // Add enough jobs to scroll, then tab through everything.
  await page.evaluate(() => { const m = document.getElementById('main'); for (let i = 0; i < 30; i++) m.insertAdjacentHTML('beforeend', `<p><a href="#/x${i}">Filler link ${i}</a></p>`); });
  const hh = await headerH(page);
  await page.locator('header.site a.brand').focus();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => { const e = document.activeElement; return { top: e.getBoundingClientRect().top, inHeader: !!e.closest('header.site') || e.classList.contains('skip'), end: e === document.body || !!e.closest('footer') }; });
    if (r.end) break;
    if (!r.inHeader) expect(r.top, `tab ${i}`).toBeGreaterThanOrEqual(hh - 1);
  }
});

test('keyboard tab order on narrow: brand, credits, Menu, then panel links when open', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await signIn(page); await page.goto('/#/'); await page.reload(); await expect(page.locator('h1')).toBeVisible();
  const seq = async (n) => { const out = []; for (let i = 0; i < n; i++) { await page.keyboard.press('Tab'); out.push(await page.evaluate(() => document.activeElement.id || document.activeElement.className || document.activeElement.textContent.trim())); } return out; };
  await page.locator('a.skip').focus(); expect(await seq(4)).toEqual(['brand', 'hdr-credits', 'menu-btn', 'acct-btn']);
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Enter'); // R28: the account button sits between Menu and the panel
  expect(await seq(4)).toEqual(['acct-btn', 'Jobs', 'Find people', 'Post job']);
  // closed: after Menu the next stop is in main, not the panel
  await menu(page).focus(); await page.keyboard.press('Enter'); expect(await expanded(page)).toBe('false');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement.closest('#site-nav'))).toBe(false);
});

for (const scheme of ['light', 'dark']) for (const signed of [false, true]) {
  test(`axe AAA ${scheme}, ${signed ? 'signed in' : 'signed out'}: 320, 390, desktop; menu closed and open`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    if (signed) await signIn(page);
    for (const w of [320, 390, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.goto('/#/');
      await expect(page.locator('h1')).toBeVisible();
      await axeAll(page, `${scheme} ${w} closed`);
      if (w < 1248) { await menu(page).click(); await axeAll(page, `${scheme} ${w} open`); await menu(page).click(); }
    }
  });
}
