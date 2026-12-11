# Outreach sender (ADR 0007): QA review

PR #87, branch `feat/outreach-sender`, reviewed commit e83df4e2901792581111b1e513877cd563814668, against `origin/main`. Reviewed with `git diff origin/main...HEAD` (18 files: outreach.js, outreachcap.js, outreach-templates.js, index.js wiring, firestore.rules, three env files, two set-secrets workflows, RUNBOOK, COST-MODEL, template mirror, tests, package files).

## What I ran
- `tests/unit/outreach.test.mjs`: 23 pass, 0 fail.
- Full unit suite (`node --import ./tests/stubs/register.mjs --test tests/unit/*.test.mjs`): 384 tests, 378 pass, 5 fail. The 5 are exactly the known local failures: R5 currency, static pages sync, R21 CSS, R22 SITE_URL env hosts, passkey ESM URL scheme. None touch the new files.
- `node --check` on every `firebase/functions/*.js`: clean. (`npm run check` itself cannot run in this PowerShell: the Windows shell quirk, not the code.)
- `node scripts/secret-scan.mjs --all`: 250 files clean.
- Diff scan for email addresses: only the rules test uses a fixture `a@example.com`; no real address or company name in the diff. Tests build addresses at run time.
- Not run: rules tests and e2e (Java emulator not available here). CI must pass them. No UI change, so axe is not affected.

## ADR behaviour against tests
| Behaviour | Test | Result |
|---|---|---|
| Switch off (reads nothing) | test 1 | Covered |
| No state, paused, empty or wrong hash, weekend, missing secrets | test 2 | Covered |
| Hash mismatch after template edit | test 3 | Covered |
| Daily cap default 10, min(dailyCap, 20), resets next day, rerun sends nothing | test 4, 5 | Covered, but the ceiling of 20 is not truly pinned (finding 1) |
| Batch rules: max 20, one a week, role addresses only, no free mail, no CR/LF | import test | Covered |
| Suppression, opt-out wins race | tests 7, 13 | Covered |
| At-most-once, 4xx retry then failed, stale sending to unknown | tests 6, 8, 9 | Covered |
| 3 bounces in 20 pauses; 2 do not; any complaint pauses | tests 10, 11, 12 | Covered |
| Sender can pause, never approve or unpause | test 14 | Covered |
| Policy block pauses; login failure claims nothing, two pause | test 15 | Covered |
| Opt-out line and List-Unsubscribe in every mail, company as text only | test 16 | Covered |
| No address, company or message id in logs, reports, lastRun | test 17 | Covered |
| Owner-only callables, schedule inert while off | test 19 | Covered |
| OUTREACH_ENABLED=false in local, staging, production, pinned | env test | Covered; the three files all say false |
| Template is a placeholder marked NOT YET APPROVED, mirrored in docs | template test | Covered |

## Mutation check (scratch edits, all restored with `git checkout`; nothing committed, worktree clean)
| Mutation | Result |
|---|---|
| Remove the approved-hash guard in `run()` | Tests 2 and 3 fail. Caught |
| Remove the suppression check inside `claim()` | Test 7 fails. Caught |
| Stale `sending` goes back to `queued` instead of `unknown` | Test 9 fails. Caught |
| Raise the code ceiling `CAPS.day` from 20 to 50 | 0 failures. NOT caught |
| Raise the ceiling in outreach.js only (999) | 0 failures, but `reserve()` still caps at 20, so this is defence in depth, not a gap |

## Deviations in the PR body
All eight are reasonable and documented: unknown instead of requeue after a lost connection (safer, at-most-once), `verify()` before claiming, approval refuses a non-deployed hash, weekday cron plus in-code check, template inside functions with a docs mirror and a match test, `outreachStatus` counts only, address scan limited to new files, R22 as the nearest requirement ID. The pr-gate box for rules, e2e is correctly left unticked until CI runs them.

## RUNBOOK
Accurate against the code: four switches, secrets by name, approval by hash read from `outreachStatus`, pause, kill switch (pause, env flag or scheduler job, revoke app password and clear the hash), resume rules and the LOOP.md rule after a complaint. It tells the owner how to approve, pause and kill.

## Findings
High: none.
Medium 1: the hard ceiling of 20 a day is a listed ADR behaviour but is not pinned by a test. Changing `CAPS.day` to 50 passes every test, because the "500 is capped at 20" case has only 30 contacts queued (10 sent on day one, 20 left, so it sends all 20 anyway) and the budget test only checks counts at or below 20. Fix: queue 60 contacts in the cap test and assert exactly 30 sent after the second day, and assert `outreachcap.CAPS.day === 20` and `LIMITS.hardDaily === 20`. Then re-run the `CAPS.day` mutation.
Low: none.

Reviewed commit: e83df4e2901792581111b1e513877cd563814668
Verdict: FAIL
