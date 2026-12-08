# R22 production project ID: security review, round 2

Branch `chore/r22-prod-project-id`, commit `d4b253b`, which answers `r22-prod-project-id-security.md` (PASS WITH FIXES). That commit changes three docs and one unit test file, and adds the two first-round records. No workflow, script, rules or function file changes in it.

## What I ran
- `git show HEAD`, and read `prod-workflows.test.mjs`, `PRODUCTION.md`, ADR 0001, `pr-gate.yml` and `scripts/pr-gate.mjs`.
- `node scripts/secret-scan.mjs --all` in the worktree: 176 files clean.
- `npm test` on an LF export of `HEAD` (Node 20.12.2, Git bash): 243 tests, 242 pass, 1 fail, 0 skipped. The failure is `R5 detected currency is a known code`, outside this diff. I did not run it on `origin/main`.
- Rendered both hosting configs: each `frame-src` has only its own two project hosts.
- A probe of `PRODUCTION_REF` with other spellings, and seven one-line mutations in the export, each against `prod-workflows.test.mjs`.
- Not run: e2e, rules tests, `npm run check`, any workflow or deploy. I did not open the Firebase, Google Cloud or GitHub consoles, so the state of project `seriohire` is unverified.

## First-round findings
| # | Severity | Status |
|---|---|---|
| 1 `deployer` in step 14 | Medium | Fixed: now `github-deployer`. |
| 2 weak "no other workflow" guard | Medium | Fixed for the realistic forms. `--project=`, quoted ID, `-P`, double space, `--project production`, `firebase use` and `GCLOUD_PROJECT` are caught; staging names are not. Residue in Low A. |
| 3 `.env` suffix and target check | Low | Half fixed: `.env.seriohire-prod` is now caught. The "every `--project`" assertion was not added (Low B). |
| 4 confirm ID and Hosting site | Low | Open (Low C). |
| 5 existing project contents | Low | Mostly fixed: step 1 covers data, files, functions and the site, and Analytics off. Members and keys are not covered (Low D). |
| 6 "proposed"/"planned" wording | Low | Partly fixed (Low E). |

The new `.firebaserc` and render-script assertions caught both mutations that pointed them at staging.

## Remaining findings (none blocks this change)
High: none. Medium: none.

Low
- A. `tests/unit/prod-workflows.test.mjs`, `PRODUCTION_REF`: still misses `projectId: seriohire`, `-Pseriohire`, a `--project` value on a continuation line, `GCP_PROJECT`, `FIREBASE_PROJECT`, a quoted JSON `"project_id"` key and `firebase-tools@<version> use`. No current workflow uses these. Fix if wanted: reject any bare `seriohire` token.
- B. Same file: changing the `secrets:set` target to `seriohire-prod` still passes the tests. Fix: assert that every `--project` argument in the production workflows is exactly `seriohire`.
- C. `docs/sdlc/PRODUCTION.md` step 1: before the first deploy, the owner should confirm that the project ID is `seriohire` and the default Hosting site is `seriohire.web.app`, since the CSP and key restrictions name that host.
- D. Same step: also check IAM members, service account keys and existing Auth users and providers in the reused project, and remove what is not needed.
- E. `docs/sdlc/adr/0001-production-environment.md`: the Status line still says the production project is not created, and question 1 still asks about the ID. Its "existing empty project" is a statement I could not verify; step 1 is the check.

Verdict: PASS
