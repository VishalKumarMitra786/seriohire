# R22 privacy, terms and refund text: security and privacy re-review

Branch `feat/r22-privacy-terms` at `a785cef`, `git diff origin/main...HEAD` (`origin/main` at `b252c89`). Follows `r22-privacy-terms-security.md` (PASS WITH FIXES: M1, M2, M3, L1). The branch diff holds the legal text, generated pages, legal tests, docs and review records. The M2 and M3 code fixes are already on `main` (#64) and merged into this branch.

## What I ran
- `npm run scan`: 176 files clean.
- `npm run check`: no errors.
- `node --test` on `legal`, `functions` and `storage-rules` unit tests: 39 pass. `store-firebase.test.mjs` failed to load in that run because I left out the stub loader; with `--import ./tests/stubs/register.mjs` it passes 14 of 14.
- `npm test` (Node 20.12.2, Windows, `core.autocrlf=true`): 249 tests, 245 pass, 4 fail (`currency` R5, `mobile-nav` R21 CSS, `passkey` R25 env files, `render-config` R22 env files). These are the same four as in the first review, in files this branch does not change. I did not run them on Node 22 or Linux. CI must be green.
- Read `legal.js`, the branch diff of text and tests, commit `b252c89` (functions, store, rules), `index.js`, `talent.js`, both rules files, `store-firebase.js`, the apply screen in `app.js`, and the default name lines removed by `4446941`.
- Searched the generated privacy page for the new sentences: all present, and the unit test confirms the pages match `legal.js`.
- Not run: e2e and axe, rules or Storage emulator tests, and any staging or production call.

## Earlier findings
- M1 (default name): fixed. The text says Member, which matches `ensureUser` and the demo store. The added sentence about older accounts is true: before `4446941` the default was the email prefix.
- M2 (free invited application at zero balance): fixed. `apply` skips the balance check when the caller has a free application left and holds an invitation for that job. `applyToJob` now finds the invitation by `jobId` and `talentOwner` inside the transaction, so the browser cannot claim a free one by itself; `freeInviteAvailable` checks the owner and the limit of 2, and `spendCredit` still refuses blocked accounts. The terms sentence is true in source and unit tests.
- M3 (job files listable): fixed. `jd/{uid}/{file}` now allows `get`, not `list`, and no other rule grants listing. Checked as text only. "Anyone with the link can download" is now accurate.
- L1 (omissions): all five sentences added and true.
  - Operators can access stored data: they run the Firebase project.
  - An invitation holds both account IDs and is readable only by those two members (`inviteSeeker`, `firestore.rules`).
  - Razorpay and Google keep their own records and logs after deletion.
  - Razorpay's payment window collects data under its own policy: the browser loads its checkout script.
  - Technical logs include IP addresses: this is standard platform request logging; I did not inspect live logs.

## High
None.

## Medium
None.

## Low (not blocking)
- Release order: the free-use and job-file statements are true only where the `b252c89` functions and Storage rules are deployed. Deploy `functions` and `storage` to each environment with, or before, these pages. I did not check what is deployed.
- Carried over, before production go-live: confirm the three scheduled jobs run and that the Gemini key's terms do not use inputs for training.
- Carried over: before passkeys are offered to real users, add the text ADR 0003 requires.
- Carried over: the unit test repeats the business address, and `docs/sdlc/PRODUCTION.md` line 23 still lists these text corrections as outstanding.

This branch introduces no money, credit, auth or secret exposure.

Verdict: PASS
