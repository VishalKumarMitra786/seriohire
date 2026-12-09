import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
// R21 compact header: static checks on the shipped markup, CSS and JS (behaviour is covered in tests/e2e/mobile-nav.spec.mjs).
const read = (p) => fs.readFileSync(new URL(`../../public/${p}`, import.meta.url), 'utf8');
const html = read('index.html'), css = read('css/styles.css'), js = read('js/app.js');
const BP = '78rem';

test('R21 markup: brand, credits, Menu, nav in that order; Menu is a labelled disclosure', () => {
  const order = ['class="brand"', 'id="hdr-credits"', 'id="menu-btn"', 'id="site-nav"'].map((s) => html.indexOf(s));
  assert.ok(order.every((n) => n > 0) && [...order].sort((a, b) => a - b).join() === order.join(), 'DOM order');
  assert.match(html, /<button class="menu-btn" id="menu-btn" type="button" aria-expanded="false" aria-controls="site-nav">Menu<\/button>/);
  assert.match(html, /<nav id="site-nav" aria-label="Main">/);
  assert.match(html, /id="hdr-credits" href="#\/wallet" hidden>/);
  assert.doesNotMatch(html, /role="menu|aria-modal|aria-label="Menu|aria-haspopup/);
});

test('R21 JS: one flag (aria-expanded), Escape returns focus only from inside, resets on hashchange and resize', () => {
  assert.match(js, /e\.key === 'Escape' && menuOpen\(\)/);
  assert.match(js, /const inside = siteNav\.contains\(document\.activeElement\); setMenu\(false\); if \(inside\) menuBtn\.focus\(\)/);
  assert.match(js, /closest\('a,#out'\)\) \{ setMenu\(false\); menuBtn\.focus\(\)/);
  assert.match(js, /addEventListener\('hashchange', \(\) => setMenu\(false\)\)/);
  assert.ok(js.includes(`matchMedia('(min-width:${BP})')`));
  assert.doesNotMatch(js, /role.*menuitem|ArrowDown/);
});

test('R21 JS: header credits filled by renderNav, hidden when signed out, current page marked; currency refocus', () => {
  assert.match(js, /el\.hidden = !u/);
  assert.match(js, /credit-pill/);
  assert.match(js, /'aria-current', 'page'/);
  assert.match(js, /render\(false\)\.then\(\(\) => document\.getElementById\('vc'\)\?\.focus\(\)\)/);
});

test('R21 no inline style on #vc; class rule exists', () => {
  assert.doesNotMatch(js, /id="vc"[^>]*style=/);
  assert.match(js, /id="vc" class="vc"/);
  assert.match(css, /select\.vc\{width:auto;min-height:44px\}/);
  assert.match(css, /nav select\.vc\{width:100%\}/);
});

test('R21 CSS: collapse point is consistent; not sticky below it; scroll-padding covers the sticky header above it', () => {
  const below = `max-width:${parseFloat(BP) - 0.01}rem`;
  assert.ok(css.includes(`@media(${below}){\n  header.site{position:static`), 'static header under breakpoint');
  assert.ok(css.includes(`@media(min-width:${BP}){html{scroll-padding-top:7.5rem}}`));
  assert.doesNotMatch(css, /48rem\)\{html\{scroll-padding/);
  assert.match(css, /\.menu-btn\[aria-expanded="true"\]~nav\{display:block\}/);
  assert.match(css, /nav li:has\(\.credit-pill\)\{display:none\}/);
  assert.match(css, /\n\.credit-pill\{display:inline-flex/, 'pill rule is not scoped to nav');
  assert.match(css, /\.menu-btn,\.hdr-credits\{display:none\}/);
});

test('R21 CSS: targets are 44px or more and the Menu button has a real border', () => {
  assert.match(css, /\.menu-btn\{[^}]*min-height:44px;min-width:44px[^}]*border:2px solid var\(--border\)/);
  assert.match(css, /\.hdr-credits\{[^}]*min-height:44px/);
  assert.match(css, /header\.site nav a,header\.site nav button\{min-height:48px/);
});

test('R21 design system documents the header, label and standard', () => {
  const ds = fs.readFileSync(new URL('../../docs/design/DESIGN-SYSTEM.md', import.meta.url), 'utf8');
  for (const s of ['**Mobile header**', 'Sticky chrome must never cover a focused item', '"Menu" is the one allowed noun label', 'hamburger icon without the word "Menu"', 'not sticky']) assert.ok(ds.includes(s), s);
});

test('R28 account menu: initials button is a labelled disclosure before the nav; Sign out lives in it; no photo', () => {
  assert.match(html, /<button class="acct-btn" id="acct-btn" type="button" aria-expanded="false" aria-controls="acct-menu"><\/button>/);
  assert.ok(html.indexOf('id="menu-btn"') < html.indexOf('id="site-nav"') && html.indexOf('id="site-nav"') < html.indexOf('id="acct-btn"'), 'DOM order on desktop: nav, then the account button last');
  assert.match(js, /function placeAcct\(\)[^\n]*siteNav\.after\(acctBox\)[^\n]*menuBtn\.after\(acctBox\)/, 'moves after Menu on small screens');
  assert.match(js, /aria-label', `\$\{initials\(u\.name\)\}, account menu for \$\{u\.name\}`/);
  assert.match(js, /item\('#\/emails', 'Email notifications'\)/); assert.match(js, /pkListed\(\) \? item\('#\/security', 'Security'\)/);
  assert.match(js, /<button id="out" type="button">Sign out<\/button>/);
  assert.match(js, /e\.key === 'Escape' && acctOpen\(\)/);
  assert.doesNotMatch(html + js, /<img[^>]*acct|role="menu/);
});