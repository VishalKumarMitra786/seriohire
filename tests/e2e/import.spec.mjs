import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
// R26 owner import, first slice: publish with consent, the label, held applications, the remove page. Demo store: no email is sent.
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
// A change of person without the menu: the demo session is only a field in storage.
const become = async (page, email, name) => {
  await page.evaluate(() => { const db = JSON.parse(localStorage.getItem('jb_demo_v1')); db.session = null; localStorage.setItem('jb_demo_v1', JSON.stringify(db)); });
  await signIn(page, email, name);
};
const openImport = async (page) => { await page.goto('/#/import'); await expect(page.locator('h1')).toHaveText('Add a post'); };
const fill = async (page, { kind = 'job', email = 'asha@shop.in' } = {}) => {
  if (kind === 'talent') { await page.selectOption('#ik', 'talent'); await page.fill('#is', 'Wiring, Repair'); }
  await page.fill('#in', kind === 'job' ? 'Asha Traders' : 'Ravi Kumar');
  await page.fill('#it', kind === 'job' ? 'Shop assistant' : 'Electrician');
  await page.fill('#il', 'Pune'); await page.fill('#id', 'Help at the counter.'); await page.fill('#ie', '240000');
  await page.fill('#m1', email); await page.fill('#m2', email);
  await page.selectOption('#how', 'phone'); await page.fill('#on', '2026-01-02');
  await page.check('#c1'); await page.check('#c2');
};
const publish = async (page, o) => {
  await fill(page, o); await page.click('button:has-text("Review")'); await page.click('#pub');
  await expect(page.locator('#imp-msg')).toContainText('Published');
};
const removeLink = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('jb_demo_v1')).outbox.at(-1).text.match(/\/#\/remove\/\S+/)[0]);
const noSideScroll = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways scroll: ${label}`).toBeLessThanOrEqual(0);
const bigText = (page) => page.addStyleTag({ content: 'html{font-size:200%}' });

test('R26 only the owner sees the link and the form', async ({ page }) => {
  await signIn(page, 'member@example.com');
  await expect(page.locator('.quick a[href="#/myjobs"]')).toBeVisible();
  await expect(page.locator('.quick a[href="#/import"]')).toHaveCount(0);
  await openImport(page);
  await expect(page.locator('main')).toContainText('This page is not available.');
  await expect(page.locator('#imf')).toHaveCount(0);
  await become(page, OWNER, 'Boss');
  await page.click('.quick >> text=Add post');
  await expect(page.locator('#imf')).toBeVisible();
});

test('R26 with the switch off there is no link and no form, but posts can still be removed', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await openImport(page); await publish(page);
  await page.evaluate(() => localStorage.setItem('jb_demo_import', JSON.stringify({ enabled: false })));
  await page.goto('/#/'); await expect(page.locator('.quick a[href="#/myjobs"]')).toBeVisible();
  await expect(page.locator('.quick a[href="#/import"]')).toHaveCount(0);
  await openImport(page);
  await expect(page.locator('#imf')).toHaveCount(0);
  await expect(page.locator('main')).toContainText('Import is switched off.');
  await expect(page.getByRole('button', { name: 'Remove Shop assistant' })).toBeVisible();
  await axeAll(page, 'import off');
});

test('R26 publish: errors take focus, the address is confirmed in full, then the post is live, labelled and free; axe at each step', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await openImport(page);
  await expect(page.locator('h1')).toBeFocused(); await axeAll(page, 'import form');
  await page.click('button:has-text("Review")');
  await expect(page.locator('#err')).toHaveText('Enter the employer name.'); await expect(page.locator('#in')).toBeFocused(); await expect(page.locator('#in')).toHaveAttribute('aria-invalid', 'true');
  await fill(page, { email: 'asha@gmial.com' }); await page.uncheck('#c2'); await page.click('button:has-text("Review")');
  await expect(page.locator('#err')).toContainText('Tick both boxes'); await expect(page.locator('#c2')).toBeFocused(); await axeAll(page, 'import form with an error');
  await page.check('#c2'); await page.click('button:has-text("Review")');
  await expect(page.locator('#ch')).toBeFocused(); await expect(page.locator('#sum')).toContainText('asha@gmial.com');
  await expect(page.locator('#typo')).toHaveText('Check the address. Did you mean asha@gmail.com?');
  await axeAll(page, 'import confirm');
  await page.click('#edit'); await expect(page.locator('#m1')).toBeFocused();
  await page.fill('#m1', 'asha@shop.in'); await page.fill('#m2', 'asha@shop.in'); await page.click('button:has-text("Review")'); await expect(page.locator('#typo')).toBeEmpty();
  await page.click('#pub');
  await expect(page.locator('#imp-msg')).toHaveText('Published. The post is live and the email is on its way.'); await expect(page.locator('#imp-msg')).toBeFocused();
  await expect(page.locator('[data-imp]')).toContainText('Live'); await expect(page.locator('[data-imp]')).toContainText('a***@shop.in'); await expect(page.locator('main')).not.toContainText('asha@shop.in');
  await axeAll(page, 'import list');
  await page.goto('/#/');
  await expect(page.locator('article.item .added')).toHaveText('Added by SerioHire for Asha Traders, with their permission');
  await expect(page.locator('header.site .credit').first()).toHaveText('2'); // free
  await axeAll(page, 'home with an added job');
});

test('R26 a failed email leaves nothing live and offers Send again', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await openImport(page); await fill(page, { email: 'fail@shop.in' });
  await page.click('button:has-text("Review")'); await page.click('#pub');
  await expect(page.locator('#imp-msg')).toHaveText('The email was not sent, so the post is not live. Choose Send again.');
  await expect(page.locator('[data-imp]')).toContainText('Not live');
  await expect(page.getByRole('button', { name: 'Send again: Shop assistant' })).toBeVisible();
  await axeAll(page, 'import list, not sent');
  await page.goto('/#/'); await expect(page.locator('article.item')).toHaveCount(0);
});

test('R26 apply: told the application is held before uploading; the owner account cannot see it; removal returns the credit', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await openImport(page); await publish(page);
  const link = await removeLink(page);
  await become(page, 'sam@example.com', 'Sam');
  await page.click('a[aria-label="Apply for Shop assistant"]');
  await expect(page.locator('#held')).toContainText('Added by SerioHire for Asha Traders, with their permission');
  await expect(page.locator('#held')).toContainText('have not checked who they are. We hold your application until they confirm.');
  await axeAll(page, 'apply to an added job');
  await page.setInputFiles('#r', { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 x') });
  await page.click('button:has-text("Submit application")');
  await expect(page.locator('h1')).toHaveText('My applications'); await expect(page.locator('main')).toContainText('Waiting for the employer');
  await axeAll(page, 'held application');
  await become(page, OWNER, 'Boss'); await page.goto('/#/myjobs');
  await expect(page.locator('main')).toContainText('Applications are held until the employer confirms.');
  await expect(page.locator('[data-resume]')).toHaveCount(0);
  await axeAll(page, 'my jobs with an added job');
  await page.goto(link); await page.click('#gone'); await expect(page.locator('#msg')).toContainText('Your post was removed');
  await become(page, 'sam@example.com', 'Sam');
  await expect(page.locator('header.site .credit').first()).toHaveText('2');
  await page.goto('/#/my'); await expect(page.locator('main')).toContainText('Credit returned, resume deleted.'); await expect(page.locator('main h2')).toHaveText('Removed post');
});

test('R26 skills post: labelled in Find people, an added job cannot be used to invite, an invitation is held', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await openImport(page); await publish(page, { kind: 'talent', email: 'ravi@mail.in' }); await publish(page);
  await page.goto('/#/talent');
  await expect(page.locator('article .added')).toHaveText('Added by SerioHire for Ravi Kumar, with their permission');
  await expect(page.locator('[data-invite]')).toHaveCount(0); // the only open job is an added one
  await axeAll(page, 'find people with an added post');
  await become(page, 'hire@example.com', 'Hira');
  await page.goto('/#/post'); await page.fill('#t', 'Electric work'); await page.fill('#l', 'Pune'); await page.click('button:has-text("Post job")'); await expect(page.locator('h1')).toHaveText('My jobs');
  await page.goto('/#/talent'); await page.click('[data-invite]');
  await expect(page.locator('#live')).toHaveText('Invitation held until they confirm.');
});

test('R26 remove page: no sign-in, opening changes nothing, stop email keeps the post, remove takes it down; axe light and dark', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await openImport(page); await publish(page);
  const link = await removeLink(page);
  await page.evaluate(() => { const db = JSON.parse(localStorage.getItem('jb_demo_v1')); db.session = null; localStorage.setItem('jb_demo_v1', JSON.stringify(db)); });
  await page.goto(link); await page.reload();
  await expect(page.locator('h1')).toHaveText('Your post on SerioHire'); await expect(page.locator('.imp h2')).toHaveText('Shop assistant');
  await expect(page.locator('.added')).toContainText('Asha Traders');
  await axeAll(page, 'remove page');
  await page.emulateMedia({ colorScheme: 'dark' }); await page.reload(); await expect(page.locator('#gone')).toBeVisible(); await axeAll(page, 'remove page, dark'); // reload: no colour transition mid-check
  await page.emulateMedia({ colorScheme: 'light' }); await page.reload();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('jb_demo_v1')).jobs[0].open)).toBe(true);
  await page.click('#stop');
  await expect(page.locator('#msg')).toHaveText('Done. We will not email you again. The post is still there.'); await expect(page.locator('#msg')).toBeFocused();
  await page.focus('#gone'); await page.keyboard.press('Enter');
  await expect(page.locator('#msg')).toHaveText('Your post was removed. We will not email you again.'); await expect(page.locator('#msg')).toBeFocused();
  await expect(page.locator('.imp article')).toHaveCount(0);
  await axeAll(page, 'removed');
  await page.reload(); await expect(page.locator('main')).toContainText('This post was removed.');
});

test('R26 a bad link gets one plain message', async ({ page }) => {
  await page.goto('/#/remove/nothing.' + 'a'.repeat(43));
  await expect(page.getByRole('alert')).toHaveText('This link does not work. It may be old or incomplete.');
  await expect(page.locator('main a[href="#/contact"]')).toBeVisible();
  await axeAll(page, 'bad link');
});

test('R26 owner removal: an inline confirm with Keep and Escape, and bounced stops email', async ({ page }) => {
  await signIn(page, OWNER, 'Boss'); await openImport(page); await publish(page);
  await page.getByRole('button', { name: 'Remove Shop assistant' }).click();
  await expect(page.locator('[data-keep]')).toBeFocused(); await axeAll(page, 'remove confirm');
  await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: 'Remove Shop assistant' })).toBeFocused();
  await page.getByRole('button', { name: 'Mark bounced: Shop assistant' }).click(); await page.click('[data-yes]');
  await expect(page.locator('#imp-msg')).toHaveText('Post removed. We will not email that address.');
  await expect(page.locator('[data-imp]')).toContainText('Removed');
  await fill(page); await page.click('button:has-text("Review")'); await page.click('#pub');
  await expect(page.locator('#cerr')).toHaveText('That address asked us not to email it.'); await expect(page.locator('#cerr')).toBeFocused();
});

for (const scheme of ['light', 'dark']) {
  test(`R26 320px with 200% text, ${scheme}: no sideways scroll on the form, confirm, list, apply or remove page; axe clean`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own viewport');
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 320, height: 700 });
    await signIn(page, OWNER, 'Boss'); await openImport(page);
    await noSideScroll(page, 'form 100%'); await axeAll(page, `form 320 ${scheme}`);
    await bigText(page); await noSideScroll(page, 'form');
    await fill(page, { email: 'averyveryverylongaddressname@subdomain.example.co.in' }); await page.click('button:has-text("Review")'); await noSideScroll(page, 'confirm');
    await page.click('#pub'); await expect(page.locator('#imp-msg')).toContainText('Published'); await noSideScroll(page, 'list');
    await page.getByRole('button', { name: 'Remove Shop assistant' }).click(); await noSideScroll(page, 'remove confirm');
    const link = await removeLink(page);
    await page.goto(link); await expect(page.locator('#gone')).toBeVisible(); await noSideScroll(page, 'remove page'); await axeAll(page, `remove page 320 200% ${scheme}`);
    const targets = await page.locator('#acts button').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
    expect(Math.min(...targets)).toBeGreaterThanOrEqual(44);
    await become(page, 'sam@example.com', 'Sam'); await bigText(page);
    await page.goto(link.replace(/remove\/(\w+)\..*/, 'apply/$1')); await expect(page.locator('#held')).toBeVisible(); await noSideScroll(page, 'apply');
  });
}
