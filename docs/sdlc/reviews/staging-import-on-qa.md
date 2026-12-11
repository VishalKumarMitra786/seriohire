# Staging import switches on, passkeys off (R26): QA review

PR #81, branch `feat/staging-import-on`, commit `1988b4d3c8019204b118f6bb29c8d0bbf0d59c28`, against `origin/main` `da81f02`. Owner decision 2026-12-11. Windows, Node 20.12.2. Reviewed with `git diff origin/main...HEAD` (4 files: `staging.env`, `import.test.mjs`, `import-ai.test.mjs`, `RUNBOOK.md`).

## What I ran
- `node scripts/secret-scan.mjs --all`: 231 files clean.
- `node --test tests/unit/`: 355 tests, 344 pass, 10 fail. All 10 are outside this diff and environmental: the known R5 currency, R21 CSS, R25 env hosts, R22 SITE_URL and static-pages CRLF failures, plus five files (`passkey-client`, `qa-r16-r18`, `stats-client`, `store-firebase`, R27 web store) that fail on Windows Node 20 with `ERR_UNSUPPORTED_ESM_URL_SCHEME` (https import). None touch the changed files. The affected suites `import`, `import-ai` and `prod-workflows` pass: 83 of 83.
- Mutation check: set `OWNER_IMPORT_ENABLED=true` in `production.env`; `import.test.mjs` failed with "production OWNER_IMPORT_ENABLED". File restored.
- Not run: e2e (no page or script code changed; env, tests and docs only).

## Acceptance
| Criterion | Result |
|---|---|
| Staging has `OWNER_IMPORT_ENABLED`, `IMPORT_EMAIL_ENABLED`, `IMPORT_AI_ENABLED` true | Met |
| `IMPORT_EMAIL_ANYONE` and `IMPORT_AI_PEOPLE_ENABLED` stay false in staging | Met, and asserted |
| `PASSKEY_ENABLED=false` in staging | Met, and asserted in `import.test.mjs`; production false (already asserted in `passkey.test.mjs` and `prod-workflows.test.mjs`) |
| Production and local untouched, every import switch false | Met: neither file is in the diff; all five import switches read false; the test asserts false for both for all five switches, so a true there fails |
| Code defaults stay false | Met: the `defineBoolean(..., { default: false })` assertion is kept |
| Passkey wording consistent | Met: RUNBOOK step 4 and the `staging.env` comment both say passkeys are off in both environments and can be turned on in an uncommitted local copy for the go/no-go check; step 3 of the email section agrees |

## Findings
High: none. Medium: none.

Low
1. `import-ai.test.mjs` line 269 keeps the `staging` exception inline on one long line with a comment in the middle; it works, but is hard to read. Not blocking.
2. `local.env` still has `PASSKEY_ENABLED=true` (unchanged, local only; the wording says "staging and production"). Fine.
3. RUNBOOK step 5 (the `SIGNIN_METHODS` variable on the staging GitHub environment) still reads as if passkeys are being turned on there; the server flag is now off, so the UI stays inert. Owner may want to unset that variable.

Verdict: PASS
