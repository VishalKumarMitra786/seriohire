# R18 sign-in card layout: security review

Branch `feat/r18-signin-layout`, commit `3e5bbb0` against `main`. In scope: `public/js/app.js` (Name folded into `<details>` on the sign-in and confirm forms), `public/css/styles.css`, e2e tests, `docs/design/DESIGN-SYSTEM.md`. No functions, rules, `firebase.json`, workflow or package changes.

## What I ran

- Read the full diff, then the sign-in paths in `store-firebase.js` and `store.js`, the users rule in `firestore.rules`, the CSP in `firebase.json`, and where `ownerName` and `applicantName` are written and shown.
- `npm run scan`: 162 files clean.
- `npm run check` (Git bash as the script shell): passed.
- Unit tests (`node --test` with the stubs, Node 20.12.2; CI uses Node 22): 235 tests, 230 passed, 5 failed (R5 detected currency, legal pages in sync, R21 collapse point, R25 per-environment settings, R22 SITE_URL env files). On an export of `main` in a temporary folder, four of these names also failed; the R25 one could not be compared because two test files did not load there. The commit changes none of the legal, environment or functions files.
- `playwright test signin.spec signin-extra.spec passkey.spec`, mobile and desktop: 80 passed. A server was already listening on port 4173; I checked that its `app.js` and `styles.css` match this working tree byte for byte.
- Not run: the other e2e specs, rules tests, any test against a real Firebase project, browser autofill behaviour.

## Checked, no finding

- Account enumeration: the disclosure is static markup, the same for every visitor and email. Send link and confirm calls and their messages are unchanged.
- Escaping: the new markup holds no user data. The existing `esc(linkMsg)` is unchanged.
- CSP: no inline script, handler, new origin or request. `<details>` needs no script and the CSS is in the stylesheet.
- Credits, payments, auth logic, uploads and secrets: not touched.

## Findings

### High

None.

### Medium

**M1. Folding the field makes the email-prefix display name more likely, and the user is not told.** `public/js/app.js:311` and `:346`; default set at `public/js/store-firebase.js:61` and `:80`, and `public/js/store.js:90`.

- The default is older than this change: a new account with Name left empty is saved as the part of the email before `@`.
- That name is copied to `ownerName` and shown on public job pages ("Posted by", and `hiringOrganization` in JSON-LD, `firebase/functions/seo.js:16` and `:34`), in skills posts, and to job owners as `applicantName`. `safeName` runs the text screen but does not stop an ordinary prefix such as `first.last1987`. With a common mail provider the prefix can reveal the full address.
- This change does make the exposure worse. The field was visible before; now it is closed, so more new users will leave it empty. The only notice, "(shown on your posts)", is inside the closed section, and nothing says what is used when it is blank. "New here? Add your name" also reads as optional extra detail.
- I found no screen in `public/js` for changing the name afterwards, and posts keep the copied value.
- Failing case: a new user enters `first.last1987@example.com`, leaves the section closed, and posts a job. The public page shows "Posted by first.last1987".
- Fix: default to `Member` in place of the email prefix at the three places above (keep the Google `displayName` fallback if wanted), and add a test that a blank-name sign-up never shows the prefix. If the prefix must stay, say so in visible text outside the `<details>`, for example "If you add no name, the start of your email is shown publicly."

### Low

**L1. The hint understates where the name goes.** `public/js/app.js:311` and `:346`. "(shown on your posts)" leaves out applications, where the job owner sees it. Fix: "(shown on your posts and applications)".

## Result

M1 is a small fix inside this change's scope, so I am not passing it as it stands. After the fix, a new record is needed.

Verdict: PASS WITH FIXES
