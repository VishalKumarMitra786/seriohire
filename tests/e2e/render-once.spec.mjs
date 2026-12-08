import { test, expect } from '@playwright/test';
import { signOut, openMenu, menuVisible } from './nav.mjs';
// R21: one action draws the next page once. A second draw closed the Menu and pulled focus back to the heading.
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.abort()); });

// Counts page draws: each one replaces the children of #main.
const watch = (page) => page.evaluate(() => {
  window.__draws = 0;
  window.__watch?.disconnect();
  window.__watch = new MutationObserver((list) => { window.__draws += list.length; });
  window.__watch.observe(document.getElementById('main'), { childList: true });
});
const drawnOnce = async (page, heading, label) => {
  await expect(page.locator('h1')).toHaveText(heading);
  await page.waitForTimeout(300); // a second draw would land within this
  expect(await page.evaluate(() => window.__draws), `${label}: page draws`).toBe(1);
};

test('R21 sign in, post a job, apply and sign out each draw the next page once', async ({ page }) => {
  const signIn = async (email, name) => {
    await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', name);
    await watch(page); await page.click('button:has-text("Send link")');
  };
  await signIn('once-a@x.com', 'Asha'); await drawnOnce(page, 'Hi, Asha', 'sign in');

  await page.goto('/#/post'); await page.fill('#t', 'Cook'); await page.fill('#l', 'Pune');
  await watch(page); await page.click('button:has-text("Post job")');
  await drawnOnce(page, 'My jobs', 'post job');
  await openMenu(page);
  if (await menuVisible(page)) await expect(page.locator('#menu-btn')).toHaveAttribute('aria-expanded', 'true');
  await watch(page); await signOut(page);
  await drawnOnce(page, /Hire or get hired/, 'sign out');

  await signIn('once-b@x.com', 'Bina'); await drawnOnce(page, 'Hi, Bina', 'second sign in');
  await page.click('a[aria-label="Apply for Cook"]');
  await page.setInputFiles('#r', { name: 'resume.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await watch(page); await page.click('button:has-text("Submit application")');
  await drawnOnce(page, 'My applications', 'apply');

  // Sign out while already on the home address: no address change, still exactly one draw.
  await page.goto('/#/'); await expect(page.locator('h1')).toHaveText('Hi, Bina');
  await watch(page); await signOut(page);
  await drawnOnce(page, /Hire or get hired/, 'sign out on home');
});
