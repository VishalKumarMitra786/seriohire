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
| 5 | Launch hardening | Security review, load test, privacy/terms pages, SEO submit, budget alerts | Production go-live checklist done |
