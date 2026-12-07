# QA review: R22 hardening of non-blocking findings (branch feat/r22-hardening)

Reviewer: qa-engineer. Scope: `git diff FETCH_HEAD...HEAD` against fetched `origin/main` (10 files, 100 insertions, 23 deletions), checked against the findings in `r22-env-config-qa.md`, `r22-env-config-security.md`, `r22-prod-workflows-qa.md` and `r22-prod-workflows-security.md`.

Verdict: PASS

## Runs
- `npm ci --prefix firebase/functions`: ok. `npm run check`: pass. `npm test`: 235 of 235 pass.
- `node scripts/render-firebase-config.mjs staging` and `production`: both succeed and were inspected.
  - Staging `frame-src`: Razorpay, `www.google.com`, `recaptcha.google.com`, `accounts.google.com`, `seriohire-staging.firebaseapp.com`, `seriohire-staging.web.app`. `X-Robots-Tag: noindex` is present.
  - Production `frame-src`: the same four non-project hosts plus `seriohire-prod.firebaseapp.com` and `seriohire-prod.web.app`. There is no apex, no noindex header, and the string `seriohire-staging` does not appear.
  - `bogus` and `constructor` are both rejected with "Unknown environment". After a production render, `git status` is clean: `public/robots.txt` is back to the committed content, and `firebase.<env>.json` are gitignored.
- All six workflow files parse as YAML, `deploy-staging.yml` included.
- I ran the new bash checks in bash. The `only` pattern passes `firestore,hosting` and rejects `firestore<newline>--x`, `a b`, empty and `Fire`. The `SIGNIN_METHODS` pattern passes `["email","passkey"]` and `[]` and rejects a value with a trailing newline plus text. The `deploy` pattern passes `true` and rejects `true<newline>x` and `True`. The empty-secret test `[ -n "$(printenv N)" ]` reports empty for an empty variable.
- e2e not run: no `public/` code, rules or functions changed.

## Findings verified
| Finding | Result |
|---|---|
| env-config sec LOW 1 / QA note 2: apex in production `frame-src` | Fixed. `EXTRA_HOSTS` is removed. The strip filter for the apex is kept, so a template that lists it is cleaned. Two new tests cover this (no apex, no `www`; apex in the template is stripped). The script comment says to add it with a test when authDomain moves. |
| env-config sec LOW 2 / QA note 5: bare deploy trusts staging | Fixed in both production workflows: render step runs before deploy, and deploy uses `--config firebase.production.json`. The new order test asserts render comes after auth and before the env copy and deploy, that deploy is the last step, and that no bare `firebase.json` is passed. PRODUCTION.md and RUNBOOK item 4 now say to use the rendered config (QA note 4 resolved). |
| env-config sec LOW 3 / prod-workflows QA WF-2: newline bypass | Fixed in `deploy-production.yml`, `set-secrets-production.yml` and `deploy-staging.yml` using whole-value `[[ =~ ]]`. Verified by running bash. Tests assert the exact regex and the absence of `grep`. |
| env-config sec LOW 4: inherited keys in `env()` | Fixed with `Object.hasOwn`. The test covers `constructor`, `toString`, `__proto__` and `hasOwnProperty`. |
| prod-workflows sec MEDIUM 2: `js-yaml` not a direct dependency | Fixed: `"js-yaml": "^4.1.0"` in devDependencies and in the lockfile root. See note 1. |
| prod-workflows sec LOW 4: empty Razorpay secret | Fixed: the first step fails early in both production workflows if any of the three secrets is empty. Values reach it only through `env:` and are never echoed (the message prints the name only). The test asserts the env wiring and the check. |
| prod-workflows QA WF-1 / WF-5: weak tests | Fixed. The tests now assert the exact `if` string, the exact regexes, step order, the deploy command and the secret-name set, and the no-op `.replace` is gone. |
| prod-workflows QA WF-3: PR-1 dependency | Resolved by the render step above. |

## Blocking
None.

## Non-blocking notes
1. The lockfile also bumps `js-yaml` 4.3.2 to 4.3.3 (version, URL and integrity). `npm ci` installs it and the tests pass, but the bump is not described. Confirm it is intentional, for example by re-running `npm install` on a clean lockfile.
2. Not addressed, by scope: security MEDIUM 1 (pin `actions/*` and `google-github-actions/auth` to commit SHAs, add Dependabot) is still open. Track it before the first production deploy (PRODUCTION.md step 12). Also open: LOW 4b (`rzp_live_` key prefix guard), the `siteOf` allow-list and the wildcard `connect-src` INFO items, QA notes 1 and 3 of env-config (static page canonicals on staging; the render script rewrites `public/robots.txt`), and the post-deploy checks on staging (noindex on function rewrites, Google popup and phone reCAPTCHA) and the GitHub `production` environment settings.
3. `set-secrets-production.yml` still contains the old skip-if-empty branch for the Razorpay secrets in the loop. It is now unreachable for those three because of the early guard, and harmless.
4. `deploy-production.yml` still accepts `functions` in `only`. Functions need the secrets workflow first (R22-WF-4), and this is still undocumented in the RUNBOOK.
5. The new tests check shapes of workflow text, not behaviour. I checked the regexes' behaviour in bash myself (above). Adding a test that runs the extracted regexes through `bash -c` on good and bad values would turn that check into a permanent one.

## Tests added
None by me (instruction: write only this file). The developer's additions are in `tests/unit/prod-workflows.test.mjs` and `tests/unit/render-config.test.mjs`.
