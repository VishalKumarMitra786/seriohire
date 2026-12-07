# QA review: R22 PR-2 production workflows (branch feat/r22-prod-workflows-v2)

Reviewer: qa-engineer. Scope: commit e1aa566 (the PR-2 change: `deploy-production.yml`, `set-secrets-production.yml`, `tests/unit/prod-workflows.test.mjs`) against R22, `docs/sdlc/PRODUCTION.md` (PR order item 2) and ADR 0001 decisions 7 and 8.

Verdict: PASS

## Runs
- `npm run check`: pass. `npm ci --prefix firebase/functions` done. `npm test`: 219 of 219 pass. `node --test tests/unit/prod-workflows.test.mjs`: 11 of 11 pass.
- E2E not run: no product code, HTML or JS changed in this PR.
- Note on the diff: local `main` is stale (13fd3b0), so `git diff main...HEAD` shows 95 files from earlier merged PRs (#46 to #51). The PR itself is the single commit e1aa566 (3 files, 166 insertions). Review and merge against `origin/main`.

## Guard properties (read in both workflows)
- Trigger: `on:` has only `workflow_dispatch`. No push, pull_request, schedule or workflow_run.
- Token: top-level `permissions: contents: read`; no `id-token` or write scope.
- Main only: job `if: github.ref == 'refs/heads/main' && inputs.confirm == 'PRODUCTION'`. On any other ref or any other typed value the job is skipped, so no secret is released.
- Environment: `environment: production` on the only job (required reviewer and main-only branches are console settings, PRODUCTION.md step 10; not testable in the repo).
- Typed confirmation: `confirm` input is `required: true`, compared exactly to `PRODUCTION`.
- Inputs: `only` must match `^[a-z]+(,[a-z]+)*$`; `deploy` must match `^(true|false)$`. Both are passed through `env:` and read as `"$ONLY"` / `"$DEPLOY"`; no `${{ }}` inside any `run:` block.
- Project: every firebase-tools call uses `--project seriohire-prod`; no `staging` text outside comments.
- Step order (both): validate inputs, checkout, setup-node, `npm ci`, `npm ci --prefix firebase/functions`, `npm run scan`, `npm test`, auth with the service account, (deploy only) write `config.local.js`, copy `production.env`, then deploy. Validation runs before checkout and before any secret is used; scan and tests run before credentials are loaded; the web config is written after the tests.
- Secrets: set-secrets passes secrets via `env:`, writes each to a temp file, no echo of values, `set -eu`, no `set -x`; placeholders only for the two optional secrets. Names match the staging workflow.
- Staging untouched by this commit: `git show --stat e1aa566` lists no staging file and no `ci.yml`. (The staging diffs seen in `main...HEAD` belong to earlier merged PRs #47 and #48.) `seriohire-prod` appears in no other workflow.

## Blocking
None.

## Non-blocking notes
- R22-WF-1 The tests do not assert step order or the regex values. The test only checks that the text contains `grep -Eq '^`, so loosening `[a-z]+` to `.*`, moving "Validate inputs" after checkout, or moving auth before `npm test` would still pass. Also `assert.match(job.if, ...)` would accept `... || true` appended. Suggested additions (tests only): assert `job.steps[0].name === 'Validate inputs'`; assert index(scan) < index(test) < index(auth) < index(deploy); assert the exact `if` string; run the extracted regex against a few good and bad values (`firestore,storage,hosting` pass; `functions;rm`, `a b`, `` empty fail; `true`/`false` pass, `True`/`yes` fail). I did not add them (instruction: write only this file).
- R22-WF-2 The strict input check can be bypassed by a newline. `grep -Eq` succeeds if any line matches, so `only` = `firestore<newline>--anything` passes (verified with a one-liner). No shell injection (the value is quoted and only reaches `--only`), and only a reviewer-approved dispatch with API access can send a newline, so low risk. Fix in a later PR: `grep -Exz` or `[[ $ONLY =~ ^...$ ]]`, and the same for the staging workflow and its `SIGNIN_METHODS` check.
- R22-WF-3 Dependency on PR-1 before the first production deploy. PR-1 (`scripts/render-firebase-config.mjs`) is not in this branch, `firebase.json` `frame-src` still lists only staging auth hosts, and `deploy-production.yml` has no render step. Deploying hosting now would break the Google popup and phone sign-in on production (and trust staging frames). Merging PR-2 is safe (the environment does not exist yet), but PR-1 must add the render step to this workflow, and its test must then cover it, before PRODUCTION.md step 12.
- R22-WF-4 `deploy-production.yml` accepts any lowercase `--only` list including `functions`; that path would then need the secrets to exist. Acceptable; the RUNBOOK should say use the secrets workflow for functions.
- R22-WF-5 The test "production secret names match the staging workflow" has a no-op `.replace(...)` (same string both sides), and the echo-guard regex is shallow. Cosmetic.
- R22-WF-6 Tests cannot verify GitHub environment settings (required reviewer, main-only branches, self-review). PRODUCTION.md step 10 stays a manual check; the release-engineer should record it.

## Tests added
None (see R22-WF-1 for what I recommend the developer add).
