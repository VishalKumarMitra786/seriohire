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
export async function signOut(page) { await openMenu(page); await page.click('#out'); }
