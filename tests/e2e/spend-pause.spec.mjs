import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
// R27 spend pause (ADR 0005). The demo store mirrors the server flag from localStorage key jb_demo_paused.
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.abort()); });

const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const noSideScroll = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways scroll on ${label}`).toBeLessThanOrEqual(0);
const signIn = async (page, email) => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', 'Pia Rao'); await page.click('button:has-text("Send link")');
  await expect(page.locator('h1')).toHaveText('Hi, Pia');
};
const setPaused = (page, on) => page.evaluate((v) => (v ? localStorage.setItem('jb_demo_paused', '1') : localStorage.removeItem('jb_demo_paused')), on);
const open = async (page, hash) => { await page.goto(`/${hash}`); await expect(page.locator('h1')).toBeVisible(); };
// One member with an open job, an invitation, a seeker post to invite, and the job id to apply to.
const seed = (page) => page.evaluate(() => {
  const db = JSON.parse(localStorage.getItem('jb_demo_v1')); const far = Date.now() + 864e5 * 9; const me = db.session;
  const job = (id, owner) => ({ id, owner, ownerName: 'Eve', title: `Job ${id}`, location: 'Pune', currency: 'INR', expected: 1, description: 'Work.', open: true, created: Date.now(), expires: far, reporters: [] });
  db.jobs.push(job('theirs', 'e@x.com'), job('mine', me));
  db.talent = [{ id: 't1', owner: 'e@x.com', ownerName: 'Eve', headline: 'Cook', location: 'Pune', skills: ['food'], about: '', open: true, created: Date.now(), expires: far }];
  db.invites = [{ id: 'i1', jobId: 'theirs', jobTitle: 'Job theirs', jobOwner: 'e@x.com', talentOwner: me, talentId: 'x', created: Date.now() }];
  localStorage.setItem('jb_demo_v1', JSON.stringify(db));
});
const SCREENS = [
  ['#/', 'form#filter'],
  ['#/?q=job', 'article.card'],
  ['#/post', null],
  ['#/looking', null],
  ['#/talent', 'article.card'],
  ['#/apply/theirs', null],
  ['#/my', 'article.card'],
  ['#/wallet', '#hh'],
];
const PAID = '#f, [data-pack], [data-invite], main a[href^="#/apply/"], main .btn[href="#/post"], main .btn[href="#/looking"], main .btn[href="#/wallet"]';

test('R27 paused: every affected screen says so, offers no paid action, and stays readable', async ({ page }) => {
  await signIn(page, 'pause@x.com'); await seed(page); await setPaused(page, true);
  for (const [hash, stillThere] of SCREENS) {
    await open(page, hash); await page.reload();
    await expect(page.locator('#paused-note'), hash).toContainText('Paused for now');
    await expect(page.locator('#paused-note'), hash).toContainText('Your credits are safe.');
    await expect(page.locator('h1'), hash).toHaveAttribute('aria-describedby', /paused-note/);
    await expect(page.locator(PAID), hash).toHaveCount(0);
    if (stillThere) await expect(page.locator(stillThere).first(), hash).toBeVisible();
  }
  await open(page, '#/'); await expect(page.locator('main')).toContainText('Job theirs');
});

test('R27 not paused: no note and the actions are there', async ({ page }) => {
  await signIn(page, 'open@x.com'); await seed(page);
  for (const hash of ['#/', '#/?q=job']) {
    await open(page, hash); await page.reload();
    await expect(page.getByRole('link', { name: 'Apply for Job theirs' })).toBeVisible(); await expect(page.locator('#paused-note')).toHaveCount(0);
  }
  await open(page, '#/'); await expect(page.locator('.welcome .btn')).toHaveText(['Buy credits', 'Post job', 'Post skills', 'Find people']);
  for (const hash of ['#/post', '#/looking', '#/apply/theirs']) { await open(page, hash); await expect(page.locator('#f')).toHaveCount(1); await expect(page.locator('#paused-note')).toHaveCount(0); }
  await open(page, '#/wallet'); await expect(page.locator('[data-pack]')).toHaveCount(3);
});

test('R27 paused: an empty job list does not suggest posting, and a search says paused where focus lands', async ({ page }) => {
  await signIn(page, 'empty@x.com'); await setPaused(page, true); await page.reload();
  await expect(page.locator('.cards')).toContainText('No jobs yet.'); await expect(page.locator('.cards a')).toHaveCount(0);
  await expect(page.locator('.welcome .btn')).toHaveText(['Find people']);
  await page.fill('#q', 'cook'); await page.click('#go');
  await expect(page.locator('#count')).toBeFocused(); await expect(page.locator('#count')).toHaveAttribute('aria-describedby', 'paused-note');
  await expect(page.locator('#paused-note')).toBeVisible();
});

test('R27 a pause that begins while a page is open refuses the action, charges nothing and says why', async ({ page }) => {
  await signIn(page, 'race@x.com'); await seed(page);
  await open(page, '#/post'); await page.fill('#t', 'Cook'); await page.fill('#l', 'Pune');
  await setPaused(page, true); await page.click('button:has-text("Post job")');
  await expect(page.locator('#err')).toContainText('Paused for now');
  await open(page, '#/talent'); await setPaused(page, false); await page.reload(); await expect(page.locator('[data-invite]')).toHaveCount(1);
  await setPaused(page, true); await page.click('[data-invite]');
  await expect(page.locator('#paused-note')).toBeVisible();
  const db = await page.evaluate(() => JSON.parse(localStorage.getItem('jb_demo_v1')));
  expect(db.users['race@x.com'].credits).toBe(2); expect(db.jobs.length).toBe(2); expect(db.invites.length).toBe(1);
});

test('R27 owner import page: no form while paused', async ({ page }) => {
  await signIn(page, 'owner@example.com'); await setPaused(page, true);
  await open(page, '#/import');
  await expect(page.locator('#paused-note')).toBeVisible(); await expect(page.locator('#imf')).toHaveCount(0);
  await axeAll(page, '#/import');
});

for (const scheme of ['light', 'dark']) {
  test(`R27 paused screens: axe incl. AAA, and 320px with 200% text, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page, 'a11y@x.com'); await seed(page); await setPaused(page, true);
    for (const [hash] of SCREENS) { await open(page, hash); await page.reload(); await expect(page.locator('#paused-note')).toBeVisible(); await axeAll(page, hash); }
    await page.setViewportSize({ width: 320, height: 800 });
    for (const [hash] of SCREENS) {
      await open(page, hash); await page.reload(); await expect(page.locator('#paused-note')).toBeVisible();
      await page.addStyleTag({ content: 'html{font-size:200%}' });
      await noSideScroll(page, hash);
    }
  });
}
