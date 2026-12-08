import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openMenu, navTo, signOut, menuVisible, withSigninMethods } from './nav.mjs';
import fs from 'node:fs';

const pdf = (name) => { const p = `/tmp/${name}.pdf`; fs.writeFileSync(p, '%PDF-1.4 test'); return p; };
async function a11y(page, label) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa']).analyze();
  expect(r.violations.map(v => v.id), `axe on ${label}`).toEqual([]);
}
const signIn = async (page, email, role) => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', email);
  await page.click('button:has-text("Send link")');
};

test.use({ locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
// E2E runs against the demo store: block the (gitignored) local Firebase config in every context.
const demoOnly = (ctx) => ctx.route('**/js/config.local.js', (r) => r.abort());
test.beforeEach(async ({ context }) => { await demoOnly(context); });

test('R1-R3 R5: poster posts, applicant applies, status flows back; accessible', async ({ page }) => {
  await page.goto('/'); await a11y(page, 'home');
  await signIn(page, 'boss@x.com', 'poster'); await expect(page.locator('h1')).toHaveText('Hi, boss@x.com');
  await navTo(page, 'Credits'); await a11y(page, 'wallet');
  await expect(page.locator('[data-pack]').first()).toContainText('₹10');           // R5 India shows INR, Rs 10 pack
  await page.click('text=Pay ₹45');
  await navTo(page, 'Post job');
  await page.fill('#t', 'Backend Dev'); await page.fill('#l', 'Pune'); await page.fill('#e', '1200000');
  await page.fill('#d', 'Build APIs in .NET.'); await page.setInputFiles('#jd', pdf('jd')); await a11y(page, 'post form');
  await page.click('button:has-text("Post job")'); await expect(page.locator('h1')).toHaveText('My jobs'); await a11y(page, 'my jobs');
  await signOut(page);

  await signIn(page, 'dev@y.com', 'seeker'); await expect(page.locator('article')).toHaveCount(1); await a11y(page, 'jobs list');
  await navTo(page, 'Credits'); await page.click('[data-pack] >> nth=0');
  await page.goto('/#/'); await page.click('.btn:has-text("Apply") >> nth=0');
  await page.click('button:has-text("Submit application")'); await expect(page.locator('#err')).toContainText('resume');   // R2
  await page.setInputFiles('#r', pdf('resume')); await page.click('button:has-text("Submit application")');
  await expect(page.locator('.badge')).toHaveText('Applied'); await a11y(page, 'my applications');
  await signOut(page);

  await signIn(page, 'boss@x.com'); await navTo(page, 'My jobs');
  await page.selectOption('select[data-app]', 'interview'); await signOut(page);
  await signIn(page, 'dev@y.com'); await navTo(page, 'Applications');
  await expect(page.locator('.badge')).toHaveText('Interview');                                                           // R3
});

test('R6: links in a job description are rejected', async ({ page }) => {
  await signIn(page, 'p2@x.com', 'poster'); await navTo(page, 'Credits'); await page.click('text=Pay ₹45'); await navTo(page, 'Post job');
  await page.fill('#t', 'X'); await page.fill('#l', 'Y'); await page.fill('#d', 'apply at http://evil.com'); await page.click('button:has-text("Post job")');
  await expect(page.locator('#err')).toContainText('Links are not allowed');
});

const intlOn = (ctx) => ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const FIREBASE_CONFIG = null; export const INTERNATIONAL_PAYMENTS = true; export const SIGNIN_METHODS = [\'email\'];' }));
test('R5 (under INTERNATIONAL_PAYMENTS=true): a UK visitor sees GBP with the original currency noted', async ({ browser }) => {
  const seed = await browser.newContext({ locale: 'en-IN' }); await demoOnly(seed); await intlOn(seed); const p = await seed.newPage();
  await signIn(p, 'boss3@x.com', 'poster'); await navTo(p, 'Credits'); await p.click('text=Pay ₹45'); await navTo(p, 'Post job');
  await p.fill('#t', 'Dev'); await p.fill('#l', 'Pune'); await p.fill('#e', '1200000'); await p.fill('#d', 'APIs'); await p.click('button:has-text("Post job")');
  await expect(p.locator('h1')).toHaveText('My jobs');
  const state = await p.evaluate(() => localStorage.getItem('jb_demo_v1'));
  const uk = await browser.newContext({ locale: 'en-GB' }); await demoOnly(uk); await intlOn(uk); const q = await uk.newPage();
  await q.goto('/'); await q.evaluate(s => localStorage.setItem('jb_demo_v1', s), state); await q.reload();
  await expect(q.locator('article dl dd').nth(1)).toContainText('£'); await expect(q.locator('article dl dd').nth(1)).toContainText('listed as');
});

test('R13: a seeker who lost a job posts, a poster finds and invites them, they apply; accessible', async ({ page }) => {
  await signIn(page, 'boss3@x.com', 'poster'); await navTo(page, 'Credits'); await page.click('text=Pay ₹45'); await navTo(page, 'Post job');
  await page.fill('#t', 'Cloud Dev'); await page.fill('#l', 'Pune'); await page.fill('#d', 'Azure work.'); await page.click('button:has-text("Post job")'); await signOut(page);

  await signIn(page, 'laidoff@y.com', 'seeker'); await navTo(page, 'Credits'); await page.click('[data-pack] >> nth=1');
  await navTo(page, 'Post skills'); await a11y(page, 'looking for work');
  await page.fill('#hd', 'Azure developer'); await page.fill('#l', 'Pune'); await page.fill('#sk', 'Azure, C#'); await page.check('#lo');
  await page.click('button:has-text("Post")'); await expect(page.locator('#live')).toContainText('Posted'); await signOut(page);

  await signIn(page, 'boss3@x.com'); await navTo(page, 'Find people'); await a11y(page, 'find people');
  await expect(page.locator('article').first()).toContainText('Recently lost job');
  await page.click('button:has-text("Invite to apply")'); await expect(page.locator('#live')).toContainText('Invitation sent'); await signOut(page);

  await signIn(page, 'laidoff@y.com'); await navTo(page, 'Applications'); await a11y(page, 'invitations');
  await page.click('a:has-text("Apply (free)")'); await page.setInputFiles('#r', pdf('resume2')); await page.click('button:has-text("Submit application")');
  await expect(page.locator('.badge')).toHaveText('Applied');
});

test('wallet shows a transaction history with status, accessible', async ({ page }) => {
  await signIn(page, 'hist@x.com', 'poster');
  await navTo(page, 'credits'); await expect(page.locator('.history, p:has-text("Nothing yet")').first()).toBeVisible();
  await page.click('[data-pack] >> nth=1'); await expect(page.locator('#live')).toContainText('Credits added');
  await expect(page.locator('.history li').first()).toContainText('Bought'); await expect(page.locator('.history li').first()).toContainText('Paid');
  await a11y(page, 'wallet history');
});

test('R18 sign in with Google, and with a phone code, in demo mode (all methods enabled by flag)', async ({ page, context }) => {
  await withSigninMethods(context, ['email', 'google', 'phone']);
  await page.goto('/#/signin'); await page.click('button:has-text("Use Google")');
  await openMenu(page); await expect(page.locator('nav >> text=Sign out')).toBeVisible();
  await signOut(page);
  await page.goto('/#/signin'); await page.fill('#tel', '9876543210'); await page.click('button:has-text("Send code")');
  await expect(page.locator('#code')).toBeVisible();
  await page.fill('#code', '000000'); await page.click('button:has-text("Verify")');
  await expect(page.locator('#err')).toContainText('not right');
  await page.fill('#code', '123456'); await page.fill('#pname', 'Ravi'); await page.click('button:has-text("Verify")');
  await openMenu(page); await expect(page.locator('nav >> text=Sign out')).toBeVisible();
});

test('R19: scam wording is rejected with a visible message on the job and skills forms, nothing is charged; honest wording posts', async ({ page }) => {
  await signIn(page, 'scam@x.com', 'poster'); await navTo(page, 'Credits'); await page.click('text=Pay ₹45');
  const credits = async () => (await page.evaluate(() => JSON.parse(localStorage.getItem('jb_demo_v1')))).users;
  const before = JSON.stringify(await credits());
  await navTo(page, 'Post job');
  await page.fill('#t', 'Data entry'); await page.fill('#l', 'Pune'); await page.fill('#d', 'Pay a registration fee to start.'); await page.click('button:has-text("Post job")');
  await expect(page.locator('#err')).toContainText('fee, a get-rich promise'); await expect(page.locator('h1')).not.toHaveText('My jobs');
  await navTo(page, 'Post skills');
  await page.fill('#hd', 'Dev'); await page.fill('#l', 'Pune'); await page.fill('#sk', 'Azure'); await page.fill('#a', 'Message me on WhatsApp'); await page.click('button:has-text("Post")');
  await expect(page.locator('#err')).toContainText('fee, a get-rich promise');
  expect(JSON.stringify(await credits())).toBe(before);
  await page.fill('#a', 'Built WhatsApp Business integrations'); await page.click('button:has-text("Post")'); await expect(page.locator('#live')).toContainText('Posted');
});
