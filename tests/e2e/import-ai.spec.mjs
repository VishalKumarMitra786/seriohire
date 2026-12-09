import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
// R26 part 2: paste or upload, the (fake) extractor fills the form, the owner checks and publishes. The demo store never calls Gemini.
const OWNER = 'owner@example.com';
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' })); });

const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
const signIn = async (page, email, name = 'Boss') => {
  await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', name);
  await page.click('button:has-text("Send link")'); await expect(page.locator('h1')).toContainText('Hi,');
};
const flags = (page, o) => page.evaluate((v) => localStorage.setItem('jb_demo_import', JSON.stringify(v)), o);
const openImport = async (page) => { await page.goto('/#/import'); await expect(page.locator('h1')).toHaveText('Add a post'); };
const POST = 'Company: Asha Traders\nTitle: Shop assistant\nLocation: Pune, India\nDescription: Help customers at the counter.\nPay: 240000';
const agree = async (page) => { await page.selectOption('#how', 'phone'); await page.fill('#on', '2026-01-02'); };
const aiFill = async (page, text = POST) => { await agree(page); await page.fill('#at', text); await page.check('#c3'); await page.click('#aigo'); };
const noSideScroll = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways scroll: ${label}`).toBeLessThanOrEqual(0);
const bigText = (page) => page.addStyleTag({ content: 'html{font-size:200%}' });
const db = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('jb_demo_v1')));

test('R26 AI: paste a job post, the form is filled for checking, nothing is published until Publish now', async ({ page }) => {
  await signIn(page, OWNER); await flags(page, { people: false }); await openImport(page);
  await expect(page.locator('#fh')).toHaveText('Add a job post');
  await expect(page.locator('select#ik')).toHaveCount(0); // the people path is hidden while its switch is off
  await expect(page.locator('#ai legend')).toHaveText('Fill it from a document (optional)');
  await axeAll(page, 'ai box');
  await aiFill(page);
  await expect(page.locator('#aimsg')).toContainText('The form is filled in. Check every field');
  await expect(page.locator('#aimsg')).toBeFocused();
  await expect(page.locator('#in')).toHaveValue('Asha Traders'); await expect(page.locator('#it')).toHaveValue('Shop assistant');
  await expect(page.locator('#il')).toHaveValue('Pune, India'); await expect(page.locator('#id')).toHaveValue('Help customers at the counter.'); await expect(page.locator('#ie')).toHaveValue('240000');
  await expect(page.locator('#at')).toHaveValue(''); // the pasted text is not kept
  const d = await db(page); expect(d.jobs.filter((j) => j.addedByOwner)).toHaveLength(0); expect(Object.keys(d.imports || {})).toHaveLength(0);
  await page.fill('#m1', 'asha@shop.in'); await page.fill('#m2', 'asha@shop.in'); await page.check('#c1'); await page.check('#c2');
  await page.click('button:has-text("Review")'); await expect(page.locator('#sum')).toContainText('Shop assistant');
  await page.click('#pub'); await expect(page.locator('#imp-msg')).toContainText('Published');
  const after = await db(page); const [pid, imp] = Object.entries(after.imports)[0];
  expect(imp.consent.agreedAi).toBe(true); expect(after.jobs.find((j) => j.id === pid).title).toBe('Shop assistant');
  expect(JSON.stringify(after)).not.toContain('Help customers at the counter.Pay');
});

test('R26 AI: the owner can still change the filled fields, and a post filled by hand records no AI use', async ({ page }) => {
  await signIn(page, OWNER); await openImport(page);
  await expect(page.locator('select#ik')).toBeVisible(); // demo has the people switch on
  await agree(page); await page.fill('#in', 'Asha'); await page.fill('#it', 'Cook'); await page.fill('#il', 'Pune');
  await page.fill('#m1', 'a@shop.in'); await page.fill('#m2', 'a@shop.in'); await page.check('#c1'); await page.check('#c2');
  await page.click('button:has-text("Review")'); await page.click('#pub'); await expect(page.locator('#imp-msg')).toContainText('Published');
  expect(Object.values((await db(page)).imports)[0].consent.agreedAi).toBe(false);
});

test('R26 AI: a file works; the wrong kind of file and a missing tick are refused and the form stays', async ({ page }) => {
  await signIn(page, OWNER); await openImport(page); await agree(page);
  await page.click('#aigo'); await expect(page.locator('#aierr')).toHaveText('Paste the text or choose a file first.'); await expect(page.locator('#at')).toBeFocused();
  await page.fill('#at', POST); await page.click('#aigo'); await expect(page.locator('#aierr')).toContainText('Tick the box'); await expect(page.locator('#c3')).toBeFocused();
  await page.check('#c3'); await page.selectOption('#how', ''); await page.click('#aigo'); await expect(page.locator('#aierr')).toContainText('how they agreed'); await expect(page.locator('#how')).toBeFocused();
  await agree(page);
  await page.fill('#at', ''); await page.setInputFiles('#af', { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('just text, not a PDF at all') });
  await page.click('#aigo'); await expect(page.locator('#aierr')).toContainText('Only a PDF or DOCX file can be read'); await expect(page.locator('#in')).toHaveValue('');
  await page.setInputFiles('#af', { name: 'job.pdf', mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n${POST}\n%%EOF`) });
  await page.click('#aigo'); await expect(page.locator('#aimsg')).toContainText('The form is filled in'); await expect(page.locator('#it')).toHaveValue('Shop assistant');
  await expect(page.locator('#aierr')).toHaveText('');
  await page.setInputFiles('#af', { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(2 * 1024 * 1024 + 10, 65) });
  await page.click('#aigo'); await expect(page.locator('#aierr')).toContainText('over 2 MB');
});

test('R26 AI: an injected or unsafe result is not passed through; the owner is told what was left out', async ({ page }) => {
  await signIn(page, OWNER); await openImport(page);
  await aiFill(page, 'Company: Asha Traders\nTitle: Registration fee of 500 required\nLocation: Pune\nDescription: Visit www.evil.example now');
  await expect(page.locator('#aimsg')).toContainText('We left out job title, description because it did not pass our checks.');
  await expect(page.locator('#it')).toHaveValue(''); await expect(page.locator('#id')).toHaveValue(''); await expect(page.locator('#in')).toHaveValue('Asha Traders');
});

test('R26 AI: when AI fill fails the owner is told to fill the form by hand', async ({ page }) => {
  await signIn(page, OWNER); await openImport(page);
  await aiFill(page, 'nothing useful here');
  await expect(page.locator('#aierr')).toHaveText('The AI could not find anything to use. Fill the form by hand.'); await expect(page.locator('#aierr')).toBeFocused();
  await page.fill('#in', 'Asha'); await expect(page.locator('#in')).toHaveValue('Asha');
});

test('R26 AI: switch off means no AI box; paused means no form at all and no extraction', async ({ page }) => {
  await signIn(page, OWNER); await flags(page, { ai: false }); await openImport(page);
  await expect(page.locator('#ai')).toHaveCount(0); await expect(page.locator('#imf')).toBeVisible();
  await flags(page, {}); await page.evaluate(() => localStorage.setItem('jb_demo_paused', '1')); await page.reload(); await expect(page.locator('h1')).toHaveText('Add a post');
  await expect(page.locator('#imf')).toHaveCount(0); await expect(page.locator('#ai')).toHaveCount(0); await expect(page.locator('#paused-note')).toContainText('Paused for now');
  await page.evaluate(() => localStorage.removeItem('jb_demo_paused'));
});

test('R26 AI: the daily caps stop the extractor and say to fill by hand', async ({ page }) => {
  await signIn(page, OWNER); await openImport(page); await agree(page);
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jb_demo_v1')); d.aiUse = { [new Date().toISOString().slice(0, 10)]: { n: 25, by: { 'owner@example.com': 25 } } }; localStorage.setItem('jb_demo_v1', JSON.stringify(d)); });
  await page.fill('#at', POST); await page.check('#c3'); await page.click('#aigo');
  await expect(page.locator('#aierr')).toContainText('25 AI fills'); await expect(page.locator('#aierr')).toContainText('Fill the form by hand');
});

for (const scheme of ['light', 'dark']) {
  test(`R26 AI 320px with 200% text, ${scheme}: no sideways scroll, axe AAA clean, keyboard reaches the button`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page, OWNER); await flags(page, { people: false }); await page.setViewportSize({ width: 320, height: 700 }); await openImport(page);
    await noSideScroll(page, 'form 100%'); await axeAll(page, `ai form 320 ${scheme}`);
    await aiFill(page); await expect(page.locator('#aimsg')).toContainText('The form is filled in');
    await noSideScroll(page, 'after fill'); await axeAll(page, `ai filled ${scheme}`);
    await bigText(page); await noSideScroll(page, 'form 200%'); await axeAll(page, `ai form 200% ${scheme}`);
    await page.fill('#at', 'x'); await page.fill('#at', ''); await page.focus('#c3'); await page.keyboard.press('Tab'); await expect(page.locator('#aigo')).toBeFocused();
  });
}
