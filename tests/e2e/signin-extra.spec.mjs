import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openMenu, openAccount, withSigninMethods } from './nav.mjs';
// QA for R18 (email-only launch): link flow states with a stubbed Firebase-like store, entry points, 320px, flag edge cases.
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' })); });
const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const stub = (page, body) => page.route('**/js/data.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `
  export { STATUSES, LIMITS, RULES } from './store.js';
  export const store = { mode: 'firebase', canTestPay: false, init: async () => {}, refresh: async () => {}, session: () => null,
    listJobs: async () => [{ id: 'j1', title: 'Cook', location: 'Pune', description: 'Cook food', created: Date.now(), currency: 'INR', min: 1, max: 2 }], ...({${body}}) };` }));

test('R18 email link sent: confirmation is announced in a role=status region and the form stays usable', async ({ page }) => {
  await stub(page, `signIn: async ({ email }) => ({ pending: true, email })`);
  await page.goto('/#/signin'); await page.fill('#email', 'friend@ymail.com'); await page.press('#email', 'Enter');
  await expect(page.locator('#msg[role=status]')).toContainText('We sent a sign-in link to friend@ymail.com'); await expect(page.locator('#msg')).toContainText('Check your inbox and your spam folder'); await expect(page.locator('#msg')).toBeInViewport();
  await expect(page.locator('#err[role=alert]')).toBeEmpty();
  await axeAll(page, 'link sent');
});

test('R18 invalid email shows a role=alert message and no link is requested', async ({ page }) => {
  await stub(page, `signIn: async ({ email }) => { if (!/^\\S+@\\S+\\.\\S+$/.test(email)) throw new Error('Enter a valid email address.'); return { pending: true, email }; }`);
  await page.goto('/#/signin'); await page.fill('#email', 'nope'); await page.click('button:has-text("Send link")');
  await expect(page.locator('#err[role=alert]')).toHaveText('Enter a valid email address.'); await expect(page.locator('#msg')).toBeEmpty();
});

test('R18 expired or used link: /signin shows the message in a role=alert region', async ({ page }) => {
  await stub(page, `takeLinkError: (() => { let e = 'This sign-in link has expired or was already used. Request a new one.'; return () => { const x = e; e = ''; return x; }; })()`);
  await page.goto('/#/signin');
  await expect(page.locator('#err[role=alert]')).toContainText('expired or was already used'); await expect(page.locator('#email')).toBeVisible();
  await axeAll(page, 'expired link');
});

test('R18 link opened in a different browser: confirm page; wrong email keeps the page with an alert; right email signs in', async ({ page }) => {
  await stub(page, `linkNeedsEmail: () => !window.__ok, takeLinkError: () => (window.__msg || ''),
    completeLink: async ({ email }) => { if (email !== 'me@x.com') { window.__msg = 'That email does not match the link. Check it and try again.'; throw new Error('x'); } window.__ok = true; window.__msg = ''; }`);
  await page.goto('/#/signin'); await expect(page.locator('h1')).toHaveText('Confirm your email'); await axeAll(page, 'confirm');
  await page.fill('#email', 'other@x.com'); await page.click('button:has-text("Confirm")');
  await expect(page.locator('#err[role=alert]')).toHaveText('That email does not match the link. Check it and try again.');
  await expect(page.locator('h1')).toHaveText('Confirm your email');
  await page.fill('#email', 'me@x.com'); await page.keyboard.press('Enter');
  await expect(page.locator('h1')).not.toHaveText('Confirm your email');
});

test('R18 entry points all land on one "Sign in or sign up" page with the email form', async ({ page }) => {
  await page.goto('/');
  await openMenu(page); await page.click('nav >> text=Sign in'); await expect(page.locator('h1')).toHaveText('Sign in or sign up'); await expect(page.locator('#email')).toBeVisible();
  await page.goto('/'); await page.click('.hero a:has-text("Sign up")'); await expect(page.locator('h1')).toHaveText('Sign in or sign up');
  await page.route('**/js/data.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `
    import { store as demo, STATUSES, LIMITS, RULES } from './store.js'; export { STATUSES, LIMITS, RULES };
    export const store = { ...demo, mode: 'demo', init: async () => {}, refresh: async () => {}, session: () => null,
      listJobs: async () => [{ id: 'j1', title: 'Cook', location: 'Pune', description: 'Cook', created: Date.now(), currency: 'INR', min: 1, max: 2 }] };` }));
  await page.goto('/'); await expect(page.locator('a[aria-label="Sign in to apply for Cook"]')).toHaveText('Sign in');
  await page.locator('a[aria-label^="Sign in to apply"]').first().click(); await expect(page.locator('h1')).toHaveText('Sign in or sign up');
  for (const h of ['#/post', '#/looking', '#/apply/abc', '#/wallet', '#/my', '#/myjobs']) {
    await page.goto('/'); await page.evaluate((x) => { location.hash = x; }, h);
    await expect(page.locator('h1'), h).toHaveText('Sign in or sign up'); await expect(page.locator('#email')).toBeVisible();
  }
});

test('R18 new account with a name greets by first name; existing account keeps credits and gets no second bonus', async ({ page }) => {
  await page.goto('/#/signin'); await page.fill('#email', 'asha@x.com'); await page.fill('#name', 'Asha Rao'); await page.click('button:has-text("Send link")');
  await expect(page.locator('h1')).toHaveText('Hi, Asha'); await expect(page.locator('header.site .credit:visible')).toHaveText('2');
  await openAccount(page); await page.click('#out');
  await page.goto('/#/signin'); await page.fill('#email', 'ASHA@x.com'); await page.click('button:has-text("Send link")');
  await expect(page.locator('h1')).toHaveText('Hi, Asha'); await expect(page.locator('header.site .credit:visible')).toHaveText('2');
});

test('R18 320px: no horizontal scroll, 44px targets, axe AAA clean in light and dark', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme }); await page.goto('/#/signin'); await page.reload(); await expect(page.locator('#email')).toBeVisible(); await page.waitForTimeout(600); // let the page-enter fade and colour transitions finish
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      small: [...document.querySelectorAll('#si button, #si input, header button, header a')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.id || e.textContent.trim()) }));
    expect(m.sw).toBeLessThanOrEqual(m.cw); expect(m.small).toEqual([]); await axeAll(page, `320 ${scheme}`);
  }
});

test('R18 flag edge cases: unknown values ignored; google+email shows one divider with Google primary', async ({ page, context }) => {
  await withSigninMethods(context, ['sms', 'facebook']); await page.goto('/#/signin');
  await expect(page.locator('#email')).toBeVisible(); await expect(page.locator('#g, #tel, .or')).toHaveCount(0);
  await page.unroute('**/js/config.js'); await withSigninMethods(context, ['email', 'google', 'sms']); await page.goto('/#/signin'); await page.reload();
  await expect(page.locator('#g')).toBeVisible(); await expect(page.locator('#tel')).toHaveCount(0); await expect(page.locator('.or')).toHaveCount(1);
  await expect(page.locator('#si .btn:not(.secondary):visible')).toHaveCount(1); await expect(page.locator('#si .muted')).not.toContainText('Phone code');
});

test('R18 double click on Send link sends one request and the button is disabled while it runs', async ({ page }) => {
  await stub(page, `signIn: async ({ email }) => { window.__n = (window.__n || 0) + 1; await new Promise((t) => setTimeout(t, 400)); return { pending: true, email }; }`);
  await page.goto('/#/signin'); await page.fill('#email', 'dbl@x.com');
  await page.dblclick('button:has-text("Send link")');
  await expect(page.locator('button:has-text("Send link")')).toBeDisabled();
  await expect(page.locator('#msg')).toContainText('We sent a sign-in link to dbl@x.com');
  await expect(page.locator('button:has-text("Send link")')).toBeEnabled();
  expect(await page.evaluate(() => window.__n)).toBe(1);
});

test('R18 after "link sent", a later invalid submit clears the old status text and re-enables the button', async ({ page }) => {
  await stub(page, `signIn: async ({ email }) => { if (!/^\\S+@\\S+\\.\\S+$/.test(email)) throw new Error('Enter a valid email address.'); return { pending: true, email }; }`);
  await page.goto('/#/signin'); await page.fill('#email', 'ok@x.com'); await page.click('button:has-text("Send link")');
  await expect(page.locator('#msg')).toContainText('We sent a sign-in link');
  await page.fill('#email', 'bad'); await page.click('button:has-text("Send link")');
  await expect(page.locator('#err[role=alert]')).toHaveText('Enter a valid email address.');
  await expect(page.locator('#msg')).toBeEmpty(); await expect(page.locator('button:has-text("Send link")')).toBeEnabled();
});
