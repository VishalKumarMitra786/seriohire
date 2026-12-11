# SerioHire: working agreement for agents and humans

Product: a simple, low-cost, ADA-compliant (WCAG 2.2 AA) job board. Two roles (Poster, Applicant). Every job post and every application costs 1 credit (₹10). Everyone sees and pays in INR until Razorpay international payments are approved (R24); set `INTERNATIONAL_PAYMENTS` to true (public/js/config.js, and the same name in the functions environment) to restore local currency for international users. Only serious people take part.

## How we build (SDLC)
Requirements -> Design -> Build -> Test -> Release -> Operate. Read `docs/sdlc/PROCESS.md` before starting any task. Work comes from `docs/sdlc/ROADMAP.md`; every change traces to a requirement ID in `docs/sdlc/REQUIREMENTS.md`.

## Roles (subagents in `.claude/agents/`)
product-owner -> architect -> designer -> developer -> qa-engineer -> security-reviewer -> release-engineer.
Growth (on request, plan and draft only): seo-specialist, growth-marketer, content-writer, job-sourcer.
For a feature: product-owner writes acceptance criteria; architect confirms design/cost; designer plans any UI against `docs/design/DESIGN-SYSTEM.md`; developer builds on a branch with tests; qa-engineer and security-reviewer review in parallel; release-engineer ships.

## Rules that never bend
- Credits and money change only in Cloud Functions (never from the browser). Webhooks are signature-verified and idempotent.
- No secrets in git. Use Firebase secrets; `.env`, service-account files and `public/js/config.local.js` are ignored. `npm run scan` (pre-commit hook and CI) fails on any key, token or forbidden file. Never paste real values into code, docs, tests or PR text.
- Accessibility is a release gate (build to WCAG 2.2 AAA where practical): axe-core must report zero violations, including the AAA contrast rule, on every screen; everything keyboard-operable.
- Cost guardrail: infrastructure plus AI cost per paid action stays under about ₹0.5. Any new paid service needs an ADR.
- No merge without the gates in `docs/sdlc/PROCESS.md`: QA record, and for functions/rules/auth/payments a security record, each `Verdict: PASS`, plus green CI (`test`, `pr-gate`). Owner permission to merge never skips a review. Review records come from the qa-engineer and security-reviewer, never from the builder.
- Small PRs from short-lived branches; CI must pass; never push straight to `main` (bootstrap commits excepted).

## Commands
- `npm test` = unit tests; `npm run test:e2e` = browser + accessibility tests; `npm run check` = syntax checks.
- Demo app: `npm start` then open http://localhost:4173
