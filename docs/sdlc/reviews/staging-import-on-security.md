# Staging import switches on: security review

Branch feat/staging-import-on, commit 1988b4d3c8019204b118f6bb29c8d0bbf0d59c28, against origin/main. Scope: `firebase/functions/env/staging.env`, RUNBOOK, `import.test.mjs`, `import-ai.test.mjs`. Prior review: `r26-import-ai-security.md`.

## What I ran
- `node scripts/secret-scan.mjs`: 231 files clean.
- Read the full diff (4 files) and the code that consumes each switch. I did not run the full test suite or deploy anything.

## Verified
- No path to production: the only file that changes is `env/staging.env`. `deploy-production.yml` and `set-secrets-production.yml` copy `env/production.env` only; staging workflows copy `env/staging.env` only. `production.env` and `local.env` are untouched, and the tests now assert every import switch is `false` there (and staging `PASSKEY_ENABLED=false`). The production assertion is not weakened; the staging exception is an exact allow-list of three names.
- Code defaults are still `default false` for all five switches in `index.js` (`defineBoolean(..., { default: false })`), so an env file that lacks them stays off.
- Mail recipient: `IMPORT_EMAIL_ANYONE=false` stays in staging. `imports.js` `allowed()` sends only if `anyone === true` or the address is in the `OWNER_EMAILS` secret, so staging mail cannot reach third parties. Addresses are from a secret, not git.
- AI people path: `IMPORT_AI_PEOPLE_ENABLED=false` in staging; `extractImport` and `createImport` refuse skills posts while it is off. AI fill for job posts also needs the `GEMINI_IMPORT_API_KEY` secret and the R27 spend pause, caps and screening from the prior review.
- Owner gates intact: `createImport`, `resendImportEmail`, `extractImport`, `listImports`, `revokeImport` and `markImportBounced` all still start with `needOwner`. `ownerCheck` is unchanged.
- No secrets or real addresses added; the only values are booleans and existing staging hosts.
- Passkeys off in staging reduces exposure.

## Findings
High: none. Medium: none.

Low
- L1 The prior review's M1 still applies to staging: the key's Google project should be on the paid tier before real people's text is used (RUNBOOK step 1). Staging test data should be the owner's own.
- L2 Flags are deployed with the next staging functions deploy; `SPEND_LIMIT_INR=5000` still bounds cost.

Verdict: PASS
