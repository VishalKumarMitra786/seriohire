# R22 production project ID `seriohire`: QA review

Branch `chore/r22-prod-project-id`, commit `45e329a`, `git diff origin/main...HEAD` (10 files: `.firebaserc`, two production workflows, render script, three unit test files, `HANDOFF.md`, `PRODUCTION.md`, ADR 0001). The live Firebase project was not inspected. No deploy or workflow was run.

## What I ran

Windows, Node 20.12.2, on an LF export of the commit with junctions to the main checkout's `node_modules`.

- `secret-scan.mjs --all` (in the worktree): 174 files clean.
- `npm run check`: passed.
- `npm test`: 241 tests, 240 passed, 1 failed (`R5 detected currency is a known code`, `navigator is not defined`, the known Node 20 failure, not touched by this change).
- Playwright, mobile and desktop, served by a small Node static server (no Python here): 212 passed, 15 skipped, 9 failed with the specs unchanged. The one failure output I read was `ENOENT` on `C:\tmp`. I repointed `/tmp/` to a scratch folder in the export only and reran `errors`, `flow` and `stats`, which hold all 9: 46 passed, 14 skipped, 0 failed. No file under `public/` changed.
- Rendered both environments. Production `frame-src` has only `seriohire.firebaseapp.com` and `seriohire.web.app` as project hosts, no `staging` text, and robots points at `seriohire.com`. Staging `frame-src` has only the two `seriohire-staging` hosts.
- Searched tracked files: `seriohire-prod` appears only in earlier review records. `.env.seriohire` is gitignored.
- Not run: `npm run test:rules`; manual keyboard and zoom checks (no UI change).

Mix-up mutations, each applied alone to the export and run against `prod-workflows`, `render-config` and `passkey` tests:

| Mutation | Result |
|---|---|
| Production deploy or `secrets:set` targets `seriohire-staging` | caught |
| Production env file copied as `.env.seriohire-staging` | caught (only by the "no staging text" check) |
| Production deploy targets `seriohire-prod` | caught |
| Production env file copied as `.env.seriohire-prod` | missed |
| One production `secrets:set` targets `seriohire-prod` | missed |
| Staging workflow uses `--project seriohire` or `.env.seriohire` | caught |
| Staging workflow uses `--project=seriohire`, `--project "seriohire"`, `-P seriohire` or `--project production` | missed |
| Either CSP host list gains the other environment's host; `staging.env` names a production host | caught |
| `ENVIRONMENTS.production.project` or `.firebaserc` production set to staging | missed |

The workflows, script and `.firebaserc` as committed are all correct; the misses are test gaps.

## Findings

High: none.

Medium

1. `docs/sdlc/PRODUCTION.md` step 14 still says IAM > `deployer`, but step 7 now says to create `github-deployer`. The owner may not find the account and leave the temporary Project IAM Admin role on it. Fix: use `github-deployer` in step 14.
2. `docs/sdlc/PRODUCTION.md` does not treat `seriohire` as a project that already exists. The status table still says the production project is "Not created yet"; step 4 says to create the database and storage; the line after step 19 says the database starts empty. If the project already holds anything, a Firestore location cannot be changed, the deploys replace rules and Hosting content, and the functions deploy runs with `--force`, which removes functions that are not in this source. The old "Turn Google Analytics OFF" instruction is also gone. Fix: in step 1, have the owner check for existing data, database and bucket location, functions, Hosting site, sign-in providers, extra IAM members or keys and Analytics, and stop if anything is there; correct the status row.
3. `tests/unit/prod-workflows.test.mjs` guards are weaker than before because `seriohire` is a prefix of the other IDs.
   - Line 76 uses `includes('... .env.seriohire')`, which also matches `.env.seriohire-prod` or any other suffix. Fix: match `\.env\.seriohire(?![-\w])`.
   - Line 91 ("no other workflow can deploy to production") misses `--project=seriohire`, a quoted ID and `-P seriohire`. The old bare-ID check caught any mention. Fix: also reject a bare `seriohire` token, for example `(?<![\w./-])seriohire(?![-\w.])`, and `--project[ =]production` (suggested patterns, not run).

Low

4. ADR 0001 now reads oddly: decision 1 says "id proposed `seriohire` (Vishal to confirm the id is free)" and "Created on Blaze", and question 1 still asks whether the ID is OK. `HANDOFF.md` line 7 says "planned". Fix: state that the existing project `seriohire` was chosen on 8 December 2026.
5. Gaps that predate this change: no test ties `.firebaserc` or `ENVIRONMENTS.production.project` to `seriohire`, and the target check passes if any one `--project` in a file is right. Fix: assert both values and that every `--project` argument equals `seriohire`.

Fix 1 to 3 and add a new record.

Verdict: PASS WITH FIXES
