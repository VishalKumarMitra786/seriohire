# QA review: set-secrets-staging workflow deps and passkey env (branch fix/secrets-wf-deps)

Reviewer: qa-engineer. Scope: `git diff 35664f8...HEAD`, one file, `.github/workflows/set-secrets-staging.yml` (3 lines added, 1 removed).

Verdict: PASS

## Checks
- YAML parses (`yaml.safe_load` ok).
- Step order: checkout, setup-node, `npm ci`, `npm ci --prefix firebase/functions`, `npm run scan`, `npm test`, auth, set secrets, copy staging env, deploy. Functions deps are now installed before `npm test`, which fixes `Cannot find module '@simplewebauthn/server'` (it is a dependency in `firebase/functions/package.json`, pinned 13.3.3).
- The old later `npm ci --prefix firebase/functions` was removed (moved earlier, not duplicated). Deploy still has the deps it needs.
- The env copy runs after `npm run scan` and before deploy, so the scan never sees the ignored `.env.seriohire-staging` file. The step is identical to the one in `deploy-staging.yml`. The target is git-ignored (`.env.*`). `env/staging.env` exists and holds only non-secret values (RP ID, origin, `PASSKEY_ENABLED=false`).
- The copy is not gated on `inputs.deploy`. That is harmless: it only writes a local file in the runner.

## Not run
- The workflow itself (manual dispatch with the staging environment and secrets) cannot run here. Confirm with one dispatch after merge. Local `npm test` was not re-run because no product code changed.

## Blocking
- None.

## Non-blocking
- The `npm ci --prefix` comment is fine. A shared reusable step could remove the duplication with `deploy-staging.yml` later.
