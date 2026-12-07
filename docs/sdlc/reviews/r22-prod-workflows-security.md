# R22 production workflows (PR-2): security review

Branch feat/r22-prod-workflows-v2, `git diff main...HEAD`. Scope: .github/workflows/deploy-production.yml, set-secrets-production.yml, tests/unit/prod-workflows.test.mjs, plus the related staging workflow edits, ci.yml and firebase/functions/env/production.env.
Checks run: `npm run scan` (153 files clean); `node --test tests/unit/prod-workflows.test.mjs` (11 pass, 0 fail).

## Verified
- Trigger: `on` is workflow_dispatch only. There is no pull_request, pull_request_target, push or workflow_run trigger, so a fork or PR cannot start either workflow, and fork secrets are never in play. Dispatch needs write access.
- Non-main refs: the single job has `if: github.ref == 'refs/heads/main' && inputs.confirm == 'PRODUCTION'`. A dispatch from another branch is skipped before the job starts, so the `production` environment is never reached and no secret is exposed. The check is exact and case-sensitive. A test asserts it.
- Environment: `environment: production` is set on the only job, so the secrets are environment secrets and unavailable without passing the environment gate. ASSUMPTION (repo setting, not in code): the `production` environment must have a required reviewer and "selected branches: main" as the deployment branch rule. Verify in GitHub before first use; the `if` guard is a second layer, not a substitute.
- Script injection: no `${{ }}` appears inside any `run:` block (a test asserts it). `inputs.only`, `inputs.deploy` and all secrets reach shell only through `env:`. `only` is validated with `^[a-z]+(,[a-z]+)*$` and `deploy` with `^(true|false)$` before checkout, and the use sites quote `"$ONLY"`. The regex bars spaces, `;`, `$`, `-` and `:`, so no extra firebase flags can be smuggled in.
- Secret handling: no `echo` of any secret, no `set -x` or `--debug`. Secrets are written to a mktemp file with `printf '%s'` and passed with `--data-file`, so they never appear in argv, and the file is removed after each set. The loop prints only secret names. Optional placeholders (`none@invalid`, `unset-placeholder`) are inert; the required Razorpay secrets are skipped if empty, not given placeholders (the deploy would then fail, which is the safe outcome). GitHub masks the registered secrets in logs.
- Least privilege: workflow-level `permissions: contents: read`, one job, no id-token or write scopes. GCP rights sit on a deploy-only service account (documented in the header).
- Order: `npm ci`, `npm ci --prefix firebase/functions`, `npm run scan` and `npm test` all run before `google-github-actions/auth`, so install scripts and tests execute with no GCP credential on the runner. The only earlier secret is none; FIREBASE_WEB_CONFIG is written after auth. Note `GOOGLE_APPLICATION_CREDENTIALS` is exported by auth, so the later `npx firebase-tools` step uses it as intended.
- Production env: firebase/functions/env/production.env has PASSKEY_ENABLED=false, RP ID and origin on seriohire.com, and no staging host (test asserts it). The web config default is `['email']` and deploy-production writes no SIGNIN_METHODS or PASSKEY_ORIGIN, so the client UI stays passkey-free.
- Isolation: production workflows contain `--project seriohire-prod` only, with no staging reference outside comments, and a test asserts no other workflow mentions `seriohire-prod`. config.local.js and .env files are gitignored; the scan is clean.

## Blocking findings
None.

## Findings (non-blocking)
- MEDIUM 1, both production workflows: actions use floating tags (`actions/checkout@v4`, `actions/setup-node@v4`, `google-github-actions/auth@v2`). `auth` receives the production service-account key, so a compromised or retagged action could exfiltrate it. Fix: pin each to a full commit SHA with a version comment, and add Dependabot for github-actions. Same pattern exists in staging and ci.yml (pre-existing), so it does not block this PR, but fix before real live Razorpay keys are stored.
- MEDIUM 2, tests/unit/prod-workflows.test.mjs line 4: `import yaml from 'js-yaml'` is not a direct devDependency. It resolves only as a transitive dependency of another package (package-lock lists it as dev), so an upstream change can silently break `npm test`, which is a gate in both production workflows and would block a production deploy. Fix: add `"js-yaml": "^4.1.0"` to devDependencies in /package.json and refresh package-lock.json.
- LOW 3, both production workflows: `npx firebase-tools` resolves the version pinned by package-lock (a direct devDependency, `npm ci` installs it), which is fine; keep it that way and do not switch to `npx firebase-tools@latest`.
- LOW 4, set-secrets-production.yml: a required Razorpay secret that is empty is skipped with only a log line, and the later functions deploy fails. Consider failing early for RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET so production never runs half-configured. Also consider a guard that the key id starts with `rzp_live_` (the check only reads the value and must not print it).
- LOW 5, test regexes are shape checks (for example the echo check matches only `echo` lines). They are a useful tripwire, not proof; the review above checked the files directly.
- INFO: the branch also carries R20 to R25 code and docs; those have their own security records. ci.yml still uses `npm install` (pre-existing).

Verdict: PASS
