# Roadmap (one-week sprints)

| Sprint | Goal | Stories | Exit |
|---|---|---|---|
| 0 | SDLC foundation (this commit) | docs, roles, CI, tests | CI green |
| 1 | Real accounts and data | R7, Firebase data layer (store-firebase.js), rules tests | Draft built; needs your Firebase config, then verify on staging |
| 2 | Money | R4 (Razorpay checkout + webhook), ledger, invoices question | Test-mode payment adds credits once |
| 3 | Search | R9 semantic search with golden query set | Quality and cost targets met |
| 4 | Trust and safety | R10, R11, R12, resume retention | Reports and refunds work |
| UX-1 | Signed-in home (small, can run alongside any sprint; branch `feat/r20-signed-in-home`) | R20 | Signed-in `#/` shows greeting, credits, actions and quick links with no marketing sections; signed-out home unchanged; unit and e2e tests with zero axe violations at desktop and 390px; QA and security records `Verdict: PASS` (public/js change) |
| 5 | Launch hardening | Security review, load test, privacy/terms pages, SEO submit, budget alerts | Production go-live checklist done |
