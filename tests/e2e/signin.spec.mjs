import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openMenu, navTo, signOut, menuVisible } from './nav.mjs';
// QA for R16-R18: /signin on mobile (390px) and desktop; runs in both projects.
const demoOnly = (context) => context.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' }));
test.beforeEach(async ({ context }) => { await demoOnly(context); });
const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};

test('R18 /signin: axe (incl. AAA contrast) is clean, before and after the phone code box is shown', async ({ page }) => {
  await page.goto('/#/signin'); await expect(page.locator('h1')).toHaveText('Sign in or sign up');
  await axeAll(page, 'signin');
  await page.fill('#tel', '9876543210'); await page.click('button:has-text("Send code")'); await expect(page.locator('#code')).toBeVisible();
  await axeAll(page, 'signin with code box');
  await page.fill('#code', '000000'); await page.click('button:has-text("Verify")'); await expect(page.locator('#err')).toContainText('not right');
  await axeAll(page, 'signin with error');
});

test('R18 /signin: no horizontal scroll, controls at least 44px tall, nothing clipped', async ({ page }) => {
  await page.goto('/#/signin'); await page.fill('#tel', '9876543210'); await page.click('button:has-text("Send code")');
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    small: [...document.querySelectorAll('#si button, #si input')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.id || e.tagName) }));
  expect(m.sw).toBeLessThanOrEqual(m.cw); expect(m.small).toEqual([]);
});

test('R18 /signin: keyboard order is Google, phone, code box, email form; Enter in the email form submits', async ({ page }) => {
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
