# Secrets workflow dependency and env fix: security review

Branch fix/secrets-wf-deps, `git diff 35664f8 -- .github/workflows/set-secrets-staging.yml` (one file, +3 -1).
Scope: .github/workflows/set-secrets-staging.yml, firebase/functions/env/staging.env, firebase/functions/package-lock.json.

## Change
- `npm ci --prefix firebase/functions` moved before `npm run scan` and `npm test` (was after the secrets step), so the passkey unit tests can load @simplewebauthn/server.
- New step `cp firebase/functions/env/staging.env firebase/functions/.env.seriohire-staging` before deploy.

## Verified
- Secrets exposure: staging.env holds only PASSKEY_RP_ID, PASSKEY_ORIGIN (public staging host) and PASSKEY_ENABLED=false. No keys or tokens. The copy target `.env.seriohire-staging` is covered by the `.env.*` rule in .gitignore, so it cannot be committed. The new steps have no `env:` block, so none of the five secrets are in their environment. The install step now runs BEFORE the auth step and the secrets step, so install scripts never see the service-account credentials or the Razorpay, Gemini or owner values.
- Permissions: unchanged (`permissions: contents: read`, `environment: staging`). No new `uses:`, no new secret references.
- Untrusted input: the new run lines are fixed strings. No `${{ }}` expressions, no github.event or input values, no paths from the repo that an outsider controls. The only input (`inputs.deploy`) is used in an `if:` comparison, as before. Trigger is workflow_dispatch only.
- Supply chain: `npm ci` is used for both installs, so installs follow package-lock.json exactly and fail on a mismatch. firebase/functions/package-lock.json is tracked, and @simplewebauthn/server is pinned to 13.3.3 in package.json. The same pattern is already in ci.yml and deploy-staging.yml.
- Behaviour: the deployed functions now receive PASSKEY_* settings (flag false, so passkeys stay off). The copy runs even when `deploy` is false; harmless, it only writes an ignored file in the runner.

## Blocking findings
None.

## Non-blocking notes
- N1 (low, pre-existing) The secrets step runs `npx firebase-tools` with the real secrets in the environment. firebase-tools is a root devDependency (^15.37.0) and `npm ci` has installed it from the lockfile, so npx uses the locked local copy and does not fetch from the registry. Keep it in devDependencies.
- N2 (info, pre-existing) Third-party actions use floating major tags (checkout@v4, setup-node@v4, google-github-actions/auth@v2). Pinning to commit SHAs would harden the job that holds deploy credentials.
- N3 (info) The auth credential is a long-lived service-account JSON in `FIREBASE_SERVICE_ACCOUNT`. Workload Identity Federation would remove it; not needed for this change.
- N4 (info) `npm ci --prefix firebase/functions` runs lifecycle scripts of the lockfile dependencies; with this ordering that happens before any credential exists, which is the safe order.

Verdict: PASS
