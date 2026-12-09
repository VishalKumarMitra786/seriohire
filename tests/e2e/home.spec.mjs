import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openMenu, navTo, signOut, menuVisible } from './nav.mjs';
// R20 signed-in home. Runs in the mobile (390px) and desktop projects, light and dark.
const demoOnly = (ctx) => ctx.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' }));
test.beforeEach(async ({ context }) => { await demoOnly(context); });
const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const signIn = async (page, email = 'asha@x.com', name = 'Asha Rao') => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', name); await page.click('button:has-text("Send link")');
  await expect(page.locator('header.site .credit:visible')).toBeVisible(); await page.goto('/#/'); await expect(page.locator('h1')).toContainText('Hi,');
};
const setCredits = (page, n) => page.evaluate((n) => { const db = JSON.parse(localStorage.getItem('jb_demo_v1')); db.users[db.session].credits = n; localStorage.setItem('jb_demo_v1', JSON.stringify(db)); }, n)
  .then(() => page.reload()).then(() => expect(page.locator('h1')).toContainText('Hi,'));
const post = async (page, title) => { await page.goto('/#/post'); await page.fill('#t', title); await page.fill('#l', 'Pune'); await page.fill('#d', 'Do the work well.'); await page.click('button[type=submit]'); await page.goto('/#/'); };

test('signed out: hero, How it works and Why a credit stay; Browse jobs works; copy fixes', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.locator('h1')).toContainText('Seriously');
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Why a credit?' })).toBeVisible();
  await expect(page.locator('.steps li')).toHaveText(['Sign up', 'Post a job or your skills', 'Get replies']);
  await expect(page.locator('nav >> text=Sign in')).toHaveText('Sign in');
  await expect(page.locator('#to-jobs')).toHaveAttribute('href', '#open-jobs');
  await page.click('#to-jobs'); await expect(page.locator('#open-jobs')).toBeFocused();
  await expect(page.locator('label[for=go]')).toHaveCount(0);
  expect(await page.locator('#go').getAttribute('style')).toBeNull();
  if ((page.viewportSize()?.width ?? 0) < 768) await expect(page.locator('.hero-art')).toBeHidden(); else await expect(page.locator('.hero-art')).toBeVisible();
});

test('signed in: start panel replaces marketing; one h1; links and balance match the nav', async ({ page }) => {
  await signIn(page);
  await expect(page.locator('h1')).toHaveText('Hi, Asha'); await expect(page.locator('h1')).toHaveCount(1);
  for (const t of ['Seriously', 'How it works', 'Why a credit']) await expect(page.locator('main')).not.toContainText(t);
  await expect(page.locator('.hero-art')).toHaveCount(0);
  await expect(page.locator('.balance .credit')).toHaveText(await page.locator('header.site .credit:visible').innerText());
  await expect(page.locator('.balance')).toContainText('Your credits');
  await expect(page.locator('main .facts')).toHaveCount(0);
  const links = { 'Buy credits': '#/wallet', 'Post job': '#/post', 'Post skills': '#/looking', 'Find people': '#/talent', 'My jobs': '#/myjobs', 'My applications': '#/my', 'Credits': '#/wallet' };
  for (const [name, href] of Object.entries(links)) await expect(page.locator('main').getByRole('link', { name, exact: true }), name).toHaveAttribute('href', href);
  expect(await page.title()).toMatch(/^Home/);
  expect(await page.locator('main h2').allTextContents()).toEqual(['What do you want to do?', 'Open jobs']);
  await expect(page.getByRole('navigation', { name: 'Your pages' })).toBeVisible();
  await expect(page.getByRole('search', { name: 'Filter jobs' })).toBeVisible();
});

test('signed in: signing out and in switches home without a reload', async ({ page }) => {
  await signIn(page);
  await signOut(page); await expect(page.locator('h1')).toContainText('Seriously');
});

test('zero credits: note shown and Buy credits is the only filled button besides card Apply', async ({ page }) => {
  await signIn(page); await post(page, 'Cook'); await setCredits(page, 0);
  await expect(page.locator('main .facts')).toHaveText('You have 0 credits. Buy 1 to post or apply.');
  await expect(page.locator('main .facts')).toHaveAttribute('role', 'status');
  const filled = await page.locator('main .btn:not(.secondary):not(.cards .btn):not(#go)').allTextContents();
  expect(filled).toEqual(['Buy credits']);
  await expect(page.locator('.balance .credit')).toHaveText('0');
  await expect(page.locator('.balance .big')).toContainText('0 credits');
  await setCredits(page, 1); await expect(page.locator('.balance .big')).toHaveText(/^1\s*credit$/); await expect(page.locator('main .facts')).toHaveCount(0);
});

test('layout: no sideways scroll, 44px targets, long names wrap, lone card fills the row', async ({ page }) => {
  await signIn(page, 'long@x.com', 'Bartholomew-Longname-Abcdefghijklmnopqrstuvwxyz');
  await post(page, 'Only job');
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    small: [...document.querySelectorAll('main a, main button, main input')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.textContent.trim() || e.id),
    card: document.querySelector('.cards>.card').getBoundingClientRect().width, cards: document.querySelector('.cards').getBoundingClientRect().width }));
  expect(m.sw).toBeLessThanOrEqual(m.cw); expect(m.small.filter((x) => !/Download/.test(x))).toEqual([]);
  expect(Math.round(m.card)).toBe(Math.round(m.cards));
  const f = await page.evaluate(() => { const g = document.getElementById('go').getBoundingClientRect(), i = document.getElementById('loc').getBoundingClientRect(); return { gb: Math.round(g.bottom), ib: Math.round(i.bottom), gw: g.width, fw: document.getElementById('filter').getBoundingClientRect().width }; });
  if ((page.viewportSize()?.width ?? 0) < 640) expect(f.gw).toBeGreaterThan(f.fw * 0.8); else expect(f.gb).toBe(f.ib);
});

test('keyboard order follows the screen; card titles are h3; search moves focus to the count', async ({ page }) => {
  await signIn(page); await post(page, 'Welder');
  await page.focus('h1');
  const order = []; const name = () => page.evaluate(() => document.activeElement.id || document.activeElement.textContent.trim());
  for (let i = 0; i < 10; i++) { await page.keyboard.press('Tab'); order.push(await name()); }
  expect(order).toEqual(['Buy credits', 'Post job', 'Post skills', 'Find people', 'My jobs', 'My applications', 'Credits', 'Email updates', 'q', 'loc']);
  await page.keyboard.press('Tab'); expect(await name()).toBe('go');
  await expect(page.locator('.cards h3.ct').first()).toHaveText('Welder');
  await page.fill('#q', 'Welder'); await page.keyboard.press('Enter');
  await expect(page.locator('#count')).toBeFocused(); await expect(page.locator('#count')).toHaveText('1 job found');
});

test('no results: plain message and a Clear search link', async ({ page }) => {
  await signIn(page);
  await page.fill('#q', 'zzzz'); await page.click('#go');
  await expect(page.locator('.cards')).toContainText('No jobs match. Try a shorter keyword or clear the location.');
  await expect(page.locator('#count')).toBeFocused();
  await page.click('text=Clear search'); await expect(page.locator('h1')).toContainText('Hi,');
});

for (const scheme of ['light', 'dark']) {
  test(`axe incl. AAA, ${scheme}: signed out, signed in at 0, 1 and 5 credits, filtered, empty`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/#/'); await expect(page.locator('h1')).toContainText('Seriously'); await axeAll(page, 'signed-out home');
    await signIn(page); await post(page, 'Axe job');
    for (const n of [0, 1, 5]) { await setCredits(page, n); await axeAll(page, `signed-in home, ${n} credits`); }
    await page.goto('/#/?q=Axe&loc='); await expect(page.locator('#count')).toBeVisible(); await axeAll(page, 'filtered home');
    await page.goto('/#/?q=zzzz&loc='); await expect(page.locator('.cards')).toContainText('No jobs match'); await axeAll(page, 'no results');
  });
}

test('R20 screen reader: the h1 accessible description carries the balance at 0, 1 and many credits', async ({ page }) => {
  await signIn(page);
  for (const [n, text] of [[0, '0 credits'], [1, '1 credit'], [7, '7 credits']]) {
    await setCredits(page, n);
    await expect(page.locator('h1')).toHaveAttribute('aria-describedby', 'bal');
    await expect(page.locator('h1')).toHaveAccessibleDescription(text);
    await expect(page.locator('h1')).toHaveAccessibleName('Hi, Asha');
  }
});
