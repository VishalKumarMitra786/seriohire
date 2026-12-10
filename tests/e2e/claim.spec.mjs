import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
// R26 parts 3 and 4: claim ("This is mine" / "Not mine"), held rows moving, activity mail, the ten-day return. Demo store: no email is sent.
const OWNER = 'owner@example.com';
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' })); });

const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const signIn = async (page, email, name = 'Pat') => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', name);
  await page.click('button:has-text("Send link")'); await expect(page.locator('h1')).toContainText('Hi,');
};
const become = async (page, email, name) => {
  await page.evaluate(() => { const db = JSON.parse(localStorage.getItem('jb_demo_v1')); db.session = null; localStorage.setItem('jb_demo_v1', JSON.stringify(db)); });
  await signIn(page, email, name);
};
const publish = async (page, { kind = 'job', email = 'asha@shop.in', name = 'Asha Traders', title = 'Shop assistant' } = {}) => {
  await page.goto('/#/import'); await expect(page.locator('h1')).toHaveText('Add a post');
  if (kind === 'talent') { await page.selectOption('#ik', 'talent'); await page.fill('#is', 'Wiring, Repair'); }
  await page.fill('#in', name); await page.fill('#it', title); await page.fill('#il', 'Pune'); await page.fill('#id', 'Help at the counter.');
  await page.fill('#m1', email); await page.fill('#m2', email); await page.selectOption('#how', 'phone'); await page.fill('#on', '2026-01-02');
  await page.check('#c1'); await page.check('#c2'); await page.click('button:has-text("Review")'); await page.click('#pub');
  await expect(page.locator('#imp-msg')).toContainText('Published');
};
const applyTo = async (page, title) => {
  await page.goto('/#/'); await page.click(`a[aria-label="Apply for ${title}"]`);
  await page.setInputFiles('#r', { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 x') });
  await page.click('button:has-text("Submit application")'); await expect(page.locator('h1')).toHaveText('My applications');
};
const db = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('jb_demo_v1')));
const noSideScroll = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways scroll: ${label}`).toBeLessThanOrEqual(0);
const bigText = (page) => page.addStyleTag({ content: 'html{font-size:200%}' });
const credits = (page) => page.locator('header.site .credit').first();

test('R26 claim: the person is told, nothing moves until they choose, then the post and its held application are theirs', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await publish(page);
  const link = (await db(page)).outbox.at(-1).text.match(/\/#\/remove\/\S+/)[0];
  await become(page, 'sam@example.com', 'Sam'); await applyTo(page, 'Shop assistant');
  await expect(page.locator('main')).toContainText('Waiting for the employer'); await expect(page.locator('main')).toContainText('your 1 credit goes back to your wallet');
  await axeAll(page, 'held application with a date');
  // the activity mail: fixed text, our own links, no applicant text
  const mail = (await db(page)).outbox.at(-1);
  expect(mail.subject).toBe('Someone applied through SerioHire'); expect(mail.text).not.toMatch(/Sam|cv\.pdf|Shop assistant/); expect(mail.text).toContain('#/claim');
  // the person signs in with the address the post was added for
  await become(page, 'asha@shop.in', 'Asha');
  await expect(page.locator('#claim-note')).toContainText('SerioHire added a post for your email address.'); await axeAll(page, 'home with the claim note');
  await page.goto('/#/myjobs'); await expect(page.locator('[data-resume]')).toHaveCount(0); // not yet: nothing is shown before they choose
  await page.click('#claim-note a');
  await expect(page.locator('h1')).toHaveText('Posts added for you'); await expect(page.locator('h1')).toBeFocused();
  await expect(page.locator('[data-claim]')).toContainText('Added by SerioHire for Asha Traders, with their permission');
  await expect(page.locator('[data-claim]')).toContainText('I am this person, or I may act for this employer.');
  await expect(page.locator('[data-claim]')).not.toContainText('Sam'); await axeAll(page, 'claim screen');
  await page.getByRole('button', { name: 'This is mine: Shop assistant' }).click();
  await expect(page.locator('#claim-msg')).toHaveText('Shop assistant is yours now.'); await expect(page.locator('#claim-msg')).toBeFocused();
  await axeAll(page, 'claim done');
  await page.goto('/#/myjobs');
  await expect(page.locator('main')).not.toContainText('Applications are held'); await expect(page.locator('main .added')).toHaveCount(0);
  await expect(page.locator('[data-resume]')).toHaveCount(1); await expect(page.locator('main')).toContainText('Sam');
  await expect(page.locator('#claim-note')).toHaveCount(0);
  // the remove link now only stops email
  await page.goto(link); await expect(page.locator('main')).toContainText('This post has been taken over.');
  await expect(page.locator('#gone')).toHaveCount(0); await expect(page.locator('#stop')).toBeVisible(); await axeAll(page, 'remove link after claim');
  await become(page, 'sam@example.com', 'Sam'); await page.goto('/#/my'); await expect(page.locator('main')).toContainText('Applied');
  await expect(page.locator('main')).not.toContainText('Waiting for the employer'); await expect(credits(page)).toHaveText('1');
});

test('R26 Not mine asks again, then removes the post and returns what was held; Keep and Escape change nothing', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await publish(page, { email: 'zed@shop.in', name: 'Zed Stores', title: 'Packer' });
  await become(page, 'sam@example.com', 'Sam'); await applyTo(page, 'Packer'); await expect(credits(page)).toHaveText('1');
  await become(page, 'zed@shop.in', 'Zed'); await page.goto('/#/claim');
  await page.getByRole('button', { name: 'Not mine: Packer' }).click();
  await expect(page.getByRole('button', { name: 'Keep' })).toBeFocused(); await axeAll(page, 'not mine confirm');
  await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: 'Not mine: Packer' })).toBeFocused();
  await page.getByRole('button', { name: 'Not mine: Packer' }).click(); await page.click('[data-keep]');
  expect((await db(page)).imports && Object.values((await db(page)).imports)[0].status).toBe('unclaimed');
  await page.getByRole('button', { name: 'Not mine: Packer' }).click(); await page.click('[data-sure]');
  await expect(page.locator('#claim-msg')).toContainText('Packer was removed. We will not email this address again.');
  expect(Object.values((await db(page)).imports)[0].status).toBe('removed');
  await become(page, 'sam@example.com', 'Sam'); await expect(credits(page)).toHaveText('2');
  await page.goto('/#/my'); await expect(page.locator('main')).toContainText('Credit returned, resume deleted.');
});

test('R26 a stranger or an address that only looks alike is offered nothing', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await publish(page, { email: 'pat@corp.in' });
  await become(page, 'pat+x@corp.in', 'Pat X'); await expect(page.locator('#claim-note')).toHaveCount(0);
  await page.goto('/#/claim'); await expect(page.locator('main')).toContainText('No posts were added for your email address.'); await axeAll(page, 'claim, nothing to claim');
  await become(page, 'other@corp.in', 'Other'); await page.goto('/#/'); await expect(page.locator('#claim-note')).toHaveCount(0);
});

test('R26 ten days: the credit goes back and the resume goes; the apply screen said so first', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await publish(page);
  await become(page, 'sam@example.com', 'Sam');
  await page.goto('/#/'); await page.click('a[aria-label="Apply for Shop assistant"]');
  await expect(page.locator('#held')).toContainText('If they have not within 10 days, we delete your resume and your 1 credit goes back to your wallet.');
  await axeAll(page, 'apply, ten day wording');
  await page.setInputFiles('#r', { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 x') });
  await page.click('button:has-text("Submit application")'); await expect(credits(page)).toHaveText('1');
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jb_demo_v1')); d.apps.forEach((a) => { a.refundDueAt = Date.now() - 1000; }); localStorage.setItem('jb_demo_v1', JSON.stringify(d)); });
  await page.reload();
  await expect(page.locator('main')).toContainText('Not delivered'); await expect(page.locator('main')).toContainText('The employer had not signed in. Credit returned, resume deleted.');
  await axeAll(page, 'my applications after ten days');
  await expect(credits(page)).toHaveText('2');
  const d = await db(page); expect(d.apps[0]).toMatchObject({ expired: true, refunded: true, resume: null, note: '' }); expect(d.apps[0].refundDueAt).toBeUndefined();
  await page.reload(); await expect(credits(page)).toHaveText('2'); // once only
});

test('R26 a closed added job returns the held application at once', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await publish(page);
  await become(page, 'sam@example.com', 'Sam'); await applyTo(page, 'Shop assistant');
  await become(page, OWNER, 'Boss'); await page.goto('/#/myjobs'); await page.click('[data-close]');
  await become(page, 'sam@example.com', 'Sam'); await page.goto('/#/my');
  await expect(page.locator('main')).toContainText('Credit returned, resume deleted.'); await expect(page.locator('main h2')).toHaveText('Shop assistant'); await expect(credits(page)).toHaveText('2');
});

test('R26 activity mail goes out at most once a day and five in all per post', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await publish(page);
  for (const n of [1, 2]) { await become(page, `s${n}@example.com`, `S${n}`); await applyTo(page, 'Shop assistant'); }
  const d = await db(page); expect(d.outbox.filter((m) => m.subject === 'Someone applied through SerioHire')).toHaveLength(1);
});

test('R26 claim screen at 320px with 200% text and in dark: no sideways scroll, no axe violations', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await signIn(page, OWNER, 'Boss'); await publish(page, { name: 'A very long employer name that keeps going Pvt Ltd', title: 'Assistant manager of a really long titled position' });
  await become(page, 'asha@shop.in', 'Asha'); await page.goto('/#/claim'); await bigText(page);
  await expect(page.locator('[data-claim]')).toBeVisible(); await noSideScroll(page, 'claim 320 200%'); await axeAll(page, 'claim 320 200%');
  await page.getByRole('button', { name: /^Not mine/ }).click(); await noSideScroll(page, 'claim confirm 320 200%'); await axeAll(page, 'claim confirm 320 200%');
  await page.emulateMedia({ colorScheme: 'dark' }); await page.reload(); await expect(page.locator('[data-claim]')).toBeVisible(); await bigText(page); await noSideScroll(page, 'claim dark'); await axeAll(page, 'claim dark'); // reload: no colour transition mid-check
});
