# R26 parts 3 and 4 (claim, activity email, 10-day return): security review

Branch feat/r26-import-claim, commit 3c57d05, on origin/main 585714e. Design: ADR 0004 (including "Required in the build" N1 to N6), `r26-design-security.md`, `r26-design-2-security.md`, `r26-import-publish-security.md`. Scope: `firebase/functions/imports.js`, `index.js`, `mailcap.js`, `public/js` (claim screen, held-application wording, stores), legal pages, RUNBOOK, rules test, unit and e2e tests. `firestore.rules` is unchanged.

## What I ran
- `npm run scan`: 211 files clean. `npm run check`: pass.
- `claim.test.mjs` and `import.test.mjs`: 62 of 62 pass.
- `npm test`: 336 tests, 332 pass, 4 fail: R5 currency (locale, as in earlier reviews) and three that match the CRLF checkout of this worktree (R21 CSS, R25 env hosts, R22 SITE_URL). Not re-run on an LF export. CI must be green.
- Not run: rules tests (no Java; the added test and the existing rules were read), e2e and axe, any real email, trigger or deploy. The R28 merge was not available to me.

## Verified
- Claim is explicit and matches a verified address only. `claimerHash` needs `email_verified === true` and a valid address, and returns nothing when `IMPORT_HASH_KEY` is a placeholder or short (so a default deploy does no reads). The match is a keyed `claimHash` on the strict form (Gmail dots, `+tag` and googlemail folded; `+tag` kept elsewhere), compared in constant time. Nothing moves at sign-in: the check returns only title and name to the holder of that address, and the move needs the "This is mine" call. The screen asks once more before "Not mine". Every wrong id, wrong address, wrong status or missing post gives the same "not available" message, so ids cannot be probed. Posts imported before the hash split have no `claimHash` and cannot be claimed.
- Claim versus removal: both run in a transaction on `imports/<id>`. A claimed post cannot be removed ("taken over"), and a removed post cannot be claimed. An apply or invite racing a claim is serialised on the job or talent document, so a new application goes either to the held id or straight to the claimant.
- Move atomicity: one transaction hands over the post, clears `unclaimed` and `addedByOwner`, deletes the address and `claimHash`, and turns every remove token into a stop-only token. Held applications and invitations then follow row by row, each in its own transaction that re-checks the claimant (not deleted or blocked, N4), `movePending`, and `expired`/`refunded` (N3). An interrupted move is finished by the next claim press, by the daily task (`tend`), or by the pass. Repeat presses and two parallel callers move each row once. The account that added the post loses read access to both the post and the rows; before the claim nobody could read held rows except the applicant.
- 10-day return: one ledger row `unclaimed_<application id>` is read and written in the same transaction as the credit and the `refunded` flag, for every path (removal, close or report-hide, the pass, own application), so a credit returns at most once even if paths race. Free applications return no credit; a deleted applicant gets none but loses the resume. The row is marked `expired` before the file is deleted (N3), and the date is kept until the file is gone so a failed delete is retried. Claim, pass and removal race safely because each re-reads the row inside its transaction. Account deletion removes the applicant's applications; a refund running at the same time at worst credits an account that is then zeroed. A claimant who has deleted their account leaves rows held, and the pass returns them.
- Immediate return: `stampJobClosed` now calls `closeHeld` when an added, unclaimed job goes from open to closed (adder closes it, reports hide it). Removal sets `open:false` too but the status is already `removing`, so removal does its own work. An expired added job is returned by the pass.
- Stop-only links: after the claim `removeByLink` refuses (scope and status both checked); `stopByLink` only sets the suppression and `stopEmails`. Activity mail minted before a claim is converted with the others.
- Activity mail: fixed subjects and text (kind and one date only), recipient is the stored address on an unclaimed post inside the claim window, owner addresses only unless `IMPORT_EMAIL_ANYONE`, suppressed and stopped addresses skipped, one a day and five in all per post, 50 a day, and it stops when activity plus live notices reaches 90. A slot is taken in a transaction before sending, so a repeated trigger sends once, and a refused send gives the post's slot back. Applying and inviting never wait for email.
- Rules and pause: no rule change is needed (applications and invites are readable only by the applicant, inviter or the account the row now belongs to; clients cannot write them or set `unclaimed`). Claim, "Not mine" and the pass work whatever the switches or the R27 pause say, which is right (no paid Google action).
- Cost: two small created-document triggers that exit without a read unless the new row is held, one extra branch in the existing `stampJobClosed`, one single-field query a day for the pass, and one `listMyImports` call per page load per member (one hash check, then at most one user read and one indexed query; none while the hash key is a placeholder). About Rs 0.0001 per paid action at most.
- Wording that matches: the live notice, activity mail (the date and "once a day, five times"), the apply screen's held notice, and the refund and terms paragraphs agree with the code, except M1.

## Findings
High: none.

Medium
- M1 Promise the code does not keep. The terms and privacy text say "An application past its 10 days is never given to someone who confirms later", and the `moveRow` comment says the same. The code has no date check, and `claim.test.mjs` ("claimed before the pass ran, the application is theirs") asserts the opposite for an overdue row. So an overdue row is handed over if a claim arrives before the daily pass (up to about a day, longer if a pass fails). The activity email also says it "is deleted on <date>". Fix: either skip rows with `refundDueAt < now` in the claim's move only (the pass keeps its own path, which already returns them) and change that test, or reword the legal text and the email to "within about 10 days; if they confirm first, they receive it". Do one before enabling.
- M2 Shared mail budget is only half wired in this branch. Activity mail takes a slot from `mailBudget/shared`, but the live notice (`create`, `resend`) does not, and live notices check only their own 90 a day, not activity. Alone this branch can send up to 90 live plus 50 activity, above the Resend free plan's 100 a day. R28's branch adds the shared slot to `create` and `resend` and carries an identical `mailcap.js`. At the merge: keep R28's `takeBudget` calls in both, keep one `mailcap.js`, and add the activity count to the live check (`live + n`). Confirm in a new record. Resend refuses over the plan rather than billing it.

Low
- L1 `claimHash` is deleted at claim but not when the 90-day window ends (only `email` is). Delete both there, since it is only useful before then.
- L2 The pass reads 500 rows a day; rows whose file delete keeps failing could starve others. Watch `HELD REFUND FAILED`.
- L3 `moveHeld` looks at 500 held rows per round, and expired rows stay held, so more than 500 expired rows on one post could hide live ones from the move. Those live rows are then returned by the pass (fail safe, no loss of credit).
- L4 `listMyImports` and `claimImport` have no per-member cap (only `maxInstances: 5`). Reads are tiny; add a cache per hour if call volume grows.
- L5 After a passkey sign-in the ID token must carry the verified email (R25 go/no-go) or claim fails closed.
- L6 The activity email's "deleted on <date>" is approximate: the pass runs daily.

## Before turning it on
Staging, owner addresses only (RUNBOOK): add, claim, "Not mine", the 10-day pass with a back-dated row, close and report-hide, the stop link after claim, a forced second trigger. Production stays off until legal advice and these checks pass.

Verdict: PASS WITH FIXES
