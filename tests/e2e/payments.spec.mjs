import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
// R4 R24 (ADR 0008): the Credits screen in every payment state: idle, checking a redirect order, credited, not completed, payments not open.
test.use({ locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
test.beforeEach(async ({ context }) => { await context.route('**/js/config.local.js', (r) => r.abort()); });

const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
// A stub store that behaves like the Firebase one for payments. `body` overrides methods (JS source).
const stubStore = (page, body) => page.route('**/js/data.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `
  export { STATUSES, LIMITS, RULES } from './store.js';
  export const store = { mode: 'firebase', canTestPay: false, init: async () => {}, refresh: async () => {}, session: () => ({ uid: 'u', name: 'T', email: 't@x.com', role: 'seeker', credits: 0 }),
    listJobs: async () => [], history: async () => [], paymentInfo: async () => ({ open: true, sandbox: true }), ...({${body}}) };` }));

test('R4 Credits: idle with pack buttons and the sandbox line; axe AAA', async ({ page }) => {
  await stubStore(page, '');
  await page.goto('/#/wallet'); await expect(page.locator('h1')).toHaveText('Credits');
  await expect(page.locator('[data-pack]').first()).toBeVisible();
  await expect(page.locator('main')).toContainText('Test mode: no real payment is taken.');
  await expect(page.locator('#pay-check')).toHaveCount(0);
  await axeAll(page, 'credits idle');
});

test('R11 Credits: payments not open shows the message and no pack buttons; axe AAA', async ({ page }) => {
  await stubStore(page, `paymentInfo: async () => ({ open: false, sandbox: false })`);
  await page.goto('/#/wallet'); await expect(page.locator('#not-open')).toContainText('Payments are not open yet.');
  await expect(page.locator('[data-pack]')).toHaveCount(0);
  await axeAll(page, 'credits payments not open');
});

test('R4 Credits: opened with ?order= shows a polite status while checking', async ({ page }) => {
  await stubStore(page, `orderStatus: async (id) => { window.__asked = id; return window.__state || 'pending'; }`);
  await page.goto('/#/wallet?order=SHABCDEFGHIJKLMNOPQRS'); await expect(page.locator('#pay-check')).toHaveAttribute('role', 'status');
  await expect(page.locator('#pay-check')).toContainText('Checking your payment.');
  expect(await page.evaluate(() => window.__asked)).toBe('SHABCDEFGHIJKLMNOPQRS');
  await axeAll(page, 'credits checking');
});

test('R4 Credits: a not-completed order says so and keeps the pack buttons; axe AAA', async ({ page }) => {
  await stubStore(page, `orderStatus: async () => 'not-completed'`);
  await page.goto('/#/wallet?order=SHABCDEFGHIJKLMNOPQRS');
  await expect(page.locator('#pay-check')).toContainText('This payment was not completed.');
  await expect(page.locator('[data-pack]').first()).toBeVisible();
  await axeAll(page, 'credits not completed');
});

test('R4 Credits: a credited order announces it, drops ?order= from the address and shows the new balance; axe AAA', async ({ page }) => {
  await stubStore(page, `session: () => ({ uid: 'u', name: 'T', email: 't@x.com', role: 'seeker', credits: window.__paid ? 1 : 0 }), orderStatus: async () => { window.__paid = true; return 'credited'; }`);
  await page.goto('/#/wallet?order=SHABCDEFGHIJKLMNOPQRS');
  await expect(page.locator('#pay-check')).toHaveCount(0);
  await expect(page.locator('.credit').first()).toHaveText('1');
  expect(await page.evaluate(() => location.hash)).toBe('#/wallet');
  await axeAll(page, 'credits credited');
});

test('R4 Credits: a redirect checkout leaves the pack buttons disabled and does not claim credits were added', async ({ page }) => {
  await stubStore(page, `checkout: async () => ({ redirecting: true })`);
  await page.goto('/#/wallet'); const packs = page.locator('[data-pack]'); const n = await packs.count();
  await packs.first().click();
  for (let i = 0; i < n; i++) await expect(packs.nth(i)).toBeDisabled();
  await expect(page.locator('#live')).not.toContainText('Credits added.');
});
