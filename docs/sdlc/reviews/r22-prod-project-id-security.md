# R22 production project ID: security review

Branch `chore/r22-prod-project-id`, commit `45e329a`, diffed against `origin/main` (`b252c89`). Scope: the 10 changed files (`.firebaserc`, both production workflows, the render script, three unit test files, three docs).

## What I ran
- `git diff origin/main...HEAD`, and `git grep` for project IDs, hosts and `--project` across the tree.
- `node scripts/secret-scan.mjs --all`: 174 files clean. I saw no key or token in the diff.
- Unit tests in the Windows worktree (CRLF): 241 tests, 235 pass, 5 fail, 1 skipped.
- Unit tests on an LF export of `HEAD`: all pass except `R5 detected currency is a known code` and 1 skip (`passkey.test.mjs` was rerun separately once its dependencies were linked, 32 of 32 pass). The R5 test is outside this diff. I did not run it on `origin/main`.
- Rendered both hosting configs in the LF export. Production `frame-src` has `seriohire.firebaseapp.com` and `seriohire.web.app` and no staging host. Staging has only its own two project hosts.
- A probe of the new "no other workflow can deploy to production" pattern against other ways of naming the project.
- `git check-ignore`: `.env.seriohire`, `firebase.production.json` and `config.local.js` are ignored.
- Not run: e2e, rules tests, `npm run check`, any workflow or deploy. I did not open the Firebase, Google Cloud or GitHub consoles.

## Result
- No staging path reaches production. Both staging workflows pass `--project seriohire-staging`, and `.firebaserc` has no `default` alias.
- No production workflow names the staging project. Their guards (manual dispatch, `main`, typed `PRODUCTION`, `environment: production`) are unchanged.
- CSP and auth hosts match the new ID in the render script, tests, ADR and checklist. No `seriohire-prod` remains outside older review records.

## Findings
High: none.

Medium

1. `docs/sdlc/PRODUCTION.md` line 37 against line 55. Step 7 now creates `github-deployer`, but step 14 still says to remove Project IAM Admin from `deployer`. The owner could leave that role on the account whose key is stored in GitHub. Fix: use `github-deployer` in step 14.
2. `tests/unit/prod-workflows.test.mjs` line 91. The guard is weaker than before. The old test failed on any mention of the production ID. The new pattern misses `--project=seriohire`, `-P seriohire`, `--project "seriohire"`, a double space, `firebase use seriohire`, `GCLOUD_PROJECT: seriohire` and `projectId: seriohire`. Fix: reject the bare ID in other workflows, for example `/(?<![\w./-])seriohire(?![-\w])/`, adjusting for any legitimate use such as a repository name, and also reject `--project[= ]+production`.

Low

3. `tests/unit/prod-workflows.test.mjs` line 76. `includes('... .env.seriohire')` also accepts `.env.seriohire-prod` or any other suffix, in which case the functions would not load the production settings. Fix: use a pattern ending in `(?![-\w])`. Line 29 only checks that one matching `--project` exists; asserting that every `--project` value is `seriohire` would be stricter.
4. `docs/sdlc/PRODUCTION.md` step 1. The "ID must be exactly this" check was removed. I could not verify the real project ID or Hosting site. If either carries a suffix, `seriohire.web.app` in the production CSP may belong to someone else. Fix: have the owner confirm in Project settings and Hosting that the ID is `seriohire` and the default site is `seriohire.web.app` before the first deploy.
5. Same step. `seriohire` is now described as an existing project. A first deploy overwrites its rules, and `set-secrets-production.yml` deploys functions with `--force`, which deletes functions not in this source. Fix: add a step to confirm the project holds no other app, data, functions or extra members.
6. `docs/sdlc/adr/0001-production-environment.md` line 20 and its question 1 still call the ID "proposed" and ask to confirm it is free; `HANDOFF.md` line 7 says "planned". Fix: record it as decided.

Verdict: PASS WITH FIXES
