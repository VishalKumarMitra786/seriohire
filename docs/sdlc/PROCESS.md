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
1. Branch protection on `main`: pull request only, required status checks `test` and `pr-gate`, branch up to date, no force push, no deletion, administrators included. Turn on "Require review from Code Owners" (CODEOWNERS) when a second reviewer exists.
2. `pr-gate` (workflow pr-gate.yml, script scripts/pr-gate.mjs) runs from the BASE branch, so a PR cannot edit the gate that judges it. It checks: a requirement ID that exists in REQUIREMENTS.md; the template checklist is present and every box ticked; it fails closed if the file list cannot be loaded.
3. Any code change carries a NEW QA record (`docs/sdlc/reviews/<name>-qa.md`) with exactly one line `Verdict: PASS`.
4. A change to firebase/, firebase.json, workflows, scripts, public/js, package files or the process docs also carries a NEW security record (`<name>-security.md`) with exactly one line `Verdict: PASS`.
5. `test` runs scan, syntax check of every function file, unit, rules and e2e (axe AAA) tests.
A review that finds problems ends as `PASS WITH FIXES` or `BLOCK`: fix, re-run the review, and record the final `PASS` in a new record. The builder (human or agent) never writes the records for their own work: they come from the qa-engineer and security-reviewer roles. Limit: a record is a file, so only a human approval (Code Owners review) proves it was real.

## Environments
- local: Firebase emulators + demo app
- staging: separate Firebase project, Razorpay test mode
- production: Razorpay live mode, budget alerts on

## Growth team
- Call seo-specialist, growth-marketer, content-writer or job-sourcer only on request, for SEO audits, launch and seed-jobs plans, outreach and launch copy, and employer target lists (job-sourcer: public business information only, 20 targets per batch, Import only after the employer's written yes).
- They plan and draft only. Outputs go to docs/growth/. Batches follow the owner's standing approval in docs/growth/LOOP.md (approved templates and limits; only the owner's explicit in-chat yes approves templates). Sending and posting stay manual; Import needs the employer's written yes; anything outside the limits, and anything paid, needs the owner's explicit yes.
- Proposed code changes (for example structured data) become requirement-sized tasks that follow the normal phases and gates.

## Cadence
One-week sprints. Each sprint: pick from ROADMAP, run the phases above, demo, then a short retro that updates this file.
