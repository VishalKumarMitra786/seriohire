# SDLC process

| Phase | Owner role | Output | Gate to exit |
|---|---|---|---|
| Requirements | product-owner | Stories + acceptance criteria in REQUIREMENTS.md | Definition of Ready |
| Design | architect | Design note / ADR, data model, cost estimate | Cost within budget, security-reviewer sees the design |
| Build | developer | Feature branch, code, tests | CI green, PR reviewed |
| Test | qa-engineer | Test results mapped to criteria | Sign-off, zero axe violations |
| Security | security-reviewer | Findings list | No open high severity |
| Release | release-engineer | Staging then production deploy, release notes | Smoke test passes |
| Operate | release-engineer | Monitoring, budget alerts, incident notes | Review each sprint |

## Definition of Ready
Story has an ID, acceptance criteria in Given/When/Then, a design note if it touches data or money, and a cost impact line.

## Definition of Done
Acceptance criteria pass; unit and e2e tests added; zero axe violations; mobile and keyboard checked; security review done; docs updated; deployed to staging and smoke-tested.

## Branching and PRs
Trunk-based. Branch `feat/<id>-<slug>`, small PRs, squash merge, CI required. PR template lists the requirement ID and checklist.

## Gates the pipeline enforces (not optional, not skippable)
1. Branch protection on `main`: pull request only, status checks `test` and `pr-gate` must pass, no force push, no deletion, applies to admins too.
2. `pr-gate` (scripts/pr-gate.mjs): the PR names a requirement ID and every checklist box is ticked.
3. Any code change carries a QA record (`docs/sdlc/reviews/<name>-qa.md`) with `Verdict: PASS`.
4. A change to functions, rules, firebase.json, workflows, store-firebase.js or scripts also carries a security record (`<name>-security.md`) with `Verdict: PASS`.
5. `test` runs scan, syntax check of every function file, unit, rules and e2e (axe AAA) tests.
A review that finds problems ends as `PASS WITH FIXES` or `BLOCK`: fix, re-run the review, and record the final `PASS`. Whoever builds (human or agent) never writes the review records for their own work: they come from the qa-engineer and security-reviewer roles.

## Environments
- local: Firebase emulators + demo app
- staging: separate Firebase project, Razorpay test mode
- production: Razorpay live mode, budget alerts on

## Cadence
One-week sprints. Each sprint: pick from ROADMAP, run the phases above, demo, then a short retro that updates this file.
