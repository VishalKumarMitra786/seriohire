import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { signOut, withSigninMethods } from './nav.mjs';
// R25: add, sign in, remove, cancel, unsupported browser, flag off, nudge, and axe (AAA) on the new screens. Chromium only (CDP virtual authenticator).
// The demo store runs the real browser side (navigator.credentials) against a virtual authenticator.
const demoOnly = (context) => context.route('**/js/config.local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {};' }));
const ON = ['email', 'passkey'];
// The virtual authenticator answers an autofill (conditional) request at once, which would sign the test in on page load; real browsers wait for a tap.
// So every test except the autofill ones turns conditional mediation off.
test.beforeEach(async ({ context, page }, info) => {
  await demoOnly(context); await withSigninMethods(context, ON);
  if (!/autofill/.test(info.title)) await page.addInitScript(() => { if (window.PublicKeyCredential) PublicKeyCredential.isConditionalMediationAvailable = async () => false; });
});
const axeAll = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'wcag2aaa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe AAA on ${label}`).toEqual([]);
};
async function virtualAuthenticator(context, page, o = {}) {
  const cdp = await context.newCDPSession(page); await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, ...o } });
  return { cdp, authenticatorId };
}
const emailIn = async (page, email = 'pk@x.com') => { await page.goto('/#/signin'); await page.fill('#email', email); await page.click('.newname summary'); await page.fill('#name', 'Pat Kumar'); await page.click('button:has-text("Send link")'); await expect(page.locator('h1')).toContainText('Hi, Pat'); };
const addPasskey = async (page, name) => { await page.goto('/#/security'); if (name) await page.fill('#pkn', name); await page.click('#pk-add'); await expect(page.locator('#pk-msg')).toContainText('Passkey added'); };

test('R25 add a passkey: empty state, add, list with dates, focus on the new card, status announced; axe clean at each step', async ({ page, context }) => {
  await virtualAuthenticator(context, page); await emailIn(page);
  await page.goto('/#/security'); await expect(page.locator('h1')).toHaveText('Security'); await expect(page.locator('h1')).toBeFocused();
  await expect(page.getByText('You have no passkeys yet. You can always sign in with an email link.')).toBeVisible(); await axeAll(page, 'security empty');
  await page.fill('#pkn', 'Work phone'); await page.click('#pk-add');
  await expect(page.locator('#pk-msg')).toHaveText('Passkey added. Next time, choose Use passkey on the sign-in page.');
  await expect(page.locator('[data-pk] h3')).toHaveText('Work phone'); await expect(page.locator('[data-pk] h3')).toBeFocused();
  await expect(page.locator('[data-pk]')).toContainText('Not used yet'); await expect(page.locator('[data-pk]')).toContainText(/Added\s*\d{1,2} \w{3} 20\d\d/);
  await expect(page.locator('#pkn')).toHaveValue('');
  expect(await page.locator('h1, h2, h3').evaluateAll((hs) => hs.map((h) => h.tagName))).toEqual(['H1', 'H2', 'H2', 'H3']);
  await axeAll(page, 'security with a passkey');
});

test('R25 sign in with a passkey: lands signed in, same account, no extra credits; email field stays empty', async ({ page, context }) => {
  await virtualAuthenticator(context, page); await emailIn(page); await addPasskey(page, 'Phone');
  await signOut(page); await page.goto('/#/signin');
  await expect(page.locator('#pk')).toBeVisible(); await expect(page.locator('#email')).toHaveValue('');
  await page.click('#pk'); await expect(page.locator('h1')).toContainText('Hi, Pat');
  await expect(page.locator('header.site .credit:visible')).toHaveText('2'); // the same member: 2 welcome credits, nothing added
  await expect(page.locator('#pk-nudge')).toHaveCount(0); // never after a passkey sign-in
});

test('R25 sign-in page: Use passkey first, Send link secondary, one primary, hint linked, tab order, axe clean (idle and error)', async ({ page, context }) => {
  await page.goto('/#/signin'); await expect(page.locator('#pk')).toHaveText('Use passkey');
  await expect(page.locator('#pk')).toHaveAttribute('aria-describedby', 'pk-hint'); await expect(page.locator('#pk-hint')).toHaveText('Uses your fingerprint, face or screen lock.');
  await expect(page.locator('button:has-text("Send link")')).toHaveClass(/secondary/); await expect(page.locator('#si .btn:not(.secondary)')).toHaveCount(1);
  await expect(page.locator('#si')).toContainText('Lost your device? Send yourself a sign-in link.');
  await expect(page.locator('#pk-hint ~ *, #si')).not.toContainText('WebAuthn');
  await axeAll(page, 'signin with passkey');
  const order = []; await expect(page.locator('h1')).toBeFocused();
  for (let i = 0; i < 4; i++) { await page.keyboard.press('Tab'); order.push(await page.evaluate(() => document.activeElement.id || document.activeElement.textContent.trim())); }
  expect(order).toEqual(['pk', 'email', 'New here? Add your name', 'Send link']);
  // no device: the browser refuses -> plain "did not finish" error, focus stays on the button, usable again
  await virtualAuthenticator(context, page, { isUserVerified: false });
  await page.focus('#pk'); await page.keyboard.press('Enter');
  await expect(page.locator('#err')).toHaveText('Passkey sign-in did not finish. Try again, or use the email link below.');
  await expect(page.locator('#pk')).toBeFocused(); await expect(page.locator('#pk')).not.toHaveAttribute('aria-disabled', 'true'); await axeAll(page, 'signin passkey error');
});

test('R25 a passkey the server has never seen gives the "could not find" text (same as any failure)', async ({ page, context }) => {
  const v = await virtualAuthenticator(context, page); await emailIn(page); await addPasskey(page);
  await signOut(page); await page.evaluate(() => { const db = JSON.parse(localStorage.getItem('jb_demo_v1')); db.passkeys = []; localStorage.setItem('jb_demo_v1', JSON.stringify(db)); });
  await page.goto('/#/signin'); await page.click('#pk');
  await expect(page.locator('#err')).toHaveText('We could not find a passkey for this device. Use the email link below. After you sign in, you can add a passkey.');
  await expect(page.locator('#pk')).toBeFocused(); void v;
});

test('R25 cancel on the device: nothing is added, plain message, focus stays', async ({ page, context }) => {
  const v = await virtualAuthenticator(context, page, { isUserVerified: false }); await emailIn(page); await page.goto('/#/security');
  await page.click('#pk-add'); await expect(page.locator('#pk-err')).toHaveText('Nothing was added. Choose Add passkey to try again.');
  await expect(page.locator('#pk-add')).toBeFocused(); await expect(page.locator('[data-pk]')).toHaveCount(0); await axeAll(page, 'security cancelled');
  await v.cdp.send('WebAuthn.setUserVerified', { authenticatorId: v.authenticatorId, isUserVerified: true }); await page.click('#pk-add'); await expect(page.locator('[data-pk]')).toHaveCount(1);
});

test('R25 adding the same device twice says so plainly', async ({ page, context }) => {
  await virtualAuthenticator(context, page); await emailIn(page); await addPasskey(page); await page.click('#pk-add');
  await expect(page.locator('#pk-err')).toHaveText('This device already has a passkey for you. Remove it first, or add one on another device.'); await expect(page.locator('[data-pk]')).toHaveCount(1);
});

test('R25 remove: confirm row, Keep and Escape restore, confirm removes, last-passkey wording, focus, then it cannot sign in', async ({ page, context }) => {
  await virtualAuthenticator(context, page); await emailIn(page); await addPasskey(page, 'Home laptop');
  const rm = page.locator('[data-pk] [data-rm]'); await expect(rm).toHaveAccessibleName('Remove passkey Home laptop');
  await rm.click(); await expect(page.locator('[data-pk]')).toContainText('Remove Home laptop? This is your last passkey. You can still sign in with an email link.');
  await expect(page.locator('[data-keep]')).toBeFocused(); await axeAll(page, 'security confirm');
  await page.click('[data-keep]'); await expect(rm).toBeFocused();
  await rm.click(); await page.keyboard.press('Escape'); await expect(rm).toBeFocused(); await expect(page.locator('[data-keep]')).toHaveCount(0);
  await rm.click(); await page.click('[data-yes]');
  await expect(page.locator('#pk-msg')).toHaveText('Passkey Home laptop removed. You can still sign in with an email link.'); await expect(page.locator('#pk-list')).toBeFocused();
  await expect(page.locator('[data-pk]')).toHaveCount(0);
  await signOut(page); await page.goto('/#/signin'); await page.click('#pk'); await expect(page.locator('#err')).toContainText('We could not find a passkey');
});

test('R25 a 40-character name wraps and there is no sideways scroll', async ({ page, context }) => {
  await virtualAuthenticator(context, page); await emailIn(page); await addPasskey(page, 'W'.repeat(40));
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    small: [...document.querySelectorAll('main button, main input, main a')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.id || e.textContent.trim()) }));
  expect(m.sw).toBeLessThanOrEqual(m.cw); expect(m.small).toEqual([]);
});

test('R25 nudge: once per device after an email sign-in, Dismiss moves focus to Security, never again; hidden at zero credits', async ({ page, context }) => {
  await virtualAuthenticator(context, page); await emailIn(page);
  await expect(page.locator('#pk-nudge')).toBeVisible(); await expect(page.locator('#pk-nudge')).toContainText('Use fingerprint or face next time');
  await expect(page.locator('#pk-nudge [role], #pk-nudge[role]')).toHaveCount(0); await expect(page.locator('.quick a', { hasText: 'Security' })).toBeVisible();
  await axeAll(page, 'home with nudge');
  await page.click('#pk-dismiss'); await expect(page.locator('#pk-nudge')).toHaveCount(0); await expect(page.locator('.quick a', { hasText: 'Security' })).toBeFocused();
  await page.reload(); await expect(page.locator('#pk-nudge')).toHaveCount(0);
  await page.click('.quick a:has-text("Security")'); await expect(page.locator('h1')).toHaveText('Security');
});

test('R25 nudge waits at zero credits', async ({ page, context }) => {
  await virtualAuthenticator(context, page); await emailIn(page, 'zero@x.com');
  await page.evaluate(() => { const db = JSON.parse(localStorage.getItem('jb_demo_v1')); db.users['zero@x.com'].credits = 0; localStorage.setItem('jb_demo_v1', JSON.stringify(db)); });
  await page.reload(); await expect(page.getByText('You have 0 credits')).toBeVisible(); await expect(page.locator('#pk-nudge')).toHaveCount(0);
});

test('R25 browser without passkeys: sign-in page is the email-only page; Security explains and still lists', async ({ page, context }) => {
  await page.addInitScript(() => { delete window.PublicKeyCredential; });
  await page.goto('/#/signin'); await expect(page.locator('#pk')).toHaveCount(0); await expect(page.locator('#si')).not.toContainText(/passkey|fingerprint/i);
  await expect(page.locator('button:has-text("Send link")')).not.toHaveClass(/secondary/); await expect(page.locator('#si .or')).toHaveCount(0);
  await emailIn(page); await expect(page.locator('#pk-nudge')).toHaveCount(0);
  await page.goto('/#/security'); await expect(page.getByText('This browser cannot use passkeys. Try another browser or device. Email links still work.')).toBeVisible();
  await expect(page.locator('#pk-add')).toHaveCount(0); await axeAll(page, 'security unsupported'); void context;
});

test('R25 flag off: nothing shows, Security redirects home, no Security link', async ({ page, context }) => {
  await withSigninMethods(context, ['email']); await virtualAuthenticator(context, page);
  await page.goto('/#/signin'); await expect(page.locator('#pk')).toHaveCount(0); await expect(page.locator('#si')).not.toContainText(/passkey/i);
  await emailIn(page); await expect(page.locator('#pk-nudge')).toHaveCount(0); await expect(page.locator('.quick a', { hasText: 'Security' })).toHaveCount(0);
  await page.goto('/#/security'); await expect(page).toHaveURL(/#\/$/);
});

test('R25 Security redirects to sign-in when signed out', async ({ page }) => { await page.goto('/#/security'); await expect(page).toHaveURL(/#\/signin/); });

test('R25 autofill: the email field gains the webauthn token, nothing visible changes, axe stays clean', async ({ page, context }) => {
  await virtualAuthenticator(context, page); await page.goto('/#/signin');
  await expect(page.locator('#email')).toHaveAttribute('autocomplete', 'username webauthn');
  await expect(page.locator('h1')).toBeFocused(); await axeAll(page, 'signin with autofill token');
});

test('R25 autofill: a saved passkey chosen from the browser list signs in without touching the button', async ({ page, context }) => {
  await virtualAuthenticator(context, page); await emailIn(page); await addPasskey(page); await signOut(page); await page.goto('/#/signin');
  await expect(page.locator('h1')).toContainText('Hi, Pat'); // the virtual authenticator "picks" the passkey at once
});

test('R25 small screen 320px: sign-in and Security have no axe violations and no sideways scroll', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 700 }); await virtualAuthenticator(context, page);
  await page.goto('/#/signin'); await axeAll(page, 'signin 320'); await emailIn(page); await addPasskey(page, 'Work phone'); await axeAll(page, 'security 320');
  await page.click('[data-rm]'); await axeAll(page, 'security confirm 320');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('R25 dark scheme: sign-in and Security have no axe violations', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'dark' }); await virtualAuthenticator(context, page);
  await page.goto('/#/signin'); await axeAll(page, 'signin dark'); await emailIn(page); await addPasskey(page); await axeAll(page, 'security dark');
});
