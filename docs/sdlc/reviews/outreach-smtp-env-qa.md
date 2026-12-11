# Outreach SMTP env values: QA review

PR #88, branch `fix/outreach-smtp-env`, reviewed commit c4aaa0a, against `origin/main` (ae23b78). Reviewed the full `git diff origin/main...HEAD` (4 files, 33 added lines, no deletions).

## Scope
Only `firebase/functions/env/{local,staging,production}.env` and the new `tests/unit/env-params.test.mjs` changed. The env files gain `OUTREACH_SMTP_HOST=smtp.gmail.com` and `OUTREACH_SMTP_PORT=465` (all three) and `SITE_URL=https://seriohire.com` (local only, same as the code default). No code, rules or secrets touched. No existing line was edited.

## Switches
`OUTREACH_ENABLED=false` in local, staging and production. The import switches are unchanged by this PR (the diff does not touch them): `OWNER_IMPORT_ENABLED`, `IMPORT_EMAIL_ENABLED` and `IMPORT_AI_ENABLED` are already `true` in staging on main, and false in local and production; `IMPORT_EMAIL_ANYONE` and `IMPORT_AI_PEOPLE_ENABLED` are false everywhere. The existing pinning tests still pass.

## New test
The regex `define(String|Boolean|Int)('NAME'` matches the 17 non-secret params in `firebase/functions/index.js`. `defineSecret` calls are not matched, so secrets are excluded. Every `define*` call in index.js has its name on the same line; there is no multi-line form today, and the regex tolerates whitespace or a newline after the opening parenthesis. Other files in `firebase/functions` have no `define*` calls. A sanity test asserts at least 15 names are found and that OUTREACH_SMTP_HOST and OUTREACH_ENABLED are among them, so a broken parse cannot pass silently.

Mutation (scratch edit, restored with `git checkout`, nothing committed): removing `OUTREACH_SMTP_PORT` from `staging.env` makes the test fail with `staging.env is missing OUTREACH_SMTP_PORT` (1 pass, 1 fail). Restored, worktree clean.

## Unit results against main
Full unit suite run with the project runner in this worktree and in a clean checkout of `origin/main` (node_modules linked).
- This PR: 424 tests, 418 pass, 5 fail.
- main: 422 tests, 416 pass, 5 fail.
- The same 5 fail on both: R5 detected currency is a known code; static pages are in sync with legal.js; R21 CSS collapse point; R25 per-environment settings; R22 SITE_URL env files match the environment table. These are existing local (Windows) failures.
- New failures caused by this PR: none. The 2 extra tests are the new env-params tests, both passing.
- The ESM-scheme files (passkey-client, qa-r16-r18, stats-client, store-firebase, R27 web store) are file-level load failures from the Windows runner and were not reported by this per-test run on either side; they are not related to this diff.

Not run: rules tests and e2e (no Java emulator here); CI must pass them. No UI change.

## Findings
High: none. Medium: none. Low: none.

Reviewed commit: c4aaa0a97b49d4f27c9d6353054daf9e3cc0f3d0
Verdict: PASS
