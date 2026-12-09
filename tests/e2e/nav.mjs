// Shared e2e helpers for the R21 compact header. Under 78rem the nav links sit behind the "Menu" button.
export const menuVisible = (page) => page.locator('#menu-btn').isVisible();
export async function openMenu(page) {
  if (await menuVisible(page) && (await page.locator('#menu-btn').getAttribute('aria-expanded')) === 'false') await page.click('#menu-btn');
}
// The credits link lives in the header row (not the menu) under 78rem.
export async function navTo(page, text) {
  if (/^credits$/i.test(text) && await menuVisible(page)) return page.click('#hdr-credits');
  await openMenu(page); await page.click(`nav >> text=${text}`);
}
// R28: the account menu (round initials button) holds Security, Email notifications, Credits and Sign out.
export async function openAccount(page) {
  if ((await page.locator('#acct-btn').getAttribute('aria-expanded')) === 'false') await page.click('#acct-btn');
}
export async function signOut(page) { await openAccount(page); await page.click('#out'); }
// R18: override the sign-in flag (public/js/config.js) for a test, like the currency flag overrides do. Demo mode, no real config.
export const withSigninMethods = (context, methods) => context.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript',
  body: `export const FIREBASE_CONFIG = null; export const INTERNATIONAL_PAYMENTS = false; export const SIGNIN_METHODS = ${JSON.stringify(methods)};` }));
