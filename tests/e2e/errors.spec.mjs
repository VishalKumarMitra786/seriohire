import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';

const pdf = (name) => { const p = `/tmp/${name}.pdf`; fs.writeFileSync(p, '%PDF-1.4 test'); return p; };
const axe = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map(v => v.id), `axe on ${label}`).toEqual([]);
};
const signIn = async (page, email, role) => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.fill('#name', email);
  if (role) await page.check(`input[value=${role}]`); await page.click('button:has-text("Continue")');
};
const demoState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('jb_demo_v1')));
const buy = async (page, text) => { await page.click('nav >> text=Credits'); await page.click(`text=${text}`); };

test.use({ locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.abort()); });

// Replace public/js/data.js with a stub store. `body` is the store's method overrides as JS source.
const stubData = (page, body) => page.route('**/js/data.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `
  export { STATUSES, LIMITS, RULES } from './store.js';
  export const store = { mode: 'demo', canTestPay: true, init: async () => {}, refresh: async () => {}, session: () => null,
    listJobs: async () => [], ...({${body}}) };` }));

// The real demo store, but createJob/apply take 400 ms (like a network call), so a second click lands while the first is in flight.
const slowDemo = (page) => page.route('**/js/data.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `
  import { store as demo, STATUSES, LIMITS, RULES } from './store.js';
  export { STATUSES, LIMITS, RULES };
  const slow = new Set(['createJob', 'apply']);
  const wrap = (o) => Object.fromEntries(Object.entries(o).filter(([, f]) => typeof f === 'function').map(([k, f]) =>
    [k, k === 'session' ? () => f.call(o) : async (...a) => { if (slow.has(k)) await new Promise((t) => setTimeout(t, 400)); return f.apply(o, a); }]));
  export const store = { ...wrap(demo), mode: 'demo', canTestPay: true, init: async () => {}, refresh: async () => {} };` }));

test('errors: a throwing data layer shows "Something went wrong", and Try again recovers', async ({ page }) => {
  await stubData(page, `refresh: async () => { if (!window.__heal) throw new Error('boom'); }`);
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('Something went wrong');
  await expect(page.locator('[role=alert]')).toContainText('could not load');
  await expect(page.locator('main')).not.toBeEmpty();
  await axe(page, 'error screen');
  await page.evaluate(() => { window.__heal = true; });
  await page.click('button:has-text("Try again")');
  await expect(page.locator('h1')).toHaveText('Lost your job? Be seen first.');
});

test('errors: a view that throws (listJobs) also shows the error screen, not a blank page', async ({ page }) => {
  await stubData(page, `listJobs: async () => { throw new Error('db down'); }`);
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('Something went wrong');
  await expect(page.locator("#retry")).toBeVisible();
});

test('errors: the app still renders when store.init() throws', async ({ page }) => {
  await stubData(page, `init: async () => { throw new Error('bad sign-in link'); }`);
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('Lost your job? Be seen first.');
  await expect(page.locator('nav >> text=Sign in')).toBeVisible();
});

test('R1 double-clicking Post job creates exactly one job and spends one credit', async ({ page }) => {
  await slowDemo(page);
  await signIn(page, 'dbl-poster@x.com', 'poster'); await buy(page, 'Pay ₹45'); await page.click('nav >> text=Post a job');
  await page.fill('#t', 'Dbl'); await page.fill('#l', 'Pune'); await page.fill('#d', 'APIs');
  await page.dblclick('button:has-text("Post job")');
  await expect(page.locator('h1')).toHaveText('My jobs');
  const db = await demoState(page);
  expect(db.jobs.filter(j => j.title === 'Dbl')).toHaveLength(1);
  await expect(page.locator('.credit').first()).toHaveText(/4/);
});

test('R2 double-clicking Submit application creates exactly one application and spends one credit', async ({ page }) => {
  await slowDemo(page);
  await signIn(page, 'dbl-boss@x.com', 'poster'); await buy(page, 'Pay ₹45'); await page.click('nav >> text=Post a job');
  await page.fill('#t', 'Target'); await page.fill('#l', 'Pune'); await page.fill('#d', 'APIs'); await page.click('button:has-text("Post job")');
  await expect(page.locator('h1')).toHaveText('My jobs'); await page.click('text=Sign out');
  await signIn(page, 'dbl-seeker@x.com', 'seeker'); await buy(page, 'Pay ₹45'); await page.goto('/#/');
  await page.click('.btn:has-text("Apply") >> nth=0'); await page.setInputFiles('#r', pdf('dbl-resume'));
  await page.dblclick('button:has-text("Submit application")');
  await expect(page.locator('h1')).toHaveText('My applications');
  await expect(page.locator('article')).toHaveCount(1);
  expect((await demoState(page)).apps.filter(a => a.jobTitle === 'Target')).toHaveLength(1);
  await expect(page.locator('.credit').first()).toHaveText(/4/);
});

// Press Tab until `selector` has focus (fails the test if it is unreachable by keyboard).
async function tabTo(page, selector, max = 80) {
  for (let i = 0; i < max; i++) {
    if (await page.evaluate((s) => document.activeElement?.matches(s), selector)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`not reachable by keyboard: ${selector}`);
}
async function kbSignIn(page, email, role) {
  await page.goto('/#/signin');
  await tabTo(page, '#email'); await page.keyboard.type(email);
  await page.keyboard.press('Tab'); await page.keyboard.type(email);
  await tabTo(page, 'input[name=role]:checked');
  if (role === 'poster') await page.keyboard.press('ArrowDown');
  await tabTo(page, 'button[type=submit]'); await page.keyboard.press('Enter');
}

test('a11y: sign in, buy credits, post and apply using the keyboard only', async ({ page }) => {
  await kbSignIn(page, 'kb-boss@x.com', 'poster');
  await expect(page.locator('h1')).toHaveText('Post a job');
  await tabTo(page, 'nav a[href="#/wallet"]'); await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toHaveText('Credits');
  await tabTo(page, '[data-pack="1"]'); await page.keyboard.press('Enter');
  await expect(page.locator('.credit').first()).toHaveText(/5/);
  await tabTo(page, 'nav a[href="#/post"]'); await page.keyboard.press('Enter');
  await tabTo(page, '#t'); await page.keyboard.type('Keyboard Role');
  await tabTo(page, '#l'); await page.keyboard.type('Remote');
  await tabTo(page, '#d'); await page.keyboard.type('Built without a mouse.');
  await tabTo(page, 'button[type=submit]'); await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toHaveText('My jobs');
  await tabTo(page, '#out'); await page.keyboard.press('Enter');

  await kbSignIn(page, 'kb-seeker@x.com', 'seeker');
  await tabTo(page, 'nav a[href="#/wallet"]'); await page.keyboard.press('Enter');
  await tabTo(page, '[data-pack="1"]'); await page.keyboard.press('Enter');
  await expect(page.locator('.credit').first()).toHaveText(/5/);
  await tabTo(page, 'nav a[href="#/"]'); await page.keyboard.press('Enter');
  await tabTo(page, 'a[href^="#/apply/"]'); await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toContainText('Apply: Keyboard Role');
  // A native file chooser cannot be driven by keystrokes in automation: confirm it is focusable, then attach directly.
  await tabTo(page, '#r'); await page.setInputFiles('#r', pdf('kb-resume'));
  await tabTo(page, 'button[type=submit]'); await page.keyboard.press('Enter');
  await expect(page.locator('.badge')).toHaveText('Applied');
});

test.describe('dark mode', () => {
  test.use({ colorScheme: 'dark' });
  test('axe: home and wallet have zero violations in dark mode', async ({ page }) => {
    expect(await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)).toBe(true);
    await page.goto('/'); await expect(page.locator('h1')).toHaveText('Lost your job? Be seen first.'); await axe(page, 'home (dark)');
    await signIn(page, 'dark@x.com', 'seeker'); await page.click('nav >> text=Credits');
    await expect(page.locator('h1')).toHaveText('Credits'); await axe(page, 'wallet (dark)');
  });
});

test('R4 wallet: every pay button is disabled while a payment is in progress', async ({ page }) => {
  await stubData(page, `session: () => ({ uid: 'u', name: 'T', email: 't@x.com', role: 'seeker', credits: 0 }),
    testCheckout: (n) => { window.__calls = (window.__calls || 0) + 1; return new Promise((r) => { window.__release = r; }); }`);
  await page.goto('/#/wallet');
  const packs = page.locator('[data-pack]'); const n = await packs.count(); expect(n).toBeGreaterThan(1);
  await packs.first().click();
  for (let i = 0; i < n; i++) await expect(packs.nth(i)).toBeDisabled();
  await expect(page.locator('main')).toHaveAttribute('aria-busy', 'true');
  await packs.nth(1).click({ force: true }); // a second purchase attempt must be ignored
  expect(await page.evaluate(() => window.__calls)).toBe(1);
  await page.evaluate(() => window.__release());
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true');
  for (let i = 0; i < n; i++) await expect(page.locator('[data-pack]').nth(i)).toBeEnabled();
});
