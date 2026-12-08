# ADR 0001: Production environment

Status: Accepted and implemented in code (PRs #53 to #55); the production project is not created yet. Since this was written: launch is email-link sign-in only (R18) and INR only (R24), and the legal business details are filled (#50). The text below is as decided on 2026-12-04. Date: 2026-12-04. Requirement: R22. Checklist: `docs/sdlc/PRODUCTION.md`.
Note: earlier ADRs (ADR-001 to ADR-005) live inside `docs/sdlc/ARCHITECTURE.md`. New ADRs go in this folder, numbered `NNNN-slug.md`, and get a one-line pointer in ARCHITECTURE.md.

## Context
- Today there is one Firebase project, `seriohire-staging` (Hosting, Functions v2 in asia-south1, Firestore, Storage, Auth with email link, Google and phone; Razorpay test mode). It must be upgraded to Blaze by 15 Feb 2027.
- `seriohire.com` is bought at GoDaddy. Code and static pages already treat `https://seriohire.com` (apex, no www) as the canonical address (`firebase/functions/seo.js` `SITE`, `public/robots.txt`, canonical tags in the legal pages).
- Money is real in production (Razorpay LIVE). A mistake in staging must never be able to touch live credits, live users or live secrets.
- Spend ceiling until the site earns: about Rs 5,000. Guardrail: infrastructure plus AI under about Rs 0.5 per paid action.
- Facts found while reading the repo that shape this decision:
  - There is no `.firebaserc`; workflows pass `--project seriohire-staging` explicitly.
  - `firebase.json` has one CSP; `frame-src` is pinned to the two staging auth hosts (Google popup and phone reCAPTCHA break on any other project).
  - Staging serves SEO pages whose canonical URLs and sitemap point at `seriohire.com`, and `robots.txt` allows crawling. Staging could be indexed and compete with production.
  - Web config is not in git: the workflow writes `public/js/config.local.js` from the GitHub secret `FIREBASE_WEB_CONFIG`. This already works per environment.
  - Function secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `GEMINI_API_KEY`, `OWNER_EMAILS`. A function that references a secret that does not exist in the project fails to deploy.
  - There is no App Check code yet (ARCHITECTURE.md says "planned").

## Decision
1. A separate Firebase/Google Cloud project for production, id proposed `seriohire-prod` (Vishal to confirm the id is free), same region choices as staging (Firestore and the default Storage bucket in asia-south1 / Mumbai, Functions in asia-south1). Created on Blaze from day one. Staging stays as is, in test mode, and stays the place every change is tried first.
2. Same billing account for both projects (shares the free tiers of Secret Manager and Cloud Scheduler). A single Rs 5,000 per month budget on that billing account with alerts at 20% (Rs 1,000), 60% (Rs 3,000) and 100% (Rs 5,000), plus a second budget filtered to the production project so alerts say which project spends. Budgets only send email; they do not stop spending (Google documentation; I could not re-open the page in this session, so confirm on the Budgets screen). Real brakes are the existing `maxInstances`, per-user daily caps, the SMS region policy and a low SMS quota.
3. Custom domain on Firebase Hosting of the production project. Apex `seriohire.com` is the primary and only canonical host. `www.seriohire.com` is connected too, with the console's "redirect to seriohire.com" option. DNS stays at GoDaddy (A records and one TXT record given by the Firebase console). No nameserver move, no extra DNS vendor.
4. Auth domain stays `seriohire-prod.firebaseapp.com` at launch (Google popup and phone work with it; `seriohire.com` is added to Authorised domains). Moving `authDomain` to `seriohire.com` is a possible later change that needs an OAuth redirect URI edit; not needed now.
5. Per-environment config comes from a small build step, not from hand-edited files. A script `scripts/render-firebase-config.mjs <staging|production>` reads `firebase.json` as the template and writes the deploy config with the right `frame-src` auth hosts (and for staging an `X-Robots-Tag: noindex` header). Deploy workflows call it and then `firebase deploy --config <generated file>`. A unit test fails if production CSP mentions a staging host or the other way round. Rejected alternative: list both projects in one CSP (simpler, but production would trust staging frames and staging would be indexable).
6. `SITE` in `seo.js` becomes a function parameter with default `https://seriohire.com`, set to the staging web.app URL on staging, so staging canonical URLs and sitemap no longer point at production. Staging also gets `noindex`.
7. Two new workflows, `deploy-production.yml` and `set-secrets-production.yml`, manual dispatch only, bound to a GitHub environment `production` with a required reviewer and "deployment branches: main only". Secrets live in that environment, with the same names as staging but different values. No automatic deploy on merge.
8. Add `.firebaserc` with aliases (`staging`, `production`) for local convenience only. Workflows keep passing `--project` explicitly, so an alias mistake cannot deploy to the wrong project.
9. Add App Check (reCAPTCHA) in a separate small PR after launch, first in monitor mode, then enforced. It is not a launch blocker; the cost guardrails above are.
10. Payments go live only after the legal/business fields are filled (Razorpay KYC needs them anyway).

## Options considered
| Option | Verdict |
|---|---|
| A. Same project for staging and production (use test keys and live keys side by side) | Rejected. Test and live data would mix in one Firestore; one bad deploy or rules change hits real users; live Razorpay secrets would be readable by anything that can deploy staging. |
| B. Separate project (chosen) | Costs a few rupees of fixed cost (below). Clean blast radius, separate IAM, separate secrets, separate Auth user base. |
| C. Domain: apex primary with www redirect (chosen) | Matches every canonical URL already in the code; one canonical host for SEO. |
| D. Domain: www primary, apex redirects | Rejected. Needs code and robots/sitemap/canonical changes and gives no benefit. GoDaddy apex redirects are also the weak spot. |
| E. Domain at Cloudflare or another DNS host | Rejected for now. Extra account, no need. |
| F. Keep staging running after launch (chosen) | Needed to test Razorpay changes in test mode. Tiny cost; can be idled later (delete its 3 scheduled functions to save the Scheduler fee). |
| G. Retire staging, test on production | Rejected: breaks the SDLC "staging then production" gate. |
| H. Build-step CSP (chosen) vs both hosts in one CSP | See decision 5. |

## Consequences
- Good: live money and users are isolated; staging can be broken freely; rollback has a small blast radius.
- Cost: two sets of secrets, two web configs, two sets of console steps (Auth providers, SMS policy, authorised domains). Mitigated by `PRODUCTION.md` and by generating config from one template.
- Risk: one-time setup mistakes in the console (e.g. phone provider turned on before the SMS region policy). The checklist orders the steps to prevent this.
- Risk: the deploy service account needs broad roles for the first functions deploy. The checklist grants the extra role temporarily and removes it, as on staging.
- Open risk: privacy/terms text is out of date (mentions Poster/Applicant roles, email-only sign-in, deletion "not yet live", no mention of Google or phone sign-in or the Gemini embedding service). Must be corrected by the owner/product-owner before go-live; flagged in `PRODUCTION.md`.
- Open risk: firestore backups / point-in-time recovery are not planned; I did not price them. Payments can be rebuilt from Razorpay; user and job data cannot. Decide after launch once there is data worth protecting.

## Cost impact (prices checked 2026-12-04; Rs 88 per $1)
Fixed monthly cost added by the second project:
| Item | Source | Price | About |
|---|---|---|---|
| Cloud Scheduler: 3 scheduled functions in production | cloud.google.com/scheduler/pricing: $0.10 per job per month, 3 free per billing account | staging already uses the 3 free, so 3 x $0.10 = $0.30 | Rs 26 |
| Secret Manager: 5 more active secret versions | cloud.google.com/secret-manager/pricing: 6 free per billing account, then $0.06 each; access $0.03 per 10,000 | 10 versions in total, 4 over = $0.24 (access ops negligible) | Rs 21 |
| One log-match alert policy (payment errors) | cloud.google.com/monitoring/pricing: $0.35 per metric reference, billing starts no sooner than 1 Sep 2027 | $0.35 | Rs 31 |
| Domain | already bought at GoDaddy | renewal yearly | not monthly |
Total fixed: about Rs 50 now and about Rs 80 from Sept 2027. Per paid action at launch scale (2,200 paid actions a month, COST-MODEL.md): about Rs 0.04, so the Rs 0.5 guardrail holds. Break-even to stay under Rs 0.5 on fixed cost alone: about 160 paid actions a month; below that, idle staging (delete its scheduled functions) or accept it, since volume is expected to grow.

Variable costs (unchanged per action, from COST-MODEL.md): Razorpay about 2.36% of each payment (the largest cost); Firestore, Functions and Hosting stay inside free quotas at launch (Firebase pricing page: Hosting 10 GB stored and 360 MB a day transfer free, Firestore 1 GiB, 50K reads and 20K writes a day free, Functions 2M invocations free). Cloud Storage in Mumbai has no free tier (Always Free is US regions only) and costs about $0.02 per GiB-month, so even 12 GiB of resumes is about Rs 21 a month. Resume retention (R12) keeps it bounded.

Phone sign-in is the one item that can burn the cap: Identity Platform lists India SMS at $0.07 each, about Rs 6.2 per code (first ten SMS a day not billed, per the same page). A flood of 800 codes would use the whole Rs 5,000. Hence: SMS region India only, toll-fraud protection, a low daily quota and the Rs 1,000 alert. Also each new member gets 2 free credits (R16), so one phone sign-up costs about Rs 6 of SMS plus 2 free actions; watch it in the first weeks.

## Questions for Vishal (also listed in the final report)
1. Is `seriohire-prod` OK as the project id, on the same billing account as staging?
2. Launch with phone sign-in on, or start with Google and email link and add phone after a week (about Rs 6 per code)?
3. Legal name, address, GST status, support email, unused-credit refund policy, courts: needed for Razorpay live KYC and the legal pages.
4. Launch payments in INR only, or wait for Razorpay international payments activation?
