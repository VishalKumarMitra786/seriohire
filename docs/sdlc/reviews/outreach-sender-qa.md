# Outreach sender (ADR 0007): QA review

PR #87, branch `feat/outreach-sender`, reviewed commit f610451 (re-review after 0fdd26a), against `origin/main`. Reviewed the full `git diff origin/main...HEAD` (21 files) and the changes since the previous record.

## What I ran
- Full unit suite (`node --import ./tests/stubs/register.mjs --test tests/unit/*.test.mjs`): 391 tests, 385 pass, 5 fail. The 5 are exactly the known local failures: R5 currency, static pages sync, R21 CSS, R22 SITE_URL env hosts, passkey ESM URL scheme.
- `node --check` on every `firebase/functions/*.js`: clean. `node scripts/secret-scan.mjs --all`: 252 files clean.
- Not run: rules tests and e2e (Java emulator not available here). CI must pass them. No UI change.

## Earlier items
The ceiling test (20 a day, 3 days, CAPS.day, hardDaily, CAPS.month) and the M1, L1, L2 tests from the previous round are still green. The previous QA Medium stays fixed.

## New in f610451: recipient handling
`recipientOf()` accepts only a string that `cleanAddress` returns unchanged. `buildMessage()` throws without a valid `to`. `run()` re-validates the stored address at send time; a scrubbed, empty or malformed address is marked `failed` and never sent. Only the plain `to` string is set: no cc, bcc, envelope, sender, attachments or html. The Google limit pattern is narrowed to the sending quota only, and a full recipient mailbox is a soft failure (retry with an attempt count, no suppression, no stop).

| Mutation (scratch edit, restored with `git checkout`, nothing committed) | Result |
|---|---|
| `recipientOf` accepts any non-empty string | Fails the send-time validation test. Caught |
| `to` removed from the message | Fails both M2 tests. Caught |
| `bcc` added to the message | Fails the exactly-one-recipient test. Caught |
| Send-time check in `run()` removed | Fails the validation test. Caught |
| Recipient-full rule removed | Fails L3. Caught |

Worktree clean after the mutations.

## Findings
High: none. Medium: none. Low: none.

Reviewed commit: f610451
Verdict: PASS
