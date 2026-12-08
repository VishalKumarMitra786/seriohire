import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { navTo } from './nav.mjs';
// R24 INR-only switch. Default flag is false; the "true" cases route a config.js that turns it on.
const demoOnly = (ctx) => ctx.route('**/js/config.local.js', (r) => r.abort());
const intlOn = (ctx) => ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const FIREBASE_CONFIG = null; export const INTERNATIONAL_PAYMENTS = true; export const SIGNIN_METHODS = [\'email\'];' }));
test.beforeEach(async ({ context }) => { await demoOnly(context); });
const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const signIn = async (page, email = 'inr@x.com') => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', 'Ina Rao'); await page.click('button:has-text("Send link")');
  await expect(page.locator('header.site .credit:visible')).toBeVisible();
};
const stateOf = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('jb_demo_v1')));

for (const locale of ['en-US', 'en-GB', 'de-DE']) {
  test(`flag false, ${locale} visitor: Credits page is INR only with the agreed copy`, async ({ browser }) => {
    const ctx = await browser.newContext({ locale, timezoneId: 'America/New_York' }); await demoOnly(ctx); const page = await ctx.newPage();
    await signIn(page); await navTo(page, 'Credits');
    await expect(page.locator('select')).toHaveCount(0);
    await expect(page.locator('main')).toContainText('1 credit costs ₹10.');
    await expect(page.locator('main')).toContainText('Prices are in Indian rupees (INR)');
    await expect(page.locator('main')).toContainText('Pay with UPI, cards or netbanking.');
    await expect(page.locator('[data-pack]')).toHaveText(['Pay ₹10', 'Pay ₹45', 'Pay ₹160']);
    await expect(page.locator('.card').nth(0)).not.toContainText('each');
    await expect(page.locator('.card').nth(1)).toContainText('(₹9 each)');
    await expect(page.locator('.card').nth(2)).toContainText('(₹8 each)');
    for (const bad of ['USD', '$', 'your bank converts', 'UPI works with INR only', 'Pay in']) await expect(page.locator('main')).not.toContainText(bad);
    await ctx.close();
  });
}

test('flag false: forms have no Currency select, hint reads ₹ per year, saved records are INR; old USD job still shows listed as', async ({ page }) => {
  await signIn(page); await navTo(page, 'Credits'); await page.click('[data-pack] >> nth=1');
  await page.goto('/#/post'); await expect(page.locator('#cur')).toHaveCount(0); await expect(page.locator('label[for=e]')).toContainText('(₹ per year');
  await page.fill('#t', 'Dev'); await page.fill('#l', 'Pune'); await page.fill('#e', '1200000'); await page.fill('#d', 'APIs and tests.'); await page.click('button:has-text("Post job")');
  await expect(page.locator('h1')).toHaveText('My jobs');
  await page.goto('/#/looking'); await expect(page.locator('#cur')).toHaveCount(0); await expect(page.locator('label[for=e]')).toContainText('(₹ per year, optional)');
  await page.fill('#hd', 'Azure dev'); await page.fill('#l', 'Pune'); await page.fill('#sk', 'Azure, C#'); await page.fill('#e', '900000'); await page.click('button:has-text("Post")');
  await expect(page.locator('#live')).toContainText('Posted');
  const db = await stateOf(page);
  expect(db.jobs.map((j) => j.currency)).toEqual(['INR']); expect(db.talent.map((t) => t.currency)).toEqual(['INR']);
  // a legacy USD job keeps working: original amount shown, converted to rupees
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jb_demo_v1')); d.jobs[0].currency = 'USD'; d.jobs[0].expected = 100000; localStorage.setItem('jb_demo_v1', JSON.stringify(d)); });
  await page.goto('/#/'); await page.reload();
  await expect(page.locator('article dl dd').nth(1)).toContainText('₹'); await expect(page.locator('article dl dd').nth(1)).toContainText('listed as');
});

test('flag false: a currency saved by the old override is ignored', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('jb_cur', 'EUR'));
  await signIn(page); await navTo(page, 'Credits');
  await expect(page.locator('[data-pack]').first()).toHaveText('Pay ₹10');
});

test('flag true: select, Pay in choice and Currency fields return', async ({ browser }) => {
  const ctx = await browser.newContext({ locale: 'en-US' }); await demoOnly(ctx); await intlOn(ctx); const page = await ctx.newPage();
  await signIn(page); await expect(page.locator('select#vc')).toHaveCount(1);
  await navTo(page, 'Credits'); await expect(page.locator('#pay')).toHaveCount(1);
  await page.goto('/#/post'); await expect(page.locator('#cur')).toHaveCount(1); await expect(page.locator('label[for=e]')).toContainText('(per year)');
  await page.goto('/#/looking'); await expect(page.locator('#cur')).toHaveCount(1);
  await ctx.close();
});

for (const scheme of ['light', 'dark']) {
  test(`axe incl. AAA, ${scheme}: Credits, Post job, Post skills, nav`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/#/'); await expect(page.locator('h1')).toBeVisible(); await axeAll(page, 'signed-out home');
    await signIn(page);
    for (const h of ['/#/wallet', '/#/post', '/#/looking', '/#/']) { await page.goto(h); await expect(page.locator('h1')).toBeVisible(); await axeAll(page, h); }
  });
}
