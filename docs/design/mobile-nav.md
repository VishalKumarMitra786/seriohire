# Compact mobile header (R21)

Status: design proposal for the developer. Follows `docs/design/DESIGN-SYSTEM.md`. No production code changed. The developer updates DESIGN-SYSTEM.md in the same PR (section 11). Cost: none (no new reads, dependency or service).

## 1. Problem

Signed in at 390px the sticky header is 253px tall (300px at 320px). The nav `ul` holds up to 9 items (Jobs, Find people, Post job, Post skills, My jobs, My applications, credits pill, Sign out, currency select) and wraps to four rows. That is a third of the screen, on every page, always on top. It can cover a focused control (WCAG 2.4.11 Focus Not Obscured) and it pushes the page down for someone who is anxious and wants the next step.

Memorable element for this change: the **Menu button**. One calm, outlined button. Everything else in the row is quiet.

## 2. Plan in one paragraph

Under 78rem (raised from 48rem after measuring, see section 8) the header is one slim row: brand, credit count (signed in only), Menu button. The links live in a panel under the row that opens in the page flow (no overlay, no modal, no focus trap). On phones the header is **not sticky**, so it can never cover a focused item and a tall panel cannot fill a landscape screen. From 48rem the header is exactly as today (sticky, full nav, no Menu button) with a safer `scroll-padding-top`.

Tokens used: `--text`, `--card`, `--surface`, `--border`, `--rule`, `--focus`, `--primary` (avatar only, existing). No new colour, font or radius.

## 3. Wireframes

R24: the Display currency row is removed while `INTERNATIONAL_PAYMENTS` (design name `MULTI_CURRENCY`) is false; the select and its refocus code return only when it is true.

### Mobile 390px, signed in, menu closed (about 60px tall)

```
+--------------------------------------+
| [logo] SerioHire   (3 credits) [Menu]|  header.site, 1 row
+--------------------------------------+
| Hi, Vishal                           |  main starts here
```

### Mobile 390px, signed in, menu open (panel in page flow, pushes content)

```
+--------------------------------------+
| [logo] SerioHire   (3 credits) [Menu]|  Menu: aria-expanded="true", --surface fill
+--------------------------------------+
| Jobs                                 |  each row 48px, full width
| Find people                          |
| Post job                             |
| Post skills                          |
| My jobs                              |
| My applications                      |
| (A) Sign out                         |
| Display currency  [ INR  v ]         |
+--------------------------------------+
| Hi, Vishal                           |
```

### Mobile 390px, signed out

```
closed:  [logo] SerioHire                    [Menu]
open:    Jobs
         Sign in
         Display currency  [ INR  v ]
```

### Mobile 320px, signed in (may wrap to two rows; at most 120px)

```
+------------------------------+
| [logo] SerioHire             |
| (3 credits)           [Menu] |
+------------------------------+
```

At 200% zoom the viewport is about 160 to 195 CSS px wide: the row wraps to two or three lines. That is fine because the header is not sticky.

### Desktop 48rem and up: unchanged

```
| [logo] SerioHire   Jobs  Find people  Post job ... (3 credits) [Sign out] [INR] |
```

## 4. Behaviour

State lives in one attribute: `aria-expanded` on the Menu button. CSS reads it; JS only flips it.

| Event | Result |
|---|---|
| Activate Menu (Enter, Space, tap) | Toggle `aria-expanded`. Focus stays on Menu. Panel appears. |
| Tab from Menu when open | Goes into the panel in reading order (Jobs first). Panel is right after the button in the DOM, so order matches the screen. |
| Escape, anywhere, panel open | Close. If focus was inside the panel, move it to Menu. If it was elsewhere, leave it. |
| Choose a link | Close, then `menuBtn.focus()`. The router then moves focus to the page h1 on `hashchange` as it does today. Calling `focus()` first stops focus being lost to `body` when the link is the current page (no `hashchange`, so no router focus). |
| Sign out | Close (same click handler), then the existing sign-out code runs. |
| Change currency | Panel stays open. `renderNav()` replaces the list, so the select loses focus; after re-render, refocus `#vc` (one line; fixes a lost-focus issue that exists today). |
| `hashchange` (back button, link) | Close. |
| Viewport grows to 48rem or more | `matchMedia('(min-width:48rem)')` change listener sets `aria-expanded="false"`; CSS shows the full nav regardless. |
| Click outside | Nothing. It is not a modal; no outside-click or focus-out logic. |

No focus trap (the panel is not modal; the rest of the page stays reachable). No `inert`, no `aria-modal`, no `role=menu` (it is a list of links, not an application menu: do not add arrow-key handling or `role=menuitem`).

Screen readers: the button is announced "Menu, button, collapsed/expanded". The label never changes between "Menu" and "Close menu" (changing a label while `aria-expanded` also changes double-announces). Closed panel is `display:none`, so its links are out of the tab order and the accessibility tree. The nav keeps `aria-label="Main"`. The credit link in the header row has the visible text "3 credits" as its name (matches visible label, 2.5.3). The credits `li` inside the nav is `display:none` under 48rem, so the count is announced once.

Works without extra reads: nav is rendered from `store.session()` by `renderNav()`, as now.

Reduced motion: no animation at all (panel appears instantly). Nothing to add to the reduced-motion block.

## 5. Markup (`public/index.html`)

```html
<header class="site">
  <a class="brand" href="#/">...SerioHire</a>
  <a class="hdr-credits" id="hdr-credits" href="#/wallet" hidden></a>
  <button class="menu-btn" id="menu-btn" type="button" aria-expanded="false" aria-controls="site-nav">Menu</button>
  <nav id="site-nav" aria-label="Main"><ul id="nav-list"></ul></nav>
</header>
```

DOM order is brand, credits, Menu, nav: visual order and tab order match.

`renderNav()` additions (signed in): set `#hdr-credits` to `<span class="credit-pill"><span class="credit">N</span> credit(s)</span>`, remove `hidden`, set `aria-current="page"` when the route is `#/wallet`. Signed out: set `hidden`. Keep the existing pill `li` in the nav for desktop (CSS hides whichever copy is not for the current width, so it is never read twice).

## 6. CSS (about 30 lines, about 1.1 KB; tokens only)

```css
/* R21 compact mobile header */
.menu-btn,.hdr-credits{display:none}
nav .credit-pill,.hdr-credits .credit-pill{display:inline-flex;gap:.3rem;align-items:baseline;background:var(--surface);border-radius:999px;padding:.15rem .8rem;font-weight:700}  /* merge with the existing `nav .credit-pill` rule */
@media(min-width:48rem){html{scroll-padding-top:7.5rem}}  /* sticky header can be two rows here */
@media(max-width:47.99rem){
  header.site{position:static;padding:.4rem 1rem}
  .brand{margin-right:auto;font-size:1.2rem}
  .brand svg{width:28px;height:28px}
  .hdr-credits{display:inline-flex;align-items:center;min-height:44px;color:var(--text);text-decoration:none;border-radius:10px;font-size:.95rem}
  .hdr-credits[hidden]{display:none}
  .hdr-credits .credit-pill{padding:.15rem .6rem}
  .hdr-credits[aria-current="page"]{box-shadow:inset 0 -3px 0 var(--primary)}
  .menu-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;padding:0 .9rem;border:2px solid var(--border);border-radius:10px;background:var(--card);color:var(--text);font:inherit;font-weight:600;cursor:pointer}
  .menu-btn:hover,.menu-btn[aria-expanded="true"]{background:var(--surface)}
  header.site nav{display:none;flex-basis:100%;border-top:1px solid var(--rule);margin-top:.4rem;padding-top:.4rem}
  .menu-btn[aria-expanded="true"]+nav{display:block}
  header.site nav ul{flex-direction:column;align-items:stretch;gap:.1rem}
  header.site nav a,header.site nav button{min-height:48px;width:100%;padding:0 .75rem}
  nav li:has(.credit-pill){display:none}
  nav li:has(select){padding:.4rem .75rem}
}
```

Reuse: `header.site`, `.brand`, `nav a`/`nav button` look (hover, `aria-current` underline), `.credit-pill`, `.avatar`, `.sr-only`, focus ring. Menu button focus uses the global `:focus-visible` (3px, offset 3px, not clipped because the header has no `overflow:hidden`; keep it so). Links in the panel keep the existing inset focus ring.

Forced colours: the Menu button has a real border (system colour in forced mode); the panel links inherit system colours. Add nothing, but QA verifies. The inline `style="width:auto;min-height:44px"` on `#vc` stays for now; it must be `width:100%` in the panel, so move it to a class (`.vc`) in this change: one rule, `select.vc{width:auto;min-height:44px}` and `nav select.vc{width:100%}` under 48rem. (This removes an inline style, as `signed-in-home.md` asks.)

## 7. JS (about 15 lines, about 0.6 KB, in `app.js`, no dependency)

```js
const menuBtn = document.getElementById('menu-btn'), siteNav = document.getElementById('site-nav');
const setMenu = open => menuBtn.setAttribute('aria-expanded', String(open));
const menuOpen = () => menuBtn.getAttribute('aria-expanded') === 'true';
menuBtn.addEventListener('click', () => setMenu(!menuOpen()));
siteNav.addEventListener('click', e => { if (menuOpen() && e.target.closest('a,#out')) { setMenu(false); menuBtn.focus(); } });
addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen()) { const inside = siteNav.contains(document.activeElement); setMenu(false); if (inside) menuBtn.focus(); } });
addEventListener('hashchange', () => setMenu(false));
matchMedia('(min-width:48rem)').addEventListener('change', e => { if (e.matches) setMenu(false); });
```

The nav list is replaced by `renderNav()`, so listeners are on the stable `nav` element (delegation), not on the links. Total: about 1.7 KB, no new request.

## 8. Focus never hidden (2.4.11)

- Under 48rem the header is `position:static`, so nothing sticks and nothing can cover focus.
- From 48rem the header stays sticky. `scroll-padding-top:7.5rem` covers a two-row header (about 6.75rem) plus breathing room, so keyboard focus and `#open-jobs` scrolling land below it. The skip link and the `focus()` calls in `app.js` (h1, count line) rely on the same value.
- **Developer must measure.** The signed-in nav needs roughly 1000px in one row, so between 48rem and about 70rem it likely wraps to two rows even today. If QA finds the 48rem to 70rem header taller than 7rem, do one of: raise the collapse breakpoint for both the Menu rules and `scroll-padding-top` to the width where one row fits (replace `48rem` with that literal everywhere in this change), or lower the padding. Owner asked for 48rem and desktop unchanged, so the default stays 48rem; flag the tablet result in the PR.

## 9. Copy

| Place | Text |
|---|---|
| Menu button | Menu |
| Credit link (header row) | 3 credits (singular "1 credit") |
| Panel links | Jobs, Find people, Post job, Post skills, My jobs, My applications, Sign out (signed out: Jobs, Sign in) |
| Currency label (sr-only, existing) | Display currency |

"Menu" is one word and a noun, an exception to "verb first": it names the control, it is the word every phone user already knows, and a verb ("Open menu") would be wrong half the time. No aria-label (the visible text is the name). Link names unchanged; "My applications" is already in the nav.

## 10. Contrast notes (AAA, light and dark)

All pairs are existing tokens.

| Pair | Light | Dark |
|---|---|---|
| --text on --card (Menu text, panel links, brand) | 18:1 | 16:1 |
| --text on --surface (open Menu, credit pill, hover) | 16:1 | 13:1 |
| --border on --card (Menu button outline, needs 3:1) | 7.6:1 | 6.6:1 |
| --focus on --card/--surface | 18:1 / 16:1 | 13:1 (dawn) |

Approximate; QA confirms with axe (AAA colour rule) in both schemes with the menu open and closed.

## 11. Design-system changes (developer edits DESIGN-SYSTEM.md in the same PR)

- Tokens paragraph: change "Header is sticky" to "Header is sticky from 48rem; under 48rem it is one slim row (brand, credits, Menu) and not sticky."
- Patterns: add **Mobile header** (Menu disclosure button with `aria-expanded` and `aria-controls`, panel in page flow, Escape closes and returns focus, no trap, no overlay, no `role=menu`).
- Standards: add "Sticky chrome must never cover a focused item (2.4.11): keep `scroll-padding-top` at least the sticky header height."
- Buttons and links: "Menu" is the one allowed noun label (names a control; same word wherever it appears).
- Do not: no hamburger icon without the word "Menu"; no drawer or modal for site navigation.

## 12. Acceptance checklist (QA)

Size
- [ ] Signed in, 390px: header is one row, 64px or less (was 253px). Signed out: same.
- [ ] Signed in, 320px: header 120px or less (was 300px); no sideways scroll.
- [ ] Menu open at 390px: panel is 9 rows or fewer, nothing clipped, page below is pushed down, not covered.

Behaviour (390px)
- [ ] Menu opens and closes on click, Enter and Space; `aria-expanded` is true/false to match; `aria-controls` points to `site-nav`.
- [ ] Escape closes it; focus returns to Menu when it was inside the panel; Escape with the menu closed does nothing new.
- [ ] Choosing a link closes the panel and moves focus to the page h1 (or to Menu when the link is the current page). Focus is never on `body` afterwards.
- [ ] Closed panel links are not reachable by Tab and not in the accessibility tree.
- [ ] Sign out works from the panel. Changing the currency keeps the panel open and keeps focus on the select.
- [ ] Signed in: header row shows the same credit number as the Wallet page, and the number is announced once by a screen reader.
- [ ] Resize from 390px to 1024px with the menu open: full nav shows, no Menu button, no stuck state; resize back: menu is closed.

Desktop
- [ ] At 1024px and 1280px the header looks and works as before; sticky; no Menu button; credits pill in the nav.
- [ ] Between 48rem and 70rem the sticky header height is measured and reported; `scroll-padding-top` is at least that height.

Focus not obscured (2.4.11)
- [ ] Tab through a long page at 390px and at 1024px: every focused control is fully visible, never under the header.
- [ ] `#open-jobs` link and the skip link land with the heading visible below the header at 1024px.

Accessibility (axe, AAA rules on, zero violations) with menu open and closed, signed in and out, 320px, 390px, desktop, light and dark
- [ ] Contrast 7:1 for text; Menu outline 3:1 or more.
- [ ] Targets: Menu, credit link and panel links are 44px or more in height and width.
- [ ] Keyboard only: no trap; visible focus ring on Menu, credit link, every panel link and the select.
- [ ] 200% and 400% zoom: header wraps, nothing clipped, no sideways scroll, Menu still reachable.
- [ ] `prefers-reduced-motion`: no animation on open or close.
- [ ] `forced-colors: active`: Menu button has a visible border; focus visible; open state not shown by colour alone (the panel itself appears).
- [ ] No new inline `style=`; the old one on `#vc` is gone; no new colour, font or radius.

Copy
- [ ] Button text is exactly "Menu"; panel link names match the pre-change nav; no label change when open.
