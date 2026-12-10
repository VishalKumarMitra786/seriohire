# R26 parts 3 and 4 (claim, activity email, 10-day return, wording): QA review

Branch `feat/r26-import-claim`, commit 3c57d05 on origin/main 585714e. In scope: `firebase/functions/imports.js`, `index.js`, `mailcap.js`, `public/js/claim-ui.js`, `app.js`, `store*.js`, `store-import-demo.js`, `legal.js` and the generated legal pages, RUNBOOK, ADR 0004, `docs/design/owner-import.md`, and the new tests (`claim.test.mjs`, `claim.spec.mjs`, rules test).

## What I ran
- `node scripts/secret-scan.mjs --all`: 211 files clean. `npm run check`: syntax clean.
- Unit tests on an LF copy: 336 tests, 335 pass. The one failure is `R5 detected currency is a known code`, which is a local-environment failure, not part of this change (the diff does not touch it).
- E2E (browser + axe) on the LF copy, desktop and mobile: 282 passed, 20 skipped (project-specific skips), 0 failed, 0 flaky. This includes `claim.spec.mjs`: claim, "Not mine" with Keep and Escape, stranger sees nothing, 10-day return, close returns at once, activity mail limits, and 320px at 200% text plus dark with axe (AAA contrast rule and best-practice tags) on the note, claim, confirm, done, remove, apply and My applications screens.
- Not run: Firestore rules tests (no Java; CI only). Read the added rules test: after the move only the claimant and the applicant read the row, no new rule needed. No real Resend or Gemini calls; the activity-mail tests use a fake sender.
- Read the full diff against the R26 acceptance, ADR 0004 (including N1 to N6), and the design note.

## Checked against the acceptance
- Claim explicit: `listMine` returns title and name only, for a verified email, an active account, status `unclaimed`, inside the 90-day window, by `claimHash`. Nothing moves until a button. Different or unverified address sees nothing (tested). Met.
- "This is mine": statement shown, one transaction moves the post, deletes the address and claim hash, turns remove tokens into stop-only tokens, keeps `ownerFree` (history shows Free). Held applications and invitations then move in batches. A repeat press just finishes the move. An interrupted move (`movePending`) is finished by the next check and the daily task (tested). Met.
- "Not mine": inline Keep / confirm row, focus on Keep, Escape keeps; the removal reuses the remove-link path, suppresses the address, returns held credits. Met.
- Banner: `#claim-note` is inserted under the h1 on every signed-in screen except `#/claim`, never redirects, one call per page load. Met.
- Refund paths: 10-day pass (once, ledger id `unclaimed_<id>`, resume and note deleted, bare record kept, free ones get no credit, failed delete retried, claimed-first means nothing refunded); close, report-hide and removal return at once (`stampJobClosed` trigger and the demo store `demoClosed`); own application closed and returned. `AUTO_REFUND` untouched. Met.
- ADR 0004 N1 to N6: N2 (90 days), N3 (expired before file delete), N4 (claimant active, checked per row), N5/N6 via `limitEmail` and the strict pattern are all present and tested. Met.
- Activity mail: 1 a day and 5 in all per post, 50 a day, 90 with live notices, shared budget slot, fixed text with no applicant text, only to `OWNER_EMAILS` unless `IMPORT_EMAIL_ANYONE`, failure never affects applying. Met.
- Wording versus behaviour: apply screen, My applications, terms, privacy and refunds say 10 days, once, no request needed, free ones lose only the resume, and a unit test ties the text to `LIMITS` (heldDays 10, per day 1, per post 5, claimDays 90). The legal pages are regenerated and `UPDATED` is bumped in step. Met.
- Flags off means no change: all three switches are `false` in local, staging and production env files; with no imports there is nothing to see. Claim and the 10-day pass deliberately work whatever the switches say and during a spend pause (documented, tested).
- Demo parity: `store-import-demo.js` has `myImports`, claim, reject, sweep, activity and close hooks; `store.js` calls them only if present. Same labels and wording as the Firebase path.
- Accessibility: axe AAA clean on every screen above; Escape and focus behave; the status line takes focus after each action; 44px targets.

## Findings

### High
None.

### Medium
None.

### Low
1. Comment and code disagree in `moveRow` (`imports.js`). The comment says an application past its date is the ten-day pass's to return, but the code checks only `expired` and `refunded`, not `refundDueAt`. A claim made after day 10 and before the next daily pass moves the application to the claimant, with no refund. The legal text says "within 10 days of your application ... we return the credit". The window is under one day (the daily task) and the applicant's resume is delivered rather than lost, but wording and behaviour differ slightly. Fix: either skip rows whose `refundDueAt` has passed in `moveRow` (the pass then returns them) or say "about 10 days" on the apply screen and in the legal text.
2. `myImports()` makes one `listMyImports` call per signed-in page load for every user, even when the switches are off and no post exists. The cost model puts it under Rs 0.001, which is within the guardrail, but with the flags off it is a small behaviour addition (a function call, no visible change). Note only.
3. Legacy staging imports made before this change cannot be claimed (no `claimHash`); documented in the RUNBOOK. Note only.
4. Not verified here: the rules test and the first deploy of the two Firestore triggers (Eventarc permission, per the RUNBOOK). CI and the staging checks in the RUNBOOK cover them.

## Follow-up at 7b7f613 (fixes, origin/main with R28 merged)
Re-ran on an LF copy: secret scan clean (223 files); unit 365 of 366 pass (same single local-environment failure, `R5 detected currency is a known code`); full e2e 312 passed, 20 skipped, 0 failed, 0 flaky (desktop and mobile, includes the R28 account-menu, updates and news specs and the R26 claim spec with axe AAA).
- Finding 1 (late claim) fixed: `moveRow` now returns without moving when `refundDueAt <= now`, and `refundHeld` returns every past-due row whether or not the post was claimed since. A late claim never receives an overdue application. The legal text ("within 10 days") now matches.
- M2 (shared mail budget) fixed: resends and the first send now take a slot from `mailBudget/shared`, and the live-notice daily limit counts activity mail too (`live + activity < 90`).
- Claim hash is deleted when the window ends; a unit test covers it.
- Legal text: regenerated pages in sync (the sync unit test passes); the 10-day, 1 a day, 5 per post and 90-day numbers still match `LIMITS`.
- Coexistence: the R28 account menu, update counts and the claim banner share the header and h1 area; the full suite passes with all of them present. No spec shows all three on one screen at once, which I note as a Low gap (the banner is inserted after the h1 and the menu is in the header, so they do not overlap).
- New Low: the per-member cap (`claimCallsPerDay` 60) counts the sign-in check (`listMine`) too, and it is counted for every verified member, not only those with a matching post (the address check happens before the cap, but it only tests that the email is verified). So with the switches off each signed-in page load by a verified member writes one small `m-<uid>-<day>` counter document, which contradicts the code comment "a default deploy writes nothing". The cost is negligible. Also, a member who reloads more than 60 times a day gets "Too many tries today" on the next claim call, and the screen hides it (the check returns an empty list), so a heavy user could be unable to press "This is mine" until tomorrow. Suggest counting only calls where a post matched, or only `claim` and `reject`, and fixing the comment. Not blocking.

Verdict: PASS
