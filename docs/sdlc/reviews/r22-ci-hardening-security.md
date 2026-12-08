# R22 CI hardening: security review

Reviewed commit `55db3f2` on `feat/r22-ci-hardening` against `origin/main` (`bb4f07d`). In scope: the six workflows, `.github/dependabot.yml`, the two changed unit test files and the three changed docs.

## What I ran

- Read the full diff, plus `set-secrets-production.yml`, `deploy-production.yml`, `set-secrets-staging.yml`, `ci.yml`, `pr-gate.yml` and `scripts/pr-gate.mjs`.
- `gh api` (read only) for each pinned action: repository owner and fork flag, the exact version tag, the major tag, the commit and its signature, releases and repository security advisories. Also read each `action.yml` at the pinned SHA, and the repository's security settings.
- `npm run scan`: 163 files clean. `npm run check`: passed.
- `node --test` on `prod-workflows.test.mjs` and `passkey.test.mjs` with Git bash: 52 of 53. The failure is a CRLF match in an unchanged test. The three new R22 tests passed and were not skipped.
- `npm test` in the Windows checkout: 233 of 238. Repeated on an LF export of the commit: 237 of 238. The one failure left is `navigator is not defined`, because this machine has Node 20 and CI uses Node 22.
- Ran the real validation step in Git bash with extra key ids (empty, mixed case, leading newline, embedded newline, CRLF, glob and `$(...)` text).
- Not run: any workflow or deploy, `test:rules`, `test:e2e` (no frontend or rules change).

## Pinned actions

All five repositories are not forks and belong to the `actions` or `google-github-actions` organisation. For each, the version tag and the current major tag both point directly at the pinned commit, and GitHub reports a valid signature. No repository security advisories were listed.

| Action | Version | Commit |
|---|---|---|
| actions/checkout | v4.4.0 (also `v4`) | `11d5960a326750d5838078e36cf38b85af677262` |
| actions/setup-node | v4.4.0 (also `v4`) | `49933ea5288caeca8642d1e84afbd3f7d6820020` |
| actions/setup-java | v4.9.1 (also `v4`) | `cf277c60eb25467037889841efdb72551f06f6c3` |
| actions/upload-artifact | v4.6.2 (also `v4`) | `ea165f8d65b6e75b540449e92b4886f43607fa02` |
| google-github-actions/auth | v2.1.13 (also `v2`) | `c200f3691d83b41bf9bbd8638997a462592937ed` |

Because the major tags resolve to the same commits, pinning does not change the code that runs today. Every `uses:` in `.github/` is pinned.

## Live key guard

- No leak: the failure message is a fixed string, the value is not expanded into a command, and no tracing is on. The probes printed no value.
- No bypass found within the workflow: the step is first, has no `if` or `continue-on-error`, runs whatever the `deploy` input is, and reads the same secret as the step that stores it. The match is case sensitive and anchored at the start. Test, empty, mixed case and leading newline values fail.
- It protects only this path. A key set by hand with `firebase functions:secrets:set` is not checked.

## Dependabot

`github-actions` at `/`, weekly, prefix `R22`. It adds no secrets, registries or auto-merge. `pr-gate` still refuses its PRs until the checklist and new review records are added. `ci.yml` runs on `pull_request` with a read-only token.

## Findings

High: none. Medium: none.

Low (none blocks):

1. `set-secrets-production.yml` line 37: this is a prefix check only. `rzp_live_` with nothing after it, or a value with a trailing newline or CR, passes and is stored as is. Fix: `re='^rzp_live_[A-Za-z0-9]+$'; [[ $RAZORPAY_KEY_ID =~ $re ]]`.
2. `.github/dependabot.yml`: no cooldown, so a newly published (possibly compromised) release can be proposed at once. Fix: add `cooldown: { default-days: 7 }`. Reviewers should check that each proposed SHA matches its tag upstream; the new test checks the format only.
3. `pr-gate.yml` line 18: extra text follows the version in the comment. Dependabot may then leave the version in that comment out of date (from memory, not tested). Fix: move the explanation to its own line.
4. `actions/setup-java` v4 is marked deprecated upstream by the pinned commit and gets no more updates. All five pinned actions declare the `node20` runtime. Newer majors exist for all five; plan the upgrade. Used in this state before this change too.
5. Outside this diff: the repository settings report secret scanning and push protection as disabled. The repository is public, so the owner should turn both on.

Verdict: PASS
