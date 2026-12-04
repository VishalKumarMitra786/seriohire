# QA record: R18 email-link-only sign-in (branch feat/signin-email-only, commits 1048fab and 01d96ed)

Reviewer: qa-engineer. Scope: R18 diff (flag `SIGNIN_METHODS`, `/signin` view, tests, runbook) plus regression hunt on the rest of the app.

## Results
- `npm run check`: pass. `npm run scan`: 115 files clean.
- `npm test`: 140/140 pass.
- `npm run test:e2e` (mobile 390 + desktop 1280) on 01d96ed: 145 pass, 1 fail on the first run (errors.spec 'layout: one open job ...' desktop, an axe timing flake, see finding 4); it passed on 2 immediate reruns. My file `tests/e2e/signin-extra.spec.mjs` has 10 tests x 2 projects, all pass.

## Acceptance mapping (R18)
| Criterion | Test |
|---|---|
| Default page: only email form, Send link is the single primary button, no Google/phone/reCAPTCHA/dividers, no "Phone code" demo copy | signin.spec "R18 default: /signin shows only the email form..." |
| No Google or recaptcha network requests (demo mode) | signin.spec "no reCAPTCHA or Google requests" |
| Keyboard order email, name, Send link; Enter submits | signin.spec "keyboard order is email, name, Send link" |
| axe incl. AAA, light and dark, with error shown, 390 and 1280 | signin.spec axe tests |
| 320px axe AAA light/dark, no horizontal scroll, 44px targets | signin-extra "320px" (new) |
| 390/1280 no horizontal scroll, 44px targets | signin.spec "no horizontal scroll and controls at least 44px" |
| Flag with all three methods restores old page; Google/phone tests pass under override | signin.spec "flag with all methods ..." (4 tests), flow.spec R18 Google/phone |
| Unknown values ignored, empty list falls back to email | signin.spec empty list; signin-extra unknown values and google+email (new) |
| Double click on Send link: one request, button disabled while running | signin-extra "double click on Send link" (new) |
| After link sent, a later invalid submit clears the old status text | signin-extra "after link sent..." (new) |
| Link sent: announced via role=status | signin-extra "email link sent" (new, stubbed Firebase-like store) |
| Invalid email: role=alert, no link requested | signin-extra (new) |
| Expired/used link message on /signin in role=alert | signin-extra (new) |
| Link opened on a different browser: confirm page, wrong email alert, right email signs in | signin-extra (new); unit store-firebase "different browser" |
| New account with name; existing account; welcome credits once | signin-extra "new account with a name" (new); signin.spec R16 |
| Entry points: nav Sign in, hero Sign up, "Sign in" on job card, redirects from post/looking/apply/wallet/my/myjobs | signin-extra "entry points" (new) |

## Findings (none blocking)
1. FIXED in 01d96ed and verified: Send link is disabled while sending, a second submit is ignored, and the button is re-enabled after a result or error.
2. FIXED in 01d96ed and verified: `#msg` is cleared on each submit, so the old status no longer sits beside a new error.
3. Unverified (needs real Firebase config, cannot be tested in demo mode): the Firebase Auth SDK itself may request Google hosts (for example the auth iframe or gapi) at init even when Google sign-in is hidden. The app adds no reCAPTCHA or Google code of its own with the flag off, and CSP already allows those hosts. Check the network panel once on staging. The "no Google/recaptcha requests" test only proves the app code in demo mode.
4. Test flake note: an axe run right after navigation sometimes reports `color-contrast-enhanced` on `.btn` when it ran right after navigation (page-enter fade/colour transition in progress). The latest full run showed it once in an older test (errors.spec layout, desktop); it passed on rerun. Not related to R18. My new tests wait 600 ms after reload; older tests do not, so a rare CI flake is possible (suggest the same wait in a follow-up).
5. The branch diff against local `main` also contains earlier R20-R24 commits (main is behind). Review covered the R18 commit 1048fab only; other records exist for those.

## Regression hunt
Full e2e suite (flow, errors incl. double submit and keyboard-only journey, home, mobile-nav, legal) passes. Copy is consistent: page title and h1 "Sign in or sign up"; nav "Sign in"; hero "Sign up"; job card link "Sign in" with accessible name "Sign in to apply for <title>". Requirement text, runbook and design system updated.

Verdict: PASS
