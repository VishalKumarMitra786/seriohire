# Roadmap (one-week sprints)

| Sprint | Goal | Stories | Exit |
|---|---|---|---|
| 0 | SDLC foundation (this commit) | docs, roles, CI, tests | CI green |
| 1 | Real accounts and data | R7, Firebase data layer (store-firebase.js), rules tests | Draft built; needs your Firebase config, then verify on staging |
| 2 | Money | R4 (Razorpay checkout + webhook), ledger, invoices question | Test-mode payment adds credits once |
| 3 | Search | R9 semantic search with golden query set | Quality and cost targets met |
| 4 | Trust and safety | R10, R11, R12, resume retention | Reports and refunds work |
| UX-1 | Signed-in home (small, can run alongside any sprint; branch `feat/r20-signed-in-home`) | R20 | Signed-in `#/` shows greeting, credits, actions and quick links with no marketing sections; signed-out home unchanged; unit and e2e tests with zero axe violations at desktop and 390px; QA and security records `Verdict: PASS` (public/js change) |
| UX-2 | Compact mobile header (small, can run alongside any sprint; branch `feat/r21-mobile-nav`) | R21 | Under 48rem the header is one slim row with a Menu button (no taller than 64px at 390px, 120px at 320px); desktop unchanged; focus never hidden by the header; unit and e2e tests with zero axe violations at 320px, 390px and desktop, light and dark; QA and security records `Verdict: PASS` (public/js change) |
| PROD-1 | Production environment (branches `feat/r22-env-config`, `feat/r22-prod-workflows`, `feat/r22-legal`, `feat/r22-prod-docs`; design `docs/sdlc/adr/0001-production-environment.md`, steps `docs/sdlc/PRODUCTION.md`) | R22 | Separate production project live on seriohire.com with gated manual deploy workflows, per-environment CSP, legal fields filled, alerts on, go-live smoke test passed (real payment, refund, three sign-in methods, scam screen, report-to-hide, accessibility); QA and security records `Verdict: PASS` for each PR |
| TRUST-1 | Public activity counter (small, after PROD-1 design review; branch `feat/r23-public-counter`; needs an architect design note first) | R23 | Two home-page cards, "Jobs" and "Applicants", for visitors and members (revised 2026-12-08; was a strip on every page); real counts maintained only in Cloud Functions, counters document read-only in rules (rules test), one read per page load, backfill done, zero or small numbers handled honestly; unit and e2e tests with zero axe violations at desktop and 390px, CLS 0; QA and security records `Verdict: PASS` (functions and rules change) |
| PAY-1 | INR-only payments switch (small; branch `feat/r24-inr-only`) | R24 | With `INTERNATIONAL_PAYMENTS=false` there is no Display currency control, all prices and checkout are in INR (Rs 10 per credit), one flag restores R5; unit and e2e tests with zero axe violations at desktop and 390px; QA and security records `Verdict: PASS` (public/js change; plus functions if the architect enforces INR server-side) |
| AUTH-1 | Passkey sign-in (small; branch `feat/r25-passkeys`; needs an architect design note and ADR first, see open question 7) | R25 | A signed-in member can add, list and remove passkeys on the account/security page; with `'passkey'` in `SIGNIN_METHODS` a member signs in with a passkey into the same account (no new account, no second welcome gift, owner switch unchanged); email link still works; hidden when unsupported; default off until the owner tests on a real phone on staging; unit, rules and e2e tests with zero axe violations at desktop and 390px; QA and security records `Verdict: PASS` (functions, rules and public/js change) |
| 5 | Launch hardening | Security review, load test, privacy/terms pages, SEO submit, budget alerts | Production go-live checklist done |

## R28 updates: before the production launch
| Step | Contents | Exit |
|---|---|---|
| PR `feat/r28-notifications` | "New" counts, daily update email (switched off), stop link and setting, shared email budget; design `docs/sdlc/adr/0006-updates.md` | QA and security records `Verdict: PASS`; rules tests green in CI |
| Staging | Turn email on for owner addresses (RUNBOOK, "Update emails") | One email arrives at Gmail and Outlook with SPF, DKIM and DMARC pass; the stop link works |
| Production | `UPDATE_EMAIL_ENABLED` and `UPDATE_EMAIL_ANYONE` on, by the owner's decision | First week: bounce and complaint rates checked in Resend |

## R26 owner import: before the production launch
The PROD-1 go-live now follows these. Design `docs/sdlc/adr/0004-owner-import.md`. Build in this order; each PR needs QA and security records `Verdict: PASS` and zero axe violations on changed screens. `OWNER_IMPORT_ENABLED` is on in staging from PR 1 and stays off in production until PR 4 is verified.

| Step | Contents | Exit |
|---|---|---|
| Design re-review (before PR 1) | security-reviewer re-reviews the revised ADR and R26 (first review BLOCK, `docs/sdlc/reviews/r26-design-security.md`) | Design review passes |
| Owner setup (start now, has lead time) | Resend account with open and click tracking off; DKIM TXT and two CNAMEs for `notify.seriohire.com`; `RESEND_API_KEY`, `IMPORT_HASH_KEY` (long random value); billed Gemini key `GEMINI_IMPORT_API_KEY`; decide the open points; ask for legal advice | Test email to Gmail and Outlook passes SPF, DKIM and DMARC |
| PR 1 `feat/r26-publish` (findings 3, 6, 7, 8, 10, 13, 15, 16) | Designer note first. `#/import` manual form with address checks and consent record; pending-until-accepted publish; `revokeImport`, `resendImportEmail`, `markImportBounced`; held applications (with `refundDueAt` from the start) and invitations; invite refusal; labels; live email, limits, switches; remove page; removal and `deleteMyData`; housekeeping task; rules; secrets workflows with placeholders; runbook; privacy and terms | Owner publishes by hand on staging; person gets the email and can remove; a failed send leaves nothing live; tests per finding |
| PR 2 `feat/r26-ai-fill` (findings 9, 12) | Token and DOCX spike, then paste/upload, `extractImport` with server consent and 50-a-day cap, output checks, runbook check that the key is billed, privacy text | Paste or upload to publish works on staging; works with no key; under Rs 0.5 a call; injection tests pass |
| PR 3 `feat/r26-claim` (findings 1, 2, 4, 5, 14) | `listMyImports`, "This is mine" / "Not mine", resumable move, stop-only links after claim, activity email triggers, owner status list | A signed-in member is asked, nothing moves until they confirm, and removal cannot touch a claimed post |
| PR 4 `feat/r26-refund` (findings 4, 11, 14) | Daily refund and resume deletion pass, history row, apply and My applications text, `terms.html`, `refunds.html`, `privacy.html` | Unclaimed application refunds once and its resume is deleted on staging; then the flag, and `IMPORT_EMAIL_ANYONE`, may go on in production |
