# R22 CI hardening: QA review

Branch `feat/r22-ci-hardening`, commit `55db3f2`, compared with `origin/main`. Scope: the six workflows, `.github/dependabot.yml`, `tests/unit/passkey.test.mjs`, `tests/unit/prod-workflows.test.mjs`, `HANDOFF.md`, `TEST-PLAN.md`, `code-review.md`. No application or functions code changed. No workflow was run and nothing was deployed.

## What I ran
Windows, Node 20.12.2 (CI uses Node 22 on Linux).

- `npm run scan`: clean, 163 files. `npm run check`: exit 0.
- `npm test` in the worktree (CRLF checkout): 233 of 238 pass, 5 fail.
- `npm test` on an LF export of the commit: 237 of 238 pass, 0 skipped, so the bash test ran. The one failure is "R5 detected currency is a known code" (`navigator is not defined`). The same failure appears on an LF export of `origin/main` (234 of 235). The other 4 worktree failures did not occur with LF.
- Pinned SHAs: `git ls-remote --tags` on the five action repositories. Each SHA matches the version in its comment (checkout v4.4.0, setup-node v4.4.0, setup-java v4.9.1, upload-artifact v4.6.2, google-github-actions/auth v2.1.13). Each is also what the old major tag (`v4` or `v2`) points to today.
- Passkey test: the target test 60 times and the whole passkey file 20 times on the LF export, with no failure of the target test. The old flake was rare, so the stronger evidence is that the new assertions use a long uid and email.
- Mutations on a scratch copy, each caught by the intended test: prefix check removed; prefix not anchored; key id echoed; an action back on a tag; version comment removed; Dependabot ecosystem changed; passkey handle made a hash of the uid; passkey handle containing the uid.
- `npm run test:e2e` (mobile 390 and desktop 1280, static server on port 4199 serving this worktree): 206 pass, 15 skipped, 9 fail. The failures I opened were `ENOENT` writing to `C:\tmp\...`, which does not exist on this machine. On the scratch copy with only the `/tmp/` path redirected, all 9 passed on rerun (1 in the `stats` spec, 8 in the `errors` and `flow` specs).

Not run: `npm run test:rules` (no Java here; no rules changed), any GitHub workflow, Dependabot itself. No separate manual keyboard or screen check, because no screen changed.

## Findings
High: none. Medium: none.

Low:
1. `.github/workflows/pr-gate.yml` line 18: the comment is `# v4.4.0; default ref ...`. From my reading of a summary of dependabot-core's `version_commenter.rb`, the version in a comment is updated only when the comment ends with it. A Dependabot bump would then change the SHA and leave `v4.4.0` behind, and the new pin test would still pass. Fix: put the explanation on its own line above and end the `uses` line with `# v4.4.0`.
2. Dependabot PRs will not pass `pr-gate` unaided: a person must add the checklist and the QA and security records. The comment in `dependabot.yml` says so for the records. Note it in the runbook with the planned PR-4 docs.

## Acceptance
- Every `uses:` in all workflows is pinned to a full commit SHA: met, and tested.
- Dependabot configured for GitHub actions, weekly: met (parsed by test; GitHub's own handling not observed).
- Production secrets workflow refuses a key id that does not start with `rzp_live_`, before checkout, without printing it: met, and tested by running the step in bash.
- Flaky passkey test fixed without weakening it: met.

Verdict: PASS
