# Outreach sender (ADR 0007): QA review

PR #87, branch `feat/outreach-sender`, reviewed commit 0fdd26a (re-review after my earlier FAIL on e83df4e), against `origin/main`. Reviewed the full `git diff origin/main...HEAD` (21 files) and the changes since the earlier record.

## What I ran
- Full unit suite (`node --import ./tests/stubs/register.mjs --test tests/unit/*.test.mjs`): 388 tests, 382 pass, 5 fail. The 5 are exactly the known local failures: R5 currency, static pages sync, R21 CSS, R22 SITE_URL env hosts, passkey ESM URL scheme.
- `node --check` on every `firebase/functions/*.js`: clean. `node scripts/secret-scan.mjs --all`: 252 files clean.
- Not run: rules tests and e2e (Java emulator not available here). CI must pass them. No UI change.

## Earlier Medium: fixed
New test "the hard ceiling is 20 a day whatever dailyCap says": asserts `CAPS.day`, `LIMITS.hardDaily` equal 20 and `CAPS.month` equal 200; queues 60 contacts with dailyCap 500 and requires exactly 20 sent on each of three days and none left queued. Mutation `CAPS.day = 50` now fails that test.

## New behaviour added after the security review
| Behaviour | Test | Mutation proof |
|---|---|---|
| ECONNECTION, ESOCKET, or no SMTP reply code is `unknown`, never retried; only EAUTH, EDNS, ECONNREFUSED requeue | M1 | Adding ECONNECTION back to the retry list fails M1 |
| Google daily limit (550 5.4.5) is deferred: no suppression, contact stays queued, not a pause, stops for that day, resumes next day | L1 | Removing the QUOTA check fails L1 |
| 90-day housekeeping blanks plain email and company, keeps the hashed id and status, skips queued and sending, logs a count with no address; runs from the schedule before the sender even while the switch is off (index.js) | L2 | Removing the blanking fails L2 |

All mutations were scratch edits restored with `git checkout`; nothing committed, worktree clean.

## Docs
RUNBOOK "retention and limits" and the ADR build notes match the code: 90-day scrub of address and company only, runs while the switch is off, count-only log; the quota reply is deferred via `deferredDay` and clears itself the next weekday; dropped connections are `unknown` and never resent. Earlier checks still hold: four switches, env flag false in all three env files and pinned by a test, placeholder template marked NOT YET APPROVED, no addresses or real company names in the diff, the eight PR deviations documented. Note: outreach.js shows as a whole-file change since my earlier record (line endings only); the logic changes are those listed above.

## Findings
High: none. Medium: none. Low: none.

Reviewed commit: 0fdd26a
Verdict: PASS
