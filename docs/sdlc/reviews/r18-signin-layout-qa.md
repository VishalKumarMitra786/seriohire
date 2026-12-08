# R18 Sign-in card layout: QA review

Branch `feat/r18-signin-layout`, commit `3e5bbb0`, against `main`. Requirements R18, and R14 ("Sign up asks only for email and name"). Files in scope: `public/css/styles.css`, `public/js/app.js` (`/signin`, `/confirm`), the e2e specs and `docs/design/DESIGN-SYSTEM.md`. Reviewer did not build the change; no source or test file was edited.

## What I ran

Windows, Node 20.12.2 (CI uses 22), a local static server on port 4173, demo store, Chromium.

- `npm run scan`: 162 files clean. `npm run check`: passed.
- `npm test` in the checkout: 230 of 235 passed. The 5 failures all pass in an LF-ending copy of the commit with a `navigator` stub for Node 20 (235 of 235): four come from CRLF line endings, one from Node 20 having no `navigator`.
- `npm run test:e2e` (as `npx playwright test`, mobile 390px and desktop): 208 passed, 15 skipped, 9 failed. The failing specs write to `/tmp`, which does not exist here. `errors`, `flow` and `stats` specs rerun in a scratchpad copy with that path redirected: 46 passed, 14 skipped, 0 failed.
- Own Playwright probes:
  - Layout, this commit against `main`, at 1280x800, 390x800, 320x640, 640x400 (as 200% zoom of 1280x800) and 1280x1400: home signed out and in, sign-in, wallet, post, my applications, find people, `#/terms` and the four static legal pages. No sideways scroll; the footer ends at or below the bottom of the screen everywhere; `main` position and width and long-page scroll height are unchanged outside sign-in; no measured control under 44px (inline text links excluded).
  - Mobile menu open at 390, 320 and 640px, signed out and in: no axe violations, no sideways scroll, Escape returns focus to Menu.
  - Sign-in with the default flag, `email, google, phone`, the same plus `passkey`, and the confirm page (forced by a test route): light and dark, forced colours off and on, 1280, 390, 320 and 640px, name closed, name open and after an empty submit. axe with WCAG A to AAA tags and `color-contrast-enhanced`: clean in every combination except dark with forced colours, see below.
  - Keyboard: Email, then the disclosure, then (only when open) Name, then the submit button; Space opens, Enter closes, neither submits; 3px focus outline on each. Chromium exposes the summary as a disclosure "New here? Add your name" with `expanded=false`.
  - A name typed and then folded away is still saved. WCAG text-spacing overrides at 1280 and 320px: no sideways scroll. Text-only enlargement: see finding 1.

Not run: `npm run test:rules` (no rules change), a real screen reader, real Windows high contrast, Firefox, Safari, a real phone, and the Firebase store.

## Acceptance

- R18: only the flagged methods show, one primary button, dividers only with several methods: met.
- R14: sign-up still takes email and name only, but the name field is now hidden by default, see finding 2.

## Findings

High: none.

Medium

1. `public/css/styles.css`, `.signin .btn{min-width:11rem;...}`: **new overflow with larger text.** `min-width` beats `max-width:100%`, so the button leaves the card and the page scrolls sideways: 320px wide at 150% text (337px) and 200% (449px), 390px wide at 200% (449px). At 125% it fits. `main` has no overflow on this screen at 320px and 200% text. Affects every sign-in button (WCAG 1.4.4 / 1.4.10). Fix: `min-width:min(11rem,100%)`; I injected that rule in the browser and all six width and size cases had no sideways scroll. Add a test at 200% text.
2. `public/js/app.js`, the `.newname` disclosure on `/signin` and `/confirm`: **a skipped name becomes public.** A new person who does not open it gets the part of their email before `@` as their name (`public/js/store.js` `signIn`, `public/js/store-firebase.js` `ensureUser` and `finishLink`; confirmed in the demo). That name is shown on job and skills posts and to posters, and I found no screen to change it later. The fallback existed before, but folding the field makes it much more likely. Fix options: keep the field visible, or use a neutral fallback such as "Member", or have the product owner record that this is acceptable.

Low

- `/confirm` gets the disclosure but not the narrow centred card, compact heading or centred button, so the two sign-in screens look different.
- Hint "(shown on your posts)": the name is also shown to posters when you apply.
- `body{min-height:100vh}`: on phones with a collapsing address bar the footer may sit just below the fold; `100dvh` after `100vh` would avoid it (not tested on a device).
- Test gaps: the footer position is asserted only on sign-in, nothing checks the confirm disclosure's layout or enlarged text, and `docs/sdlc/TEST-PLAN.md` was not updated.

Seen, not caused by this change

- Dark with emulated forced colours: axe reports `color-contrast` on filled `.btn` elements. `main` reports the same on sign-in and home, and the screenshot shows readable white on black, so I treat it as an emulation effect.
- In forced colours the primary and secondary buttons look alike.
- At 320px with 200% text the signed-out home also scrolls sideways, the same as on `main`.

Findings 1 and 2 need a fix (or, for 2, a recorded decision) and then a new record.

Verdict: PASS WITH FIXES
