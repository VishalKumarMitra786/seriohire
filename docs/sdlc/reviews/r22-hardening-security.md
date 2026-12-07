# R22 hardening: security review

Branch feat/r22-hardening, `git diff FETCH_HEAD...HEAD` (FETCH_HEAD = origin/main). Scope: scripts/render-firebase-config.mjs, deploy-production.yml, set-secrets-production.yml, deploy-staging.yml, package.json, package-lock.json, docs/sdlc/PRODUCTION.md, docs/sdlc/RUNBOOK.md, tests/unit/prod-workflows.test.mjs, tests/unit/render-config.test.mjs.
Checks run: `npm run scan` (160 files clean); `npm test` (235 pass, 0 fail); `npm audit`; `npm ls js-yaml`; registry integrity comparison.

## Verified
- Production CSP: frame-src for production is built from `seriohire-prod.firebaseapp.com` and `seriohire-prod.web.app` only. The `EXTRA_HOSTS` apex entry is removed, so `https://seriohire.com` is no longer framed. The filter still strips every staging host and the apex from a template, so the output cannot carry a staging or wider host. Tests assert no `seriohire-staging` anywhere in the production config, no apex or www in frame-src, and that a template listing the apex gets it stripped.
- Production always uses the rendered config: both production workflows run `node scripts/render-firebase-config.mjs production` after auth and before deploy, and deploy with `--config firebase.production.json`. The deploy step is last in each job. A test asserts the order, that the deploy command has no bare `firebase.json`, and that the template is not referenced.
- Env name lookup: `Object.hasOwn` rejects `constructor`, `__proto__`, `toString` and similar (test added). The environment name reaches the script only as the fixed literal `production`; the output path is `firebase.${name}.json` and only whitelisted names get that far.
- Input validation: `[[ $VAR =~ $re ]]` matches the whole value, so a newline cannot slip past (the old `grep -Eq` matched per line, so `ok\n--foo` passed). Applied to `only`, `deploy` and staging `SIGNIN_METHODS`. Values come in through `env:` only, no `${{ }}` in any `run:` (test asserts). The `only` regex bars spaces, `-`, `;` and `$`, so no extra firebase flags can be injected. The staging `SIGNIN_METHODS` value is limited to `["a","b"]` shape before it is written into config.local.js, so no JS injection.
- Razorpay guard: the three secrets arrive through `env:` and are checked with `[ -n "$(printenv "$n")" ]`. The only echoed text is the variable name. No `set -x`, no value echo. GitHub also masks registered secrets. It fails the run before checkout, so a half-configured production deploy cannot start.
- Step order: validate, checkout, setup-node, `npm ci`, `npm ci --prefix firebase/functions`, scan, test, then `google-github-actions/auth`. No GCP credential is on the runner during install scripts or tests. The Razorpay secrets are in the environment of the first step only (shell, no third-party code). A test enforces the order.
- Permissions: no change; still workflow-level `contents: read`, no id-token or write scopes. Triggers, `if` guard and `environment: production` are unchanged, and a test now pins the `if` string exactly.
- js-yaml: now a direct devDependency `^4.1.0`, resolved 4.3.3 (deduped, one copy, `dev: true`). The lockfile `integrity` sha512 equals the value the npm registry reports for js-yaml@4.3.3, and `resolved` is registry.npmjs.org. `npm audit` has no advisory for js-yaml. The lockfile diff is limited to the root dependency entry and the js-yaml bump.
- Secrets: scan clean; no new secret or forbidden file.

## Blocking findings
None.

## Findings (non-blocking)
- MEDIUM 1 (carried over, not new): actions use floating tags (`actions/checkout@v4`, `actions/setup-node@v4`, `google-github-actions/auth@v2`), and `auth` receives the production service-account key. Fix: pin to full commit SHAs and enable Dependabot for github-actions, before live Razorpay keys are stored.
- LOW 2: `npm audit` reports 20 vulnerabilities (6 high, 14 moderate) in `firebase`, `@firebase/rules-unit-testing`, `@grpc/grpc-js`, `tar`, `firebase-tools` and their transitive packages. All are devDependencies (the deploy and test tooling) and none relate to js-yaml or to this diff; fixes require breaking major changes. They are not shipped to browsers or Functions from the root package. Track in a dependency-upgrade item; re-check `firebase` (the web SDK that ships in the client bundle if vendored) separately.
- LOW 3: the Razorpay guard checks non-empty only. Consider also checking that the key id starts with `rzp_live_` (read the value, never print it) so test keys cannot reach production.
- LOW 4: the guard in deploy-production.yml also blocks hosting-only deploys when the Razorpay secrets are empty. This is the safe direction, so it is only a note.
- INFO: when `authDomain` moves to seriohire.com, frame-src must add the apex in that change, with a test (the script comment says so).
- INFO: tests are shape checks and a tripwire; the files were also read directly.

Verdict: PASS
