import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
// R28 account menu: the round initials button in the header opens Security (when passkeys are listed), Email notifications, Credits and Sign out.
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.abort()); });
const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).withRules(['label-content-name-mismatch']).analyze() // WCAG 2.5.3 rule is experimental in axe, so switch it on;
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const signIn = async (page) => {
  await page.goto('/#/signin'); await page.fill('#email', 'nia@x.com'); await page.click('.newname summary'); await page.fill('#name', 'Nia Vee'); await page.click('button:has-text("Send link")');
  await expect(page.locator('#acct-btn')).toBeVisible();
};
const btn = (page) => page.locator('#acct-btn');
const open = (page) => btn(page).getAttribute('aria-expanded');

test('signed out there is no account button; signed in it shows the initials and has a name', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await page.goto('/#/');
  await expect(btn(page)).toBeHidden();
  await signIn(page);
  await expect(btn(page)).toHaveText('NV'); await expect(btn(page)).toHaveAttribute('aria-label', 'NV, account menu for Nia Vee');
  await expect(btn(page)).toHaveAttribute('aria-controls', 'acct-menu'); expect(await open(page)).toBe('false');
  await expect(page.locator('#out')).toBeHidden();
  expect((await btn(page).boundingBox()).width).toBeGreaterThanOrEqual(44);
});

test('Enter and Space open and close; items are Email notifications, Credits, Sign out (no Security without passkeys)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await signIn(page);
  await btn(page).focus(); await page.keyboard.press('Enter'); expect(await open(page)).toBe('true');
  await expect(page.locator('#acct-menu a, #acct-menu button')).toHaveText(['Email notifications', 'Credits', 'Sign out']);
  await page.keyboard.press('Enter'); expect(await open(page)).toBe('false');
  await page.keyboard.press('Space'); expect(await open(page)).toBe('true');
  await expect(page.locator('#acct-menu a[href="#/security"]')).toHaveCount(0);
});

test('Security appears when passkeys are listed (demo mode lists them)', async ({ page, context }) => {
  await context.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const FIREBASE_CONFIG = null; export const INTERNATIONAL_PAYMENTS = false; export const SIGNIN_METHODS = ['email', 'passkey'];" }));
  await page.setViewportSize({ width: 390, height: 800 }); await signIn(page); await btn(page).click();
  await expect(page.locator('#acct-menu a, #acct-menu button')).toHaveText(['Security', 'Email notifications', 'Credits', 'Sign out']);
  await expect(page.locator('#acct-menu a[href="#/security"]')).toBeVisible();
});

test('Escape closes and returns focus to the button; outside click and Tab-away close; Menu and account are exclusive', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await signIn(page);
  await page.keyboard.press('Escape'); expect(await open(page)).toBe('false');
  await btn(page).click(); await page.locator('#acct-menu a').first().focus();
  await page.keyboard.press('Escape'); expect(await open(page)).toBe('false'); await expect(btn(page)).toBeFocused();
  await btn(page).click(); await page.locator('h1').click({ position: { x: 2, y: 2 } }); expect(await open(page)).toBe('false');
  await btn(page).click(); await page.click('#menu-btn');
  expect(await open(page)).toBe('false'); await expect(page.locator('#menu-btn')).toHaveAttribute('aria-expanded', 'true');
  await btn(page).click(); await expect(page.locator('#menu-btn')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#out').focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  expect(await open(page)).toBe('false');
});

test('Email notifications and Credits open their screens and close the menu; Sign out works by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 }); await signIn(page);
  await btn(page).click(); await page.click('#acct-menu >> text=Email notifications');
  await expect(page).toHaveURL(/#\/emails$/); await expect(page.locator('h1')).toBeFocused(); expect(await open(page)).toBe('false');
  await btn(page).click(); await expect(page.locator('#acct-menu a[aria-current="page"]')).toHaveText('Email notifications');
  await page.click('#acct-menu >> text=Credits'); await expect(page).toHaveURL(/#\/wallet$/);
  await expect(page.locator('h1')).toHaveText('Credits'); // wait for the page to draw: a late draw closes an open menu
  await btn(page).focus(); await page.keyboard.press('Enter');
  await page.locator('#out').focus(); await page.keyboard.press('Enter');
  await expect(btn(page)).toBeHidden(); await expect(page.locator('h1')).toContainText('Seriously');
});

test('desktop: account button is the last header item, after the credits pill; Tab follows that order; the open list stays on screen', async ({ page }) => {
  await signIn(page);
  for (const w of [1280, 1024, 768]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.goto('/#/');
    // The block moves when the width crosses 78rem (a media query change event): wait for it, as CI is slower than a laptop.
    const afterNav = () => page.evaluate(() => !!(document.getElementById('site-nav').compareDocumentPosition(document.getElementById('acct')) & Node.DOCUMENT_POSITION_FOLLOWING));
    await expect.poll(afterNav, { message: `account block placed for ${w}px` }).toBe(w >= 1248);
    const items = await page.evaluate(() => [...document.querySelectorAll('header.site a, header.site button')].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return { id: e.id, right: r.right, left: r.left, top: r.top }; }));
    const acct = items.find((i) => i.id === 'acct-btn'); expect(acct, `account button visible at ${w}`).toBeTruthy();
    if (w === 1280) {
      const pill = await page.locator('#nav-list .credit-pill').boundingBox();
      expect(acct.right, 'account button is the rightmost header item').toBeGreaterThanOrEqual(Math.max(...items.map((i) => i.right)) - 0.5);
      expect(acct.left, 'account button is after the credits pill').toBeGreaterThan(pill.x + pill.width);
      await page.locator('#nav-list a[href="#/wallet"]').focus(); await page.keyboard.press('Tab'); await expect(btn(page)).toBeFocused();
    }
    await btn(page).click(); const m = await page.locator('#acct-menu').boundingBox(); const bb = await btn(page).boundingBox();
    expect(m.x, `list inside left edge at ${w}`).toBeGreaterThanOrEqual(0); expect(m.x + m.width, `list inside right edge at ${w}`).toBeLessThanOrEqual(w);
    if (w === 1280) { expect(m.y).toBeGreaterThanOrEqual(bb.y + bb.height); expect(Math.abs((m.x + m.width) - (bb.x + bb.width))).toBeLessThan(4); }
    await btn(page).click();
  }
});

test('small screens: Menu then account button in one row, Tab goes Menu, account', async ({ page }) => {
  await signIn(page);
  for (const w of [390, 320]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.goto('/#/');
    await expect.poll(() => page.evaluate(() => !!(document.getElementById('site-nav').compareDocumentPosition(document.getElementById('acct')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(false);
    const m = await page.locator('#menu-btn').boundingBox(); const a = await btn(page).boundingBox();
    expect(a.x).toBeGreaterThan(m.x + m.width - 1); expect(Math.abs(a.y - m.y)).toBeLessThan(12); expect(a.x + a.width).toBeLessThanOrEqual(w);
    await page.locator('#menu-btn').focus(); await page.keyboard.press('Tab'); await expect(btn(page)).toBeFocused();
  }
});

test('the home quick links stay', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await signIn(page); await page.goto('/#/');
  await expect(page.locator('.quick a', { hasText: 'Email updates' })).toBeVisible(); await expect(page.locator('.quick a', { hasText: 'Credits' })).toBeVisible();
});

for (const scheme of ['light', 'dark']) {
  test(`axe AAA ${scheme}: account menu open at 320, 390, desktop and 320 with 200% text; no sideways scroll`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme }); await signIn(page);
    for (const [w, big] of [[320, false], [390, false], [1280, false], [320, true]]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.goto('/#/');
      if (big) await page.addStyleTag({ content: 'html{font-size:200%}' });
      await expect(page.locator('h1')).toBeVisible();
      await axeAll(page, `${scheme} ${w} closed`);
      await btn(page).click(); await expect(page.locator('#acct-menu')).toBeVisible();
      await axeAll(page, `${scheme} ${w}${big ? ' 200%' : ''} open`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `scroll ${w}${big ? ' 200%' : ''}`).toBeLessThanOrEqual(w);
      const r = await page.locator('#acct-menu').boundingBox(); if (w >= 1280) { const bb = await btn(page).boundingBox(); expect(Math.abs((r.x + r.width) - (bb.x + bb.width)), 'list right edge lines up with its button').toBeLessThan(4); expect(r.y).toBeLessThan(bb.y + bb.height + 12); }
       expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(w + 1);
      await btn(page).click(); // close again: same-hash goto does not reload
    }
  });
}
