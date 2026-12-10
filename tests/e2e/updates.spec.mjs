import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openMenu } from './nav.mjs';
// R28 "new" counts, the email setting and the stop link. Demo store: no email is ever sent.
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' })); });

const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const signIn = async (page, email, name = 'Pat') => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', name);
  await page.click('button:has-text("Send link")'); await expect(page.locator('h1')).toContainText('Hi,');
};
const noSideScroll = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways scroll: ${label}`).toBeLessThanOrEqual(0);
const db = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('jb_demo_v1')));
const runDigest = (page) => page.evaluate(async () => (await import('/js/store.js')).store.runUpdateDigest());
// Two members and one of everything: asha has an application on her job; ravi has an invitation and a status change.
const seed = (page) => page.evaluate(async () => {
  const { store } = await import('/js/store.js');
  const cv = new File(['cv'], 'cv.pdf', { type: 'application/pdf' });
  store.signIn({ email: 'asha@x.com', name: 'Asha' });
  const job = await store.createJob({ title: 'Zebra keeper', location: 'Pune', currency: 'INR', expected: 1, description: 'Look after zebras.' }, null);
  store.signIn({ email: 'ravi@x.com', name: 'Ravi' });
  const t = store.createTalent({ headline: 'Keeper', location: 'Pune', skills: 'Care', currency: 'INR' });
  const app = await store.apply(job.id, cv, '');
  store.signIn({ email: 'asha@x.com', name: 'Asha' });
  const second = await store.createJob({ title: 'Cook', location: 'Pune', currency: 'INR', expected: 1, description: 'Cook meals.' }, null);
  store.setStatus(app.id, 'shortlisted'); store.invite(t.id, second.id); store.signOut();
});
const badges = (page, scope, href) => page.locator(`${scope} a[href="${href}"] .new-badge`);

test('R28 counts show in the quick links and the menu, and opening the screen clears them', async ({ page }) => {
  await page.goto('/'); await seed(page);
  await signIn(page, 'asha@x.com', 'Asha');
  await expect(badges(page, '.quick', '#/myjobs')).toHaveText('1 new');
  await expect(badges(page, '.quick', '#/my')).toHaveCount(0);
  await openMenu(page); await expect(badges(page, '#nav-list', '#/myjobs')).toHaveText('1 new');
  await expect(page.locator('#nav-list a[href="#/myjobs"]')).toHaveAccessibleName('My jobs 1 new');
  await axeAll(page, 'menu and home with a count');
  await page.goto('/#/myjobs'); await expect(page.locator('h1')).toHaveText('My jobs');
  await expect(page.locator('.new-badge')).toHaveCount(0);
  await page.goto('/#/'); await expect(page.locator('h1')).toContainText('Hi,');
  await expect(page.locator('.quick a[href="#/myjobs"]')).toHaveText('My jobs');

  await signIn(page, 'ravi@x.com', 'Ravi');
  await expect(badges(page, '.quick', '#/my')).toHaveText('2 new');
  await page.goto('/#/my'); await expect(page.getByRole('heading', { name: 'Invitations 1 new' })).toBeVisible();
  await expect(page.locator('#nav-list .new-badge')).toHaveCount(0);
  await axeAll(page, 'my applications with a new invitation');
  await page.reload(); await expect(page.getByRole('heading', { name: 'Invitations', exact: true })).toBeVisible();
  await expect(page.locator('.new-badge')).toHaveCount(0);
});

test('R28 no email while it is off', async ({ page }) => {
  await page.goto('/'); await seed(page);
  expect(await runDigest(page)).toEqual({ sent: 0 });
  expect((await db(page)).outbox || []).toEqual([]);
});

test('R28 one email each with no names or titles; the stop link works signed out and the setting turns it back on', async ({ page }) => {
  await page.goto('/'); await page.evaluate(() => localStorage.setItem('jb_demo_updates', '1')); await seed(page);
  expect(await runDigest(page)).toEqual({ sent: 2 });
  expect(await runDigest(page)).toEqual({ sent: 0 });
  const mail = (await db(page)).outbox.find((m) => m.to === 'ravi@x.com');
  expect(mail.text).not.toMatch(/Zebra|Cook|Asha|Ravi K/);
  const link = mail.text.match(/\/#\/stop-email\/\S+/)[0];

  await page.goto(link); await expect(page.locator('h1')).toHaveText('Stop update emails');
  await expect(page.locator('h1')).toBeFocused(); await axeAll(page, 'stop page');
  expect((await db(page)).users['ravi@x.com'].emailOff).toBeFalsy(); // opening the link changes nothing
  await page.getByRole('button', { name: 'Stop emails' }).click();
  await expect(page.locator('#smsg')).toContainText('Done. We will not send update emails.'); await expect(page.locator('#smsg')).toBeFocused();
  expect((await db(page)).users['ravi@x.com'].emailOff).toBe(true); await axeAll(page, 'stop page done');

  await signIn(page, 'ravi@x.com', 'Ravi');
  await page.click('.quick >> text=Email updates'); await expect(page.locator('h1')).toHaveText('Email updates');
  await expect(page.getByRole('checkbox', { name: 'Email me updates' })).not.toBeChecked(); await axeAll(page, 'settings off');
  await page.getByRole('checkbox', { name: 'Email me updates' }).focus(); await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#umsg')).toHaveText('Saved. Email updates are on.');
  expect((await db(page)).users['ravi@x.com'].emailOff).toBe(false); await axeAll(page, 'settings saved');
});

test('R28 a bad stop link says so and changes nothing; the settings page needs sign-in', async ({ page }) => {
  await page.goto('/#/stop-email/asha@x.com.nope');
  await page.getByRole('button', { name: 'Stop emails' }).click();
  await expect(page.locator('#serr')).toContainText('This link does not work.'); await axeAll(page, 'bad stop link');
  await page.goto('/#/emails'); await expect(page.locator('h1')).toHaveText('Sign in or sign up');
});

for (const scheme of ['light', 'dark']) {
  test(`R28 320px with 200% text and ${scheme}: no sideways scroll, axe clean`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/'); await seed(page); await signIn(page, 'ravi@x.com', 'Ravi');
    const big = () => page.addStyleTag({ content: 'html{font-size:200%}' });
    await big(); await expect(badges(page, '.quick', '#/my')).toHaveText('2 new');
    await noSideScroll(page, 'home'); await openMenu(page); await noSideScroll(page, 'menu'); await axeAll(page, `${scheme} menu`);
    for (const [hash, h1] of [['#/emails', 'Email updates'], ['#/stop-email/x.y', 'Stop update emails'], ['#/my', 'My applications']]) {
      await page.goto(`/${hash}`); await expect(page.locator('h1')).toHaveText(h1); await noSideScroll(page, hash); await axeAll(page, `${scheme} ${hash}`);
    }
  });
}

test('R28 desktop header stays inside the focus padding with both counts', async ({ page }) => {
  await page.goto('/'); await seed(page); await signIn(page, 'asha@x.com', 'Asha');
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jb_demo_v1')); d.notices['asha@x.com'] = { jobs: 120, invites: 120 }; localStorage.setItem('jb_demo_v1', JSON.stringify(d)); });
  for (const width of [1250, 1280]) {
    await page.setViewportSize({ width, height: 800 }); await page.goto('/#/post'); await page.reload();
    await expect(page.locator('#nav-list .new-badge')).toHaveCount(2);
    const m = await page.evaluate(() => ({ h: document.querySelector('header.site').getBoundingClientRect().height, sp: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) }));
    expect(m.sp, `header ${m.h}px at ${width}`).toBeGreaterThanOrEqual(m.h);
    await noSideScroll(page, `${width}`);
  }
});
