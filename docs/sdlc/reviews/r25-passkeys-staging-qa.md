# R25 passkeys on in staging: QA review

Branch `feat/r25-passkeys-staging`, commit `41e4d12`, against `origin/main`. One file in scope: `firebase/functions/env/staging.env` (`PASSKEY_ENABLED` false to true, header comment). 9 December 2026.

## What I ran
- `npm run scan`: clean (198 files). `npm run check`: no errors.
- `npm test` (Node 20.12.2, Windows): 292 tests, 291 pass, 1 fail: `currency.test.mjs` "R5 detected currency is a known code" (`navigator is not defined`, a Node 20 limit; CI uses Node 22). Unrelated to this change.
- `passkey.test.mjs`, `prod-workflows.test.mjs`, `legal.test.mjs`: 68 of 68 pass.
- `tests/e2e/passkey.spec.mjs`, mobile and desktop, against a local static server: 34 of 34 pass. This covers the demo app, not the staging project.
- Not run: rules tests (no Java), the rest of the e2e suite (no web code changed), any deploy, the go/no-go check on the real staging project.

## Checks
- Production is unaffected: `production.env` is unchanged with `PASSKEY_ENABLED=false`; both production workflows copy only that file; `deploy-production.yml` does not read `SIGNIN_METHODS`; the web default stays `['email']`. Unit tests pin these.
- Staging server settings are consistent: RP ID and origin are `seriohire-staging.web.app`, matching the `PASSKEY_ORIGIN` that `deploy-staging.yml` writes. The UI stays hidden on any other host, including `firebaseapp.com`.
- RUNBOOK one-time setup: steps 1 and 2 (IAM Credentials API, Token Creator) are reported done by the owner; I could not verify them. Steps 3 (TTL policies) and 6 (log alert lines) were not reported done.

## Findings
High: none.

Medium
1. `docs/sdlc/RUNBOOK.md` line 142 (step 4) says both templates "ship with `PASSKEY_ENABLED=false`" and to flip it only after the go/no-go check passes. After this change that is false for staging, and the change goes against the written order. The order cannot be followed as written, because the check on line 146 needs passkeys on in staging. Fix in this PR: say that staging ships `true` so the check can run there, and production stays `false` until the check passes.

Low
1. At review time `gh variable list` showed no `SIGNIN_METHODS` variable in the `staging` environment or the repository. Set it to `["email","passkey"]` before the staging site deploy, or no passkey button appears.
2. Deploy needs two runs: "Set secrets and deploy functions (staging)" for the server flag, then "Deploy staging" for the web list. Running only the second leaves the old server setting, and passkey calls are refused.
3. Do RUNBOOK steps 3 and 6, then run the go/no-go check right after the deploy. If `email` or `email_verified` is missing, turn passkeys off again as the RUNBOOK says.
4. No test pins the staging value. Acceptable for an on/off setting.

## Follow-up (same day): Medium 1 fixed
Re-checked the uncommitted edit to `docs/sdlc/RUNBOOK.md` step 4 on top of `41e4d12`. It now says staging ships `PASSKEY_ENABLED=true` so the go/no-go check can run there, and production stays `false` until that check passes. This matches both env templates. The diff touches only that line; `npm run scan` is clean. Medium 1 is closed. The edit must be committed with this record.

Low, new: the go/no-go item 4 (line 150) still says "Do not enable". Read it for staging as "set `PASSKEY_ENABLED=false` again", and do not enable production.

No High or Medium findings remain.

Verdict: PASS
