# Review records

Every code PR adds the reviews that cleared it:

- `<name>-qa.md` from the qa-engineer. Test results mapped to the acceptance criteria.
- `<name>-security.md` from the security-reviewer (needed for everything except docs, inert public files such as CSS and images, and unit/e2e tests: that includes firebase/, firebase.json, workflows, scripts, public/js and any other script, package files, .claude/, root dotfiles, tests/rules, tests/stubs and the Playwright config).

Each file must contain a line exactly like `Verdict: PASS`. `PASS WITH FIXES` and `BLOCK` do not pass: fix, re-review, then record the final PASS. The PR gate (`scripts/pr-gate.mjs`, CI job `pr-gate`) refuses the merge otherwise. Keep records short: findings, what was fixed, final verdict.
