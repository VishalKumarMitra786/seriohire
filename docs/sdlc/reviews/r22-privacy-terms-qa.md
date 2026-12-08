# R22 privacy, terms and refund text: QA review

Branch `feat/r22-privacy-terms` at `bc5eec4` (includes the merge of `origin/main` up to `4446941`). Scope: `git diff origin/main...HEAD` (`public/js/legal.js`, the four static pages, the legal unit and e2e tests, `TEST-PLAN.md`, `code-review.md`). Checked against `firebase/functions/`, both Firebase rules files, the browser stores, `app.js`, `config.js` and the deletion procedure in `RUNBOOK.md`.

## What I ran

Windows, Node 20.12.2. A scratch static server on port 4173 served this worktree's `public/` (no Python here).

| Check | Result |
|---|---|
| `npm run scan` | 169 files clean |
| `npm run check` | passed |
| `tests/unit/legal.test.mjs` | 11 passed |
| `npm test`, CRLF checkout | 241 passed, 4 failed |
| All unit tests on an LF export of `HEAD` | 243 passed, 1 skipped, 1 failed (`R5 detected currency`: `navigator is not defined` on Node 20) |
| Playwright `legal.spec`, mobile and desktop | 26 passed |
| Playwright, full suite | 220 passed, 15 skipped, 9 failed, every failure `ENOENT` on a file under `C:\tmp` (known on this machine) |
| Extra probe: 4 static pages and 4 hash routes at 320, 390 and 1280px, light and dark | no axe violations (A, AA and AAA contrast), no sideways scroll, every visible link and button reached by Tab with a focus style |
| Probe: sign up with no name (demo store, browser) | stored name is `Member` |
| Probe: Firebase store `apply` with 0 credits (SDK stub) | refused with `NO_CREDITS`; `applyToJob` never called |
| Mutations on the LF export (legal unit tests) | see Low 1 |

Not run: `npm run test:rules` (no rules change), anything against a live Firebase, Razorpay or Gemini project, screen reader, 200% zoom, forced colours.

## Confirmed

- The refund sentence ("Unused purchased credits can be refunded within 7 days of purchase, on request. Free credits are not refundable."), the operator line and the contact business details are unchanged.
- Static pages match `legal.js` (sync test; a hand edit to `privacy.html` fails it).
- Match the code: prices and pack example; 1 credit per job post, skills post and application; welcome credits and their daily cap; daily limits; 30 day visibility; close without reopen; hide at 3 reports; scam and contact screening; 2 MB PDF or Word resume; one application per job; statuses; refund and dispute reversal and blocking; automatic no-reply refund paused.
- Match the code: 90 day application purge, 2 day orphan cleanup, 10 minute resume link, public job description files and job records, skills post fields shown to members, Gemini and Razorpay inputs, Mumbai region, what `deleteMyData` removes and keeps. `RUNBOOK.md` has a manual procedure for emailed deletion requests that agrees with the page.

## Findings

### High
None.

### Medium

1. **The privacy page states a name default that no longer exists.** `public/js/legal.js` (privacy, "What we collect", first paragraph) and `public/privacy.html`: "If you give no name, we use the part of your email before the @." Since `4446941` (merged into this branch) the default is `Member` (`public/js/store-firebase.js:61`, `public/js/store.js:90`). Case: sign up with an email and no name; the account is named `Member`. Fix: "If you give no name, we show you as Member.", rebuild the pages, and add a test tying the sentence to the store code. Accounts created before that change may still carry the email prefix; if any exist in production, say so.

2. **The new "Free use" promise fails for a member with no credits.** `public/js/legal.js` (terms, "Free use"): an invited application "costs nothing". `public/js/store-firebase.js` `apply` calls `needCredit()` before the server, so an invited member with 0 credits and free invited applications left gets `NO_CREDITS` and cannot apply, although the apply screen says "free" and `applyToJob` would accept it. The demo store does not have this check. The defect is older than this PR; the terms sentence is new. Fix: let the browser skip the credit check for an invited free application, with a test (a code change, can be its own PR merged first), or state in the terms that the balance must hold at least 1 credit until that is fixed.

### Low

1. **Some new tests check wording, not behaviour.** Changing `retentionDays`, `postsPerDay` or `WELCOME_CREDITS`, the static HTML or the refund sentence fails the tests. These changes did not: `deleteMyData` also deleting `jobs`; an email field added to application records; the name default changed to the email address. The deletion and visibility tests (`tests/unit/legal.test.mjs`) match phrases in the text only, so the `TEST-PLAN.md` wording "text matches the code (... deletion)" is stronger than the coverage.
2. "Close your open posts first, because deleting your account does not close them": skills posts are deleted by `deleteMyData`, so this is true of job posts only. Say "job posts".
3. "An empty account record marked as deleted": the record keeps role, currency, the welcome flag, the free invited count and the deletion time. No name or email. "A record without your name" would be exact.
4. The refund page says bought and free credits show as one balance but not which are counted as used first, so "unused purchased credits" can be disputed when a member has both.
5. Passkeys are off, and the page says nothing about them. Update the privacy text before `PASSKEY_ENABLED` is turned on; no test catches that switch.

Verdict: PASS WITH FIXES
