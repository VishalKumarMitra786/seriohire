# Production launch checklist (R22)

Design and cost: `docs/sdlc/adr/0001-production-environment.md`. Staging project: `seriohire-staging`. Production project (proposed id): `seriohire-prod`. Site: `https://seriohire.com` (apex is canonical; `www` redirects to it).
Never paste real keys, secrets or the service-account file into chat, git, docs or PR text. They go only into GitHub environment secrets (and Razorpay/Firebase consoles).

## What changes in the repo (summary)
| Change | Files | Why |
|---|---|---|
| Per-environment Hosting config (CSP auth hosts, staging noindex) | new `scripts/render-firebase-config.mjs`, unit test in `tests/unit/`, `firebase.json` stays the template | Production deploys must use the rendered `firebase.production.json` (`--config`), never the template `firebase.json`, whose `frame-src` lists staging hosts; production needs the `seriohire-prod.firebaseapp.com` and `seriohire-prod.web.app` hosts and must not trust staging (see ADR 0001 decision 5) |
| Site URL parameter | `firebase/functions/seo.js` (`SITE` becomes a param, default `https://seriohire.com`), `firebase/functions/index.js` if the param is declared there; unit test | staging pages and sitemap currently claim `seriohire.com` as canonical |
| `.firebaserc` with aliases `staging`, `production` | new `.firebaserc` (project ids are not secret; check `scripts/secret-scan.mjs` does not forbid it) | local convenience only; workflows keep `--project` |
| Production deploy workflow | new `.github/workflows/deploy-production.yml` | manual dispatch, `environment: production`, runs scan + test, writes `config.local.js` from `FIREBASE_WEB_CONFIG`, renders production config, deploys `firestore,storage,hosting` |
| Production secrets workflow | new `.github/workflows/set-secrets-production.yml` | same as the staging one with `--project <prod id>`; empty `GEMINI_API_KEY` gets a placeholder like `OWNER_EMAILS` does (a function whose secret is missing fails to deploy; search already falls back to keywords) |
| Staging workflows use the render script | `.github/workflows/deploy-staging.yml` | staging gets `noindex` and its own CSP |
| Legal pages | `public/js/legal.js`, then `node scripts/build-legal.mjs` regenerates `public/terms.html`, `privacy.html`, `refunds.html`, `contact.html`; set `UPDATED` | fill every `[TO CONFIRM: ...]` (legal name, registered address, GST number if registered, courts/jurisdiction, unused-credit refund policy, support email, response time, optional phone). Also fix stale text: roles (R14 one member type), sign-in methods (Google, phone, email link), deletion is live (R12), Gemini embedding processor, welcome credits |
| Docs | `docs/sdlc/RUNBOOK.md` (production steps, rollback, alerts; budget alerts become Rs 1,000/3,000/5,000), `docs/sdlc/COST-MODEL.md` (alert levels, fixed cost line), `docs/sdlc/PROCESS.md` (environments), `docs/sdlc/ARCHITECTURE.md` (pointer to ADR 0001) | keep one truth |
| Config files | none | `public/js/config.local.js` stays gitignored and is written at deploy time from the environment secret; no production config is committed |

## Part 1. Claude does (normal PRs; each needs a QA record and a security record, because they touch workflows, firebase.json, functions or public/js; every PR cites R22)
Recommended order (small PRs, each from a short-lived branch `feat/r22-<slug>`):
1. PR-1 `feat/r22-env-config`: render script + test, `seo.js` site param + test, `.firebaserc`, staging workflow switched to the render script. Check: staging deploy still works, staging serves `X-Robots-Tag: noindex`, Google popup and phone reCAPTCHA still work on staging.
2. PR-2 `feat/r22-prod-workflows`: `deploy-production.yml`, `set-secrets-production.yml`. Both: `workflow_dispatch` only, `if: github.ref == 'refs/heads/main'`, `environment: production`, `permissions: contents: read`, a typed confirmation input (must equal `PRODUCTION`), no other triggers. Merging is safe before the environment exists (the job just cannot start).
3. PR-3 `feat/r22-legal`: fill the legal fields (needs Vishal's answers, see Part 2 step 1) and fix stale text. Do this before Razorpay KYC if the reviewer wants public pages.
4. PR-4 `feat/r22-prod-docs`: RUNBOOK, COST-MODEL, PROCESS, ARCHITECTURE pointer, final project id and webhook URL notes (no secrets).
5. After launch, separate PRs: App Check (new requirement; web SDK, monitor mode, then enforce), optional `authDomain` move to `seriohire.com`, log-based alert as code if wanted.
PR-1 to PR-4 can be merged while Vishal does Part 2. Production deploy happens only at Part 2 step 9.

## Part 2. Vishal does (phone-friendly, in this order)
Menu names in the consoles move around; if a screen is not where written, use the console search box.

1. Decide and send me: legal name, registered address, GST number (or "not registered"), support email you want (suggest `support@seriohire.com`), reply time, court city, what happens to unused credits. Also say yes/no to phone sign-in at launch and INR-only payments.
2. Create the project. console.firebase.google.com > Add project > name `seriohire-prod`. Check the project id shown. If it is not `seriohire-prod`, tell me the id. Turn Google Analytics OFF.
3. Billing. Project settings > Usage and billing > upgrade to Blaze, using the same billing account as staging.
4. Budget alerts. console.cloud.google.com > Billing > Budgets and alerts > Create budget. Amount Rs 5,000 per month. Alerts at 20% (Rs 1,000), 60% (Rs 3,000) and 100% (Rs 5,000). Email to you. Alerts only send email; they do not stop spending.
5. Database and files. Build > Firestore Database > Create > Production mode > location `asia-south1 (Mumbai)`. Build > Storage > Get started > Production mode > location `asia-south1 (Mumbai)`. The location cannot be changed later.
6. Sign-in methods (Build > Authentication > Get started). Turn on Google (pick your support email). Turn on Email/Password, then tick "Email link (passwordless sign-in)". Do NOT turn on Phone yet.
7. Phone safely (only if the answer in step 1 was yes). Authentication > Settings > SMS region policy: Allow > India only > Save. Turn on SMS toll-fraud protection / reCAPTCHA enforcement. Set a low daily SMS limit (suggest 50 a day; one code costs about Rs 6). If you cannot find the limit: Google Cloud console > APIs and services > Identity Toolkit API > Quotas. Only then: Sign-in method > Phone > Enable.
8. Web app config. Project settings > Your apps > Add app > Web > name `SerioHire web`. Copy the `firebaseConfig` block (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId) as JSON. Keep it for step 10. Then Google Cloud console > APIs and services > Credentials > the "Browser key" > Application restrictions: Websites > add `https://seriohire.com/*`, `https://www.seriohire.com/*`, `https://seriohire-prod.web.app/*`, `https://seriohire-prod.firebaseapp.com/*` (use your real project id). If sign-in fails afterwards, remove the restriction and tell me.
9. Deploy account. Google Cloud console (project seriohire-prod) > IAM and admin > Service accounts > Create `deployer`. Give it the same roles the staging deployer has (open the staging project's IAM page to copy the list). For the FIRST functions deploy also give it Project IAM Admin, temporarily (removed in step 14). Keys tab > Add key > JSON. Paste its full text into the GitHub secret in step 10, then delete the downloaded file from your phone.
10. GitHub. Repo > Settings > Environments > New environment `production`. Required reviewers: add yourself (leave "Prevent self-review" OFF, or you cannot approve your own deploy). Deployment branches and tags: Selected branches > `main` only. (GitHub only offers required reviewers on private repos with a paid plan; if the option is missing, tell me, do not skip it.) Add these environment secrets, each pasted once:
    - `FIREBASE_SERVICE_ACCOUNT` (the JSON from step 9)
    - `FIREBASE_WEB_CONFIG` (the JSON from step 8)
    - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (LIVE keys, step 11)
    - `RAZORPAY_WEBHOOK_SECRET` (make up a long random string; use the same one in step 12)
    - `GEMINI_API_KEY` (a new key for production; optional, search falls back to keywords without it)
    - `OWNER_EMAILS` (your verified sign-in email, only if you want free posting; otherwise leave empty)
11. Razorpay LIVE. Razorpay dashboard > complete account activation (KYC) > switch to Live mode > Account and settings > API keys > Generate Live key. Put the two values in GitHub (step 10). If you want international customers, ask Razorpay to enable international payments (needs approval; until then keep INR only).
12. First deploy (after PR-1, PR-2 and PR-4 are merged). GitHub > Actions > "Set secrets and deploy functions (production)" > Run workflow > type `PRODUCTION` > approve when asked. Then "Deploy production" > Run > approve. This puts the site on `https://seriohire-prod.web.app`. Then Razorpay Live > Settings > Webhooks > Add: URL = the `razorpayWebhook` URL from Firebase console > Functions (I will also put it in the PR), secret = the value from step 10, events: `payment.captured`, `refund.processed`, `payment.dispute.created`, `payment.dispute.lost`. (The URL is a long `run.app` address; it does not change on redeploy.)
13. Rules and indexes. These are in the same deploy (`firestore,storage`). Check: Firestore > Indexes: every index shows Enabled (the vector index on `jobs.embedding` can take several minutes). Firestore > Rules and Storage > Rules show today's date.
14. Remove the temporary power. Google Cloud console > IAM and admin > IAM > the `deployer` row > edit > remove "Project IAM Admin" (and any Owner/Editor). Then run "Deploy production" once more to prove it still works. If it fails, the error names the missing permission; tell me, do not add Owner back.
15. Domain. Firebase console > Hosting > Add custom domain > `seriohire.com`. It shows one TXT record and A records. In GoDaddy > My products > seriohire.com > DNS: first delete the default A record for `@` (parked page), any AAAA records and any GoDaddy "forwarding" on the domain; then add exactly the records Firebase shows (TXT with host `@`, A with host `@`). Keep the TXT forever (certificate renewal). Then Add custom domain > `www.seriohire.com` > choose "Redirect to seriohire.com" and add its records the same way. Wait for status Connected (usually hours, up to 24 h). Then Authentication > Settings > Authorized domains: check `seriohire.com` and `www.seriohire.com` are there; add if not.
16. Email forwarding. In GoDaddy open the domain's email forwarding and create `support@seriohire.com` forwarding to your own inbox. GoDaddy adds the MX records itself; do not remove the Firebase TXT/A records. Check in your GoDaddy plan whether forwarding is free (I did not verify the price). You can read mail sent to support@ but replies go out from your own address.
17. Run the go-live smoke test below on `https://seriohire.com`.

## Go-live smoke test (do all; record results in `docs/sdlc/reviews/` as a release note by the release-engineer)
Use a normal account, not an owner email (owner posts are free and would hide credit bugs).
1. `https://www.seriohire.com` redirects to `https://seriohire.com`; padlock valid; `/robots.txt`, `/sitemap.xml`, `/jobs` load.
2. Sign in with each of the three methods in a fresh browser profile: email link (arrives, opens, signs in), Google (popup works, no CSP error), phone (only if enabled; one code arrives; a non-India number is refused). Each new member gets exactly 2 welcome credits, once.
3. Scam screen: post a job saying "registration fee Rs 500 required". It is rejected and no credit is charged. A normal job posts, costs 1 credit, appears on `/jobs`.
4. Real small payment: buy the smallest credit pack with a real UPI/card. Credits appear once (not twice), the history page shows Paid. Razorpay dashboard shows the payment and the webhook delivery with 200.
5. Refund: before spending the bought credits, refund that payment in Razorpay. History shows the refund and the balance drops by the bought credits; the account is not blocked. (Refund and webhook fees mean this test costs a small amount; accept it.)
6. Apply to a job with a small PDF resume as a second account; poster sees it; status change shows to the applicant.
7. Report-to-hide: three different accounts report one test job; it disappears from the list and from `/jobs`, and its page returns 410.
8. Accessibility spot check on seriohire.com: keyboard only through home, sign-in, post, wallet (visible focus, nothing hidden by the header); screen reader or browser zoom 200% on one page; run the axe browser extension on 3 pages (zero violations). CI already runs axe on every screen; this checks the live build.
9. Look at Firebase console > Functions logs and Razorpay: no `UNMATCHED PAYMENT`, `PAYMENT NOT CREDITED` or `REVERSAL FAILED` lines. Delete test jobs; keep the test accounts for later checks or run `deleteMyData` on them.
10. Submit `https://seriohire.com/sitemap.xml` in Google Search Console (add the domain with the DNS TXT method; this adds a second TXT record at `@`, which is fine).

## Rollback plan
- Frontend only (bad UI): Firebase console > Hosting > Release history > pick the previous release > Rollback. About one minute. Then revert the PR on main.
- Functions (bad logic): revert the PR on main (PR with QA and security records, urgent), run "Set secrets and deploy functions (production)" with deploy=true. Faster for one function: Google Cloud console > Cloud Run > the function > Revisions > send 100% traffic to the previous revision.
- Rules (bad access): revert and run "Deploy production" with `only = firestore,storage`. Rules take effect in about a minute.
- Money emergency: Razorpay dashboard > Settings > Webhooks > disable the webhook. Razorpay keeps retrying for a time, and `payments/{id}` makes replays safe, so re-enabling later loses nothing. To stop sales entirely, deactivate the Live API key. Credits already granted can be reversed by hand with ledger rows (RUNBOOK.md).
- Sign-in abuse or SMS spend: turn off the Phone provider (Authentication > Sign-in method) or set the SMS quota to 0.
- Hard stop (site down, data untouched): ask me to run `firebase hosting:disable` for the production project, or remove the custom domain in Hosting.
- Data loss: there are no scheduled backups yet (see ADR 0001). Payments can be rebuilt from Razorpay.

## Monitoring and alerts
- Budget emails at Rs 1,000, 3,000, 5,000 (step 4). Check the Billing reports page weekly in the first month; look at Firestore reads and Hosting transfer first (RUNBOOK).
- One log-based alert (Google Cloud console > Logging > Logs Explorer > search then "Create alert"), email to you, on this filter for Cloud Run revisions in the production project: `UNMATCHED PAYMENT` or `PAYMENT NOT CREDITED` or `REVERSAL FAILED` or `USER BLOCKED` or `REVERSAL BEFORE CAPTURE` or `REFUND FAILED` or `PURGE FAILED`. Use one policy, not seven: alert policies are billed per metric reference (about $0.35 a month each, starting no later than 1 Sep 2027).
- Uptime check (Monitoring > Uptime checks) on `https://seriohire.com/robots.txt` (static, so it does not hit Functions), every 5 minutes, email on failure. Uptime check executions are priced per 1,000 after a 1 million per project allowance, so one check is free.
- Razorpay: turn on email alerts for failed webhooks (Webhooks page).
- Weekly for the first month: Authentication > Usage for SMS count; Firestore > Usage; `welcomeDaily` count in Firestore for signs of farmed accounts (cap is 200 a day).
- Scheduled jobs (`purgeExpiredApplications`, `cleanOrphanFiles`, `refundUnanswered` paused): check logs once after the first night.

## Things I am unsure about (confirm during the steps)
- Project id availability, and the exact deploy-service-account role list (copy from staging).
- Whether the repo plan allows required reviewers on the `production` environment.
- Whether `scripts/secret-scan.mjs` allows a committed `.firebaserc` and whether `firestore.indexes.json` already contains the vector index (the PR-1 developer checks both).
- GoDaddy email forwarding price and exact menu names; SMS quota screen location.
- Razorpay live activation time, and whether international payments get approved.
- Legal wording is the owner's responsibility; the text above is a placeholder for a lawyer or Razorpay's review to approve.
