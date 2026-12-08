# R18 Sign-in card layout: QA re-review

Branch `feat/r18-signin-layout`, commit `7fd7301`, against `main`. Requirements R18 and R14. Follows `r18-signin-layout-qa.md`. Files in scope: `public/css/styles.css`, `public/js/app.js` (`/signin`, `/confirm`), `public/js/store.js`, `public/js/store-firebase.js`, the e2e specs, `docs/sdlc/TEST-PLAN.md` and `docs/design/DESIGN-SYSTEM.md`. Reviewer did not build the change; no source or test file in the repository was edited.

## What I ran

Windows, Node 20 (CI uses 22), local static server, demo store, Chromium.

- `npm run scan`: 164 files clean. `npm run check`: passed.
- `npm test` in the checkout: 230 of 235 passed. In an LF-ending copy of the commit with a `navigator` stub for Node 20: 235 of 235.
- e2e, specs `errors`, `flow`, `home`, `inr-only`, `mobile-nav`, `passkey`, `signin`, `signin-extra`, `stats` and `stats-320`, mobile and desktop, from a scratch copy with `/tmp` redirected: 203 passed, 15 skipped, 0 failed. Other specs were not rerun.
- The two new tests (200% text, "Member") both fail when their fixes are reverted in a scratch copy (mobile project).
- Text size probes at 320px and 390px, 100%, 150%, 175% and 200%, by root font size and by the browser default font size setting, this commit and `main`: default sign-in, all methods with passkey, and the confirm page, with the name closed, open, after an error and with the phone code box.
- Confirm page: layout at 320, 390 and 1280px; error state at 100%, 150% and 200% text; axe with WCAG A to AAA tags, light and dark; tab order; signing in with no name.
- Firebase store with the SDK stub, capturing the profile write: email link in the same browser and via the confirm page, with no name or only spaces, and Google without a display name, all write "Member"; a typed name or Google display name is kept.
- Other pages at 200% text (home, terms, post, wallet, looking), compared with `main`.

Not run: `npm run test:rules` (no rules change), a real screen reader, real Windows high contrast, Firefox, Safari, a real phone, or a live Firebase project.

## Earlier findings

- Sideways scroll from the button at large text: fixed. Default sign-in and the confirm page have none at 320px or 390px up to 200%.
- Email prefix used as a public name: fixed in both stores. New members with no name are "Member".
- Confirm page layout: fixed. Narrow centred card, centred heading and button; axe clean.
- Hint text: now "(shown on your posts and applications)" on both screens.
- `100dvh` added after `100vh` (not tested on a device). Tests and a TEST-PLAN line added.

## Acceptance

- R18: only the flagged methods show, one primary button: met.
- R14: sign-up takes email and an optional name: met.

## Findings

High: none. Medium: none.

Low

1. `public/css/styles.css`, `.signin #msg`: with the phone method on, at 320px and 200% text the message "We sent a code to +91..." makes the page scroll sideways by 30px. `main` already scrolls by 19px here; the wider card padding adds 11px. Phone is off at launch, so it can wait; fix before turning phone on. Fix: `.signin #msg{overflow-wrap:anywhere}`.
2. `public/css/styles.css`, `.signin{padding:1.5rem 1.75rem}`: at 320px and 200% text the content column is very narrow, so "Send link" and the disclosure wrap word by word. Nothing is cut off. Padding such as `min(1.75rem,5vw)` would help.
3. `docs/sdlc/TEST-PLAN.md`: the new row sits after the "Not covered" paragraph, outside the table. Move it up into the table.
4. `tests/e2e/signin.spec.mjs`, 200% text test: it checks only the button against the card at 320px, not page width, 390px or the confirm page.
5. Product note: existing profiles keep any email-prefix name they already have, and I know of no screen to change a name, so a member who skips it stays "Member".

Seen, not caused by this change: at 200% text the home page scrolls sideways (150px at 320px, 80px at 390px) and terms by 30px at 320px, the same as on `main`.

Verdict: PASS
