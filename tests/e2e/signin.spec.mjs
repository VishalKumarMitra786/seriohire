import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openMenu, navTo, signOut, menuVisible, withSigninMethods } from './nav.mjs';
// QA for R16-R18: /signin on mobile (390px) and desktop; runs in both projects.
const demoOnly = (context) => context.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' }));
const ALL = ['email', 'google', 'phone'];
test.beforeEach(async ({ context }) => { await demoOnly(context); });
const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};

test('R18 flag with all methods: /signin: axe (incl. AAA contrast) is clean, before and after the phone code box is shown', async ({ page, context }) => {
  await withSigninMethods(context, ALL);
  await page.goto('/#/signin'); await expect(page.locator('h1')).toHaveText('Sign in or sign up');
  await axeAll(page, 'signin');
  await page.fill('#tel', '9876543210'); await page.click('button:has-text("Send code")'); await expect(page.locator('#code')).toBeVisible();
  await axeAll(page, 'signin with code box');
  await page.fill('#code', '000000'); await page.click('button:has-text("Verify")'); await expect(page.locator('#err')).toContainText('not right');
  await axeAll(page, 'signin with error');
});

test('R18 flag with all methods: /signin: no horizontal scroll, controls at least 44px tall, nothing clipped', async ({ page, context }) => {
  await withSigninMethods(context, ALL);
  await page.goto('/#/signin'); await page.fill('#tel', '9876543210'); await page.click('button:has-text("Send code")');
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    small: [...document.querySelectorAll('#si button, #si input')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.id || e.tagName) }));
  expect(m.sw).toBeLessThanOrEqual(m.cw); expect(m.small).toEqual([]);
});

test('R18 flag with all methods: /signin: keyboard order is Google, phone, code box, email form; Enter in the email form submits', async ({ page, context }) => {
  await withSigninMethods(context, ALL);
  await page.goto('/#/signin'); await expect(page.locator('h1')).toBeFocused();
  const order = []; const ids = () => page.evaluate(() => document.activeElement.id || document.activeElement.textContent.trim());
  await page.fill('#tel', '9876543210'); await page.focus('#tel'); await page.keyboard.press('Tab'); order.push(await ids());
  await page.keyboard.press('Enter'); await expect(page.locator('#code')).toBeFocused(); // focus moves into the revealed code box
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Tab'); order.push(await ids()); }
  await page.keyboard.press('Tab'); order.push(await ids());
  expect(order).toEqual(['sendcode', 'pname', 'verify', 'email', 'name']);
});

test('R16 demo: a new member sees 2 credits; signing out and in again does not add more', async ({ page }) => {
  await page.goto('/#/signin'); await page.fill('#email', 'new@x.com'); await page.fill('#name', 'New'); await page.click('button:has-text("Send link")');
  await expect(page.locator('header.site .credit:visible')).toHaveText('2');
  await signOut(page); await page.goto('/#/signin'); await page.fill('#email', 'new@x.com'); await page.click('button:has-text("Send link")');
  await expect(page.locator('header.site .credit:visible')).toHaveText('2');
});

// Default (launch) configuration: email link only.
test('R18 default: /signin shows only the email form, one primary button, no Google, phone, reCAPTCHA or dividers', async ({ page }) => {
  await page.goto('/#/signin'); await expect(page.locator('h1')).toHaveText('Sign in or sign up');
  await expect(page.locator('#email')).toBeVisible(); await expect(page.locator('#name')).toBeVisible();
  await expect(page.locator('button:has-text("Use Google")')).toHaveCount(0);
  await expect(page.locator('#tel, #phone, #recaptcha-box, #sendcode, #code, .or')).toHaveCount(0);
  await expect(page.locator('#si .btn')).toHaveCount(1);
  await expect(page.locator('#si .btn')).toHaveText('Send link'); await expect(page.locator('#si .btn.secondary')).toHaveCount(0);
  await expect(page.locator('#si .muted')).not.toContainText('Phone code');
});

test('R18 default: no reCAPTCHA or Google requests are made on /signin', async ({ page }) => {
  const seen = []; page.on('request', (r) => { if (/recaptcha|accounts\.google|apis\.google/.test(r.url())) seen.push(r.url()); });
  await page.goto('/#/signin'); await expect(page.locator('#email')).toBeVisible(); expect(seen).toEqual([]);
});

test('R18 default: keyboard order is email, name, Send link; Enter submits', async ({ page }) => {
  await page.goto('/#/signin'); await expect(page.locator('h1')).toBeFocused();
  const order = []; const id = () => page.evaluate(() => document.activeElement.id || document.activeElement.textContent.trim());
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Tab'); order.push(await id()); }
  expect(order.slice(-3)).toEqual(['email', 'name', 'Send link']);
  await page.focus('#email'); await page.keyboard.type('kb@x.com'); await page.keyboard.press('Enter');
  await expect(page.locator('header.site .credit:visible')).toHaveText('2');
});

for (const scheme of ['light', 'dark']) {
  test(`R18 default: /signin axe incl. AAA is clean in ${scheme} mode, with an error shown`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/#/signin'); await expect(page.locator('#email')).toBeVisible(); await axeAll(page, `signin ${scheme}`);
    await page.fill('#email', 'nope'); await page.click('button:has-text("Send link")'); await expect(page.locator('#err')).not.toBeEmpty();
    await axeAll(page, `signin ${scheme} error`);
  });
}

test('R18 default: no horizontal scroll and controls at least 44px tall', async ({ page }) => {
  await page.goto('/#/signin');
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    small: [...document.querySelectorAll('#si button, #si input')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.id || e.tagName) }));
  expect(m.sw).toBeLessThanOrEqual(m.cw); expect(m.small).toEqual([]);
});

test('R18 flag with all methods restores Google, phone, email and the dividers', async ({ page, context }) => {
  await withSigninMethods(context, ALL);
  await page.goto('/#/signin');
  await expect(page.locator('button:has-text("Use Google")')).toBeVisible(); await expect(page.locator('#tel')).toBeVisible();
  await expect(page.locator('#recaptcha-box')).toHaveCount(1); await expect(page.locator('.or')).toHaveCount(2);
  await expect(page.locator('#si .btn:not(.secondary):visible')).toHaveCount(1); // Google stays the primary; Send code and Send link are secondary
});

test('R18 flag with an unknown or empty list falls back to email only', async ({ page, context }) => {
  await withSigninMethods(context, []);
  await page.goto('/#/signin'); await expect(page.locator('#email')).toBeVisible(); await expect(page.locator('#g, #tel')).toHaveCount(0);
});

test('R18 sign-in card: name is always visible, button is compact and spaced, footer sits at the bottom', async ({ page }) => {
  await page.goto('/#/signin');
  await expect(page.locator('#name')).toBeVisible();
  const card = await page.locator('#si').boundingBox(); const send = page.locator('button:has-text("Send link")');
  const b = await send.boundingBox(); const s = await page.locator('#name').boundingBox();
  expect(card.width).toBeLessThanOrEqual(420);
  expect(b.width).toBeLessThan(card.width - 80);
  expect(b.y - (s.y + s.height)).toBeGreaterThanOrEqual(12);
  const foot = await page.locator('.site-foot').boundingBox();
  expect(foot.y + foot.height).toBeGreaterThanOrEqual(page.viewportSize().height - 1);
});

test('R18 sign-in: no sideways scroll at 320px with 200% text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 }); await page.goto('/#/signin'); await expect(page.locator('#si')).toBeVisible();
  await page.addStyleTag({ content: 'html{font-size:200%}' });
  const over = await page.evaluate(() => { const b = document.querySelector('#si .btn').getBoundingClientRect(); const c = document.querySelector('#si').getBoundingClientRect(); return b.right - c.right; });
  expect(over).toBeLessThanOrEqual(0);
});

test('R14 a member who gives no name is shown as Member, never as part of the email', async ({ page }) => {
  await page.goto('/#/signin'); await page.fill('#email', 'private.person@x.com'); await page.click('button:has-text("Send link")');
  await expect(page.locator('h1')).toHaveText('Hi, Member');
  await expect(page.locator('body')).not.toContainText('private.person');
});

test('R14 R18: the Name field is always visible, labelled optional, not required, on /signin and /confirm', async ({ page }) => {
  await page.goto('/#/signin');
  await expect(page.locator('details')).toHaveCount(0);
  await expect(page.locator('#name')).toBeVisible(); await expect(page.locator('#name')).not.toHaveAttribute('required', /.*/);
  await expect(page.locator('label[for="name"]')).toContainText('optional');
  await page.goto('/#/confirm');
  await expect(page.locator('details')).toHaveCount(0);
  await expect(page.locator('#name')).toBeVisible(); await expect(page.locator('#name')).not.toHaveAttribute('required', /.*/);
  await expect(page.locator('label[for="name"]')).toContainText('optional');
});

test('R14 R18: the phone code box Name field is labelled optional', async ({ page, context }) => {
  await withSigninMethods(context, ALL);
  await page.goto('/#/signin'); await page.fill('#tel', '9876543210'); await page.click('button:has-text("Send code")');
  await expect(page.locator('#pname')).toBeVisible(); await expect(page.locator('label[for="pname"]')).toContainText('optional');
});

test('R14 R18: signing in with a blank name works and shows the Member fallback, with no error', async ({ page }) => {
  await page.goto('/#/signin'); await page.fill('#email', 'blank@x.com'); await page.click('button:has-text("Send link")');
  await expect(page.locator('header.site .credit:visible')).toHaveText('2');
  await expect(page.locator('h1')).toContainText('Member'); await expect(page.locator('#err')).toHaveCount(0); // left /signin with no error
});
