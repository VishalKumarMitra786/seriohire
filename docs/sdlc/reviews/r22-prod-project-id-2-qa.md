# R22 production project ID `seriohire`: QA re-review

Branch `chore/r22-prod-project-id`, commit `d4b253b`, checked against the findings in `r22-prod-project-id-qa.md`. The commit changes `HANDOFF.md`, `PRODUCTION.md`, ADR 0001 and `tests/unit/prod-workflows.test.mjs`, and adds the two earlier review records. No browser code, workflow or script changed. The Firebase, Google Cloud and GitHub consoles were not inspected. No deploy or workflow was run.

## What I ran

Windows, Node 20.12.2.

- `secret-scan.mjs --all` in the worktree: 176 files clean.
- `git diff --check HEAD~1 HEAD`: no output.
- On an LF export of `d4b253b` with junctions to the worktree's `node_modules`:
  - `prod-workflows`, `render-config` and `passkey` unit tests: 64 passed, 0 failed, 0 skipped.
  - `npm run check`: passed.
  - Mutations, one at a time against those three test files (table below).
- Not run: the rest of `npm test`, e2e and accessibility tests, `npm run test:rules`.

| Mutation | Result |
|---|---|
| Production env file copied as `.env.seriohire-prod` (either production workflow) | caught |
| Production deploy targets `seriohire-prod` | caught |
| `.firebaserc` production or `ENVIRONMENTS.production.project` set to staging | caught |
| Staging workflow text gains `--project=seriohire`, `--project "seriohire"`, `-P seriohire`, `--project production`, a double space, `firebase use production` or `project_id: seriohire` | caught |
| One of the production `--project` arguments changed to `seriohire-prod` in the secrets workflow | missed |
| Staging workflow text gains `projectId: seriohire`, `-Pseriohire`, `CLOUDSDK_CORE_PROJECT: seriohire`, `PROJECT: seriohire` or `gcloud config set project seriohire` | missed |

## Earlier findings

| Finding | State |
|---|---|
| 1 (Medium) step 14 account name | Fixed: steps 7 and 14 both say `github-deployer`. |
| 2 (Medium) existing project | Fixed in substance: step 1 asks the owner to check data, files, functions and the site, says what a deploy replaces or removes, and keeps Analytics off. The status row is corrected. Remainder in Low 1. |
| 3 (Medium) weak guards | Fixed: the env file copy needs a boundary, and the listed forms are rejected in other workflows, with a test of the pattern itself. Staging forms still pass. |
| 4 (Low) "proposed" and "planned" wording | Partly fixed: decision 1 and `HANDOFF.md` updated. Remainder in Low 2. |
| 5 (Low) older test gaps | Partly fixed: `.firebaserc` and the render script are now pinned. Remainder in Low 3. |

## Open, none blocking

High: none. Medium: none.

Low

1. `PRODUCTION.md` step 1 does not ask the owner to check an existing database or bucket location (it cannot be changed) or extra IAM members and keys.
2. ADR 0001 status line still says the production project is not created yet, and question 1 still asks whether `seriohire` is OK. Decision 1 calls the project "empty", which I could not verify; step 1 asks the owner to check.
3. `prod-workflows.test.mjs` still passes if only one `--project` in a production workflow is right.
4. The production reference pattern misses the forms in the last table row. None of them appears in the current workflows.

Verdict: PASS
