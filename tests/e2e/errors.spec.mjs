import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openMenu, navTo, signOut, menuVisible } from './nav.mjs';
import fs from 'node:fs';

const pdf = (name) => { const p = `/tmp/${name}.pdf`; fs.writeFileSync(p, '%PDF-1.4 test'); return p; };
const axe = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map(v => v.id), `axe on ${label}`).toEqual([]);
};
const signIn = async (page, email, role) => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', email);
  await page.click('button:has-text("Send link")');
};
const demoState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('jb_demo_v1')));
const buy = async (page, text) => { await navTo(page, 'Credits'); await page.click(`text=${text}`); };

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
  await expect(page.locator('h1')).toHaveText('Hire or get hired. Seriously.');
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
  await expect(page.locator('h1')).toHaveText('Hire or get hired. Seriously.');
  await openMenu(page); await expect(page.locator('nav >> text=Sign in')).toBeVisible();
});

test('R1 double-clicking Post job creates exactly one job and spends one credit', async ({ page }) => {
  await slowDemo(page);
  await signIn(page, 'dbl-poster@x.com', 'poster'); await buy(page, 'Pay ₹45'); await navTo(page, 'Post job');
  await page.fill('#t', 'Dbl'); await page.fill('#l', 'Pune'); await page.fill('#d', 'APIs');
  await page.dblclick('button:has-text("Post job")');
  await expect(page.locator('h1')).toHaveText('My jobs');
  const db = await demoState(page);
  expect(db.jobs.filter(j => j.title === 'Dbl')).toHaveLength(1);
  await expect(page.locator('.credit').first()).toHaveText(/6/);
});

test('R2 double-clicking Submit application creates exactly one application and spends one credit', async ({ page }) => {
  await slowDemo(page);
  await signIn(page, 'dbl-boss@x.com', 'poster'); await buy(page, 'Pay ₹45'); await navTo(page, 'Post job');
  await page.fill('#t', 'Target'); await page.fill('#l', 'Pune'); await page.fill('#d', 'APIs'); await page.click('button:has-text("Post job")');
  await expect(page.locator('h1')).toHaveText('My jobs'); await signOut(page);
  await signIn(page, 'dbl-seeker@x.com', 'seeker'); await buy(page, 'Pay ₹45'); await page.goto('/#/');
  await page.click('.btn:has-text("Apply") >> nth=0'); await page.setInputFiles('#r', pdf('dbl-resume'));
  await page.dblclick('button:has-text("Submit application")');
  await expect(page.locator('h1')).toHaveText('My applications');
  await expect(page.locator('article')).toHaveCount(1);
  expect((await demoState(page)).apps.filter(a => a.jobTitle === 'Target')).toHaveLength(1);
  await expect(page.locator('.credit').first()).toHaveText(/6/);
});

// Press Tab until `selector` has focus (fails the test if it is unreachable by keyboard).
async function tabTo(page, selector, max = 80) {
  for (let i = 0; i < max; i++) {
    if (await page.evaluate((s) => document.activeElement?.matches(s), selector)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`not reachable by keyboard: ${selector}`);
}
// Reach a header link by keyboard: open Menu first when the nav is collapsed.
async function kbNav(page, href) {
  if (await menuVisible(page)) {
    if (href === '#/wallet') return tabTo(page, '#hdr-credits');
    if ((await page.locator('#menu-btn').getAttribute('aria-expanded')) === 'false') { await tabTo(page, '#menu-btn'); await page.keyboard.press('Enter'); }
  }
  await tabTo(page, `nav a[href="${href}"]`);
}
async function kbSignIn(page, email, role) {
  await page.goto('/#/signin');
  await tabTo(page, '#email'); await page.keyboard.type(email);
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.keyboard.press('Tab'); await page.keyboard.type(email); // open the name disclosure first
  await tabTo(page, 'button[type=submit]'); await page.keyboard.press('Enter');
}

test('a11y: sign in, buy credits, post and apply using the keyboard only', async ({ page }) => {
  await kbSignIn(page, 'kb-boss@x.com', 'poster');
  await expect(page.locator('h1')).toHaveText('Hi, kb-boss@x.com');
  await kbNav(page, '#/wallet'); await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toHaveText('Credits');
  await tabTo(page, '[data-pack="1"]'); await page.keyboard.press('Enter');
  await expect(page.locator('.credit').first()).toHaveText(/7/);
  await kbNav(page, '#/post'); await page.keyboard.press('Enter');
  await tabTo(page, '#t'); await page.keyboard.type('Keyboard Role');
  await tabTo(page, '#l'); await page.keyboard.type('Remote');
  await tabTo(page, '#d'); await page.keyboard.type('Built without a mouse.');
  await tabTo(page, 'button[type=submit]'); await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toHaveText('My jobs');
  if (await menuVisible(page) && (await page.locator('#menu-btn').getAttribute('aria-expanded')) === 'false') { await tabTo(page, '#menu-btn'); await page.keyboard.press('Enter'); }
  await tabTo(page, '#out'); await page.keyboard.press('Enter');

  await kbSignIn(page, 'kb-seeker@x.com', 'seeker');
  await kbNav(page, '#/wallet'); await page.keyboard.press('Enter');
  await tabTo(page, '[data-pack="1"]'); await page.keyboard.press('Enter');
  await expect(page.locator('.credit').first()).toHaveText(/7/);
  await kbNav(page, '#/'); await page.keyboard.press('Enter');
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
    await page.goto('/'); await expect(page.locator('h1')).toHaveText('Hire or get hired. Seriously.'); await axe(page, 'home (dark)');
    await signIn(page, 'dark@x.com', 'seeker'); await navTo(page, 'Credits');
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

// Lone-card layout: a single job card spans the whole grid on desktop; two cards stay in two columns; the empty message spans too.
test('layout: one open job spans the full grid on desktop, 2 jobs share a row, mobile is one column', async ({ page }, testInfo) => {
  const job = (i) => `{ id: 'j${i}', title: 'Job ${i}', location: 'Pune', description: 'Desc', created: Date.now(), currency: 'INR', min: 1, max: 2 }`;
  const widths = async () => page.evaluate(() => {
    const g = document.querySelector('.cards').getBoundingClientRect();
    return { grid: g.width, cards: [...document.querySelectorAll('.cards > .card')].map((c) => c.getBoundingClientRect().width) };
  });
  const desktop = testInfo.project.name === 'desktop';
  await stubData(page, `listJobs: async () => [${job(1)}]`);
  await page.goto('/');
  await expect(page.locator('.cards > .card')).toHaveCount(1);
  let w = await widths();
  expect(Math.abs(w.cards[0] - w.grid)).toBeLessThan(1); // full width at both sizes
  await axe(page, 'one job');
  await page.unroute('**/js/data.js');
  await stubData(page, `listJobs: async () => [${job(1)}, ${job(2)}]`);
  await page.goto('/?x=2');
  await expect(page.locator('.cards > .card')).toHaveCount(2);
  w = await widths();
  if (desktop) w.cards.forEach((c) => expect(c).toBeLessThan(w.grid * 0.6)); else w.cards.forEach((c) => expect(Math.abs(c - w.grid)).toBeLessThan(1));
  await page.unroute('**/js/data.js');
  await stubData(page, `listJobs: async () => []`);
  await page.goto('/?x=0');
  await expect(page.locator('.cards > p')).toBeVisible();
  const col = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.cards > p')); return [c.gridColumnStart, c.gridColumnEnd]; });
  expect(col).toEqual(['1', '-1']); // the empty message still spans the grid (its text keeps its own max-width)
});
