# R25 passkeys on in staging: security review

Branch feat/r25-passkeys-staging, commit 41e4d12, against origin/main 19bf677. One file changes: `firebase/functions/env/staging.env` (`PASSKEY_ENABLED` false to true, and its header comment). Reviewed with ADR 0003, `r25-passkeys-security.md`, `r25-passkeys-qa.md`, RUNBOOK, `passkey.js`, the staging and production workflows.

## What I ran
- `npm run scan`: 198 files clean.
- `npm test`: 292 tests, 291 pass, 1 fail ("R5 detected currency is a known code"). The diff does not touch currency code; it looks like this Windows machine's locale. CI must be green before merge.
- Passkey, passkey client, production workflow and render config unit tests alone: 71 tests, 70 pass, 1 skipped.
- `npm audit --omit=dev` in `firebase/functions`: 0 high or critical, 9 moderate (the firebase-admin, Google client and uuid chain), nothing against `@simplewebauthn/server`.
- GitHub `staging` environment variables (read only): none. The deployed staging `config.local.js` shows no `SIGNIN_METHODS` or `PASSKEY_ORIGIN`.
- Not run: e2e, rules tests, any deploy, any call to the staging functions. The IAM binding, the IAM Credentials API, TTL policies and log alerts on the staging project were not checked.

## Verified
- Production stays off: `env/production.env` has `PASSKEY_ENABLED=false` and is unchanged; `deploy-production.yml` copies only that file and writes neither `SIGNIN_METHODS` nor `PASSKEY_ORIGIN`; unit tests assert both.
- `staging.env` is copied only to `.env.seriohire-staging`, by the two staging workflows. rpId and origin are the single staging host. No secret is added.
- Server code is the code already reviewed: single origin and rpId, user verification required, one-time challenge, token only for an existing verified member, no path to credits or the welcome gift, rate limits and `maxInstances: 5`.
- Earlier N2 (variable check in `deploy-staging.yml`) is fixed: the whole value is matched, so a newline fails.
- If the go/no-go claim check fails, the failure is closed (no gift, no owner match).

## Findings
High: none. Medium: none.

Low
- L1 `docs/sdlc/RUNBOOK.md`, passkey step 4: still says both templates ship with `PASSKEY_ENABLED=false` and to flip it only after the go/no-go check. That check needs the flag on in staging, and this change turns it on. Fix: say staging is on to run the check and production is off until it passes. Update the ADR 0003 status line ("not yet enabled in any environment") and its param table the same way.
- L2 `public/js/legal.js`: the privacy text does not mention passkey records or the hashed IP kept for rate limiting (ADR 0003 data-protection notes, earlier N7). Acceptable on staging with test accounts. It must be done before passkeys are turned on in production.

## Open conditions on staging (from the earlier R25 records; this change does not close them)
1. Runtime service account: IAM Credentials API enabled and token creator on itself (RUNBOOK steps 1 and 2). Without it sign-in fails closed with `PASSKEY MINT FAILED`.
2. TTL policies on `passkeyChallenges.expiresAt` and `passkeyUsage.expiresAt`, and the three `PASSKEY` log alerts.
3. Set the `staging` variable `SIGNIN_METHODS` to `["email","passkey"]`; it is not set yet, so the UI stays hidden. Then deploy hosting, and deploy functions with the secrets workflow (the staging deploy default does not include functions).
4. GO/NO-GO: the ID token after `signInWithCustomToken` carries `email` and `email_verified: true`; `ownerCheck` works; no second welcome gift.
5. Confirm the last `x-forwarded-for` entry is the caller (earlier N1), and test real devices.

Record the results of 4 and 5 before any change to production.

Verdict: PASS
