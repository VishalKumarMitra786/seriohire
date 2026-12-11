# Production launch checklist (R22)

Design and cost: `docs/sdlc/adr/0001-production-environment.md`. Operating procedures: `docs/sdlc/RUNBOOK.md`. Staging project: `seriohire-staging`. Production project: `seriohire` (the id is written into the workflows, `.firebaserc`, `scripts/render-firebase-config.mjs` and the CSP). Site: `https://seriohire.com` (apex is canonical; `www` redirects to it).

Never paste real keys, secrets or the service-account file into chat, git, docs or PR text. They go only into GitHub environment secrets and the Razorpay/Firebase/Google consoles.

## Launch board (update the status as each line is done; nothing is skipped)
Order matters. "Clock" marks the long waits to start early. Status: DONE, DOING, TODO, WAIT.

| # | Step | Who | Status |
|---|---|---|---|
| A1 | Project `seriohire`, Blaze, Firestore, Storage (Mumbai), email-link sign-in, web app, `github-deployer` | Owner | DONE (8 Dec 2026) |
| A2 | GitHub `production` environment with reviewer = owner, main only, and all secrets: FIREBASE_SERVICE_ACCOUNT, FIREBASE_WEB_CONFIG, RAZORPAY_KEY_ID/SECRET/WEBHOOK_SECRET (live), GEMINI_API_KEY, GEMINI_IMPORT_API_KEY, RESEND_API_KEY, OWNER_EMAILS, IMPORT_HASH_KEY (own value, never the staging one) | Owner | DONE |
| A3 | Enable these Google APIs in `seriohire` before the first functions deploy (the deploy account cannot enable them): Secret Manager, Cloud Build, Cloud Functions, Artifact Registry, Cloud Run Admin, Eventarc, Pub/Sub, Cloud Scheduler, Cloud Billing (the spend pause), IAM Service Account Credentials. Link pattern: `https://console.cloud.google.com/apis/library/<name>.googleapis.com?project=seriohire` with names secretmanager, cloudbuild, cloudfunctions, artifactregistry, run, eventarc, pubsub, cloudscheduler, cloudbilling, iamcredentials | Owner | DONE 10 Dec 2026 (a missing one stops the deploy with "Permissions denied enabling <name>"; add it here) |
| A3b | Give the default compute service account (`<project number>-compute@developer.gserviceaccount.com`, project number 791984012716) the role Artifact Registry Writer. Without it every function build fails with "failed to ensure registry read/write access to asia-south1-docker.pkg.dev". Two other first-deploy errors need only a rerun a few minutes later: "Permission denied while using the Eventarc Service Agent" and "Could not create bucket gcf-v2-sources" | Owner | DONE 10 Dec 2026 |
| A4 | `github-deployer` also needs Pub/Sub Editor (without it only `spendBudgetAlert` fails: "Unexpected error creating Pub/Sub topic") and, only for the first functions deploy, Project IAM Admin | Owner | DONE 10 Dec 2026 |
| A5 | Run "Set secrets and deploy functions (production)", approve. If it fails on an API or a role, fix it and rerun the failed job ("Re-run failed jobs" keeps the same run page) | Owner | DONE 10 Dec 2026 (6 reruns). Rerun 11 Dec 2026 with AI fill (R26 part 2, PR #79); import switches still off in production. Production deploys of reviewed main code may be approved by Claude under owner delegation (11 Dec 2026) |
| A6 | IAM Service Account Credentials API on, and Service Account Token Creator for the compute account on itself (signed resume links) | Owner | DONE 10 Dec 2026 |
| A7 | Razorpay live webhook (URL copied from Firebase, never typed) with events payment.captured, refund.processed, payment.dispute.created, payment.dispute.lost; failure emails on. The webhook secret is a string the owner makes up and stores in both GitHub (production) and Razorpay; if lost, make a new one, update both, and rerun the production secrets workflow | Owner | DONE 10 Dec 2026 |
| A8 | "Deploy production" (rules and site), check indexes Enabled (`/jobs` and `/sitemap.xml` answer 500 until the indexes finish building, a few minutes). If the approval page shows a GitHub 500 error, start a fresh run | Owner | DONE 10 Dec 2026. Rerun 11 Dec 2026 with AI fill (R26 part 2, PR #79); switches still off in production; approved by Claude under owner delegation (reviewed main code only) |
| A9 | Remove Project IAM Admin and Pub/Sub Editor from `github-deployer`; run both production workflows once more | Owner | DONE 10 Dec 2026 (secrets run passed without them) |
| A10 | Domain `seriohire.com` in Firebase Hosting + GoDaddy records, `www` redirect, Auth authorized domains. GoDaddy: edit the `@` A record "Parked" to 199.36.158.100, add TXT `@` `hosting-site=seriohire`, keep NS, SOA, MX (ImprovMX), SPF, `notify` and DMARC records. | Owner | DONE 11 Dec 2026. Domain Connected and certificate trusted. Google's edge kept a cached 404 on the plain URLs for some hours after connecting; a query such as `?x=1` showed the real site. It clears by itself within about an hour of the certificate, so polling a plain URL gives a false "not live" |
| A11 | Add `seriohire.com` as the website in Razorpay and wait for approval | Owner | DOING. Owner added `seriohire.com` in Razorpay on 11 Dec 2026 after the home page loaded. Clock: 24 to 48 h |
| A12 | Restrict the Firebase browser API key to the site addresses | Owner | TODO |
| A13 | Budget: Rs 5,000 per month, counting usage BEFORE credits, connected to Pub/Sub topic `seriohire-budget` in project `seriohire`; check `spendState/current` appears within a day | Owner | DOING. Budget created 10 Dec 2026; `spendState/current` in production Firestore still to verify |
| A14 | Monitoring: log alert (RUNBOOK query), uptime check on `https://seriohire.com/robots.txt`, Razorpay failed-webhook emails; add `IMPORT MOVE FAILED` and `HELD REFUND FAILED` to the log alert | Owner | TODO |
| A15 | Security: 2-step verification on Gmail, GoDaddy, ImprovMX, GitHub; delete the ImprovMX catch-all; `support@` not in OWNER_EMAILS | Owner | TODO |
| A16 | Import for production: owner decides the switches; real Resend sending domain checked, open and click tracking stay off (no tracking subdomain), real IMPORT_HASH_KEY set once and never changed; staging import test passed first | Owner + Claude | TODO |
| A17 | Smoke test below with a real Rs 10 payment and refund; release note by the release-engineer | Claude + Owner | TODO |
| A18 | Search Console, sitemap, announce | Owner | TODO |
| A19 | February 2027: move both projects to the "SerioHire Individual" billing account, before 3 March 2027 | Owner | WAIT |

Rule for this board: each line changes only when the owner or Claude has seen the result, not when it was started.

## Where the code stands
| Item | State |
|---|---|
| Per-environment Hosting config (`scripts/render-firebase-config.mjs`), `SITE_URL` param, `.firebaserc`, staging noindex | Merged (#53) |
| Manual production workflows `deploy-production.yml` and `set-secrets-production.yml` (main only, type `PRODUCTION`, GitHub environment `production`) | Merged (#54, hardened in #55) |
| Legal pages with business details | Merged (#50). The text still needs corrections, see below |
| Production docs (this file, RUNBOOK, COST-MODEL) | R22 PR-4 |
| Production project, GitHub `production` environment, secrets, domain | Project `seriohire` and the GitHub environment are set up; secrets and domain in progress (owner steps below) |

Launch settings, from the committed code: email-link sign-in only, passkeys off (`firebase/functions/env/production.env`), INR only.

## Claude's open items (normal PRs, with the gates in PROCESS.md)
Before the owner stores live keys (step 9):
- Pin the GitHub actions in the workflows to commit SHAs and enable Dependabot for actions (security finding, `reviews/r22-prod-workflows-security.md` MEDIUM 1).

Before go-live (step 18):
- Correct the legal text (`reviews/r22-legal-security.md` M1 to M4, L1): what deletion keeps, the Gemini API as a processor, skills posts and invitations, resume retention, the refund rule. The terms also still say "Poster or Applicant". R22 acceptance criteria require the text to match the product.
- Confirm on staging: `X-Robots-Tag: noindex` is served, including on `/jobs` and `/sitemap.xml`.

Later: App Check (monitor, then enforce), an `rzp_live_` key prefix check in the workflows, an in-app "Delete my account" control (RUNBOOK, data deletion).

## Owner steps, in this order
Menu names in the consoles move around; if a screen is not where written, use the console search box. Start Razorpay activation (step 8) early, it can take days.

1. **The project.** Production is the Firebase project `seriohire` (the owner chose it on 8 December 2026). Do not create another one. Before the first deploy, check that it holds nothing you want to keep (Firestore data, Storage files, functions, hosted site): the deploy replaces the rules and the site, and removes any function that is not in this repository. Keep Google Analytics off.
2. **Billing.** Project settings > Usage and billing > upgrade to Blaze, using the same billing account as staging. If that billing account is still a free trial, upgrade it to a paid account (the staging deadline is 15 Feb 2027).
3. **Budget alerts.** console.cloud.google.com > Billing > Budgets and alerts > Create budget. Rs 5,000 per month for the billing account, alerts at 20% (Rs 1,000), 60% (Rs 3,000) and 100% (Rs 5,000), email to you. Add a second budget filtered to the `seriohire` project so an alert says which project spends. Budgets do not stop spending by themselves. After step 10, connect the first budget to the spend pause (R27): RUNBOOK "Spend pause".
4. **Database and files.** Build > Firestore Database > Create > Production mode > location `asia-south1 (Mumbai)`. Build > Storage > Get started > Production mode > location `asia-south1 (Mumbai)`. The location cannot be changed later.
5. **Sign-in.** Build > Authentication > Get started. Turn on Email/Password and tick "Email link (passwordless sign-in)". Leave Google and Phone DISABLED. To add them later, follow RUNBOOK "Turning on Google or phone sign-in".
6. **Web app config.** Project settings > Your apps > Add app > Web > name `SerioHire web`. Copy only the `{ ... }` object of `firebaseConfig` (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId); keep `authDomain` as shown. Then Google Cloud console > APIs and services > Credentials > the "Browser key" > Application restrictions: Websites > add `https://seriohire.com/*`, `https://www.seriohire.com/*`, `https://seriohire.web.app/*`, `https://seriohire.firebaseapp.com/*`. If sign-in fails later, remove the restriction and tell Claude.
7. **Deploy account.** Google Cloud console (project `seriohire`) > IAM and admin > Service accounts > Create `github-deployer`. Give it the same roles as the staging deployer (copy the list from the staging project's IAM page; it must include Secret Manager Admin, Cloud Functions Admin and Service Account User). For the first functions deploy also give it Project IAM Admin, temporarily (removed in step 14), and Pub/Sub Editor (it creates the spend pause topic, RUNBOOK "Spend pause"). Keys tab > Add key > JSON. You paste it in step 9, then delete the downloaded file.
8. **Razorpay live.** Complete account activation (KYC) with `seriohire.com` as the website. Switch to Live mode > Account and settings > API keys > Generate Live key. Check that payment capture is set to automatic (credits are added only on `payment.captured`). Leave international payments off unless Razorpay has approved them. If Razorpay will not activate until the site is live, tell Claude before deploying. Never put test keys in production: a test payment would add real credits.
9. **GitHub environment, protection first.** Repo > Settings > Environments > New environment `production`. Required reviewers: yourself (leave "Prevent self-review" OFF). Deployment branches and tags: Selected branches > `main` only. If the required-reviewer option is missing on your GitHub plan, tell Claude; do not skip it. Create the environment before running any production workflow, because running one first creates it without protection. Then add these **environment** secrets:

    | Secret | Value |
    |---|---|
    | `FIREBASE_SERVICE_ACCOUNT` | the JSON key from step 7 |
    | `FIREBASE_WEB_CONFIG` | the `{ ... }` object from step 6 |
    | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Live keys from step 8 |
    | `RAZORPAY_WEBHOOK_SECRET` | a long random string you make up; used again in step 12 |
    | `GEMINI_API_KEY` | optional: a new key for production, on a tier whose terms do not use the data for training. Empty means keyword search only |
    | `OWNER_EMAILS` | optional: your verified sign-in email, only if you want free posting |
    | `GEMINI_IMPORT_API_KEY` | optional until AI fill is turned on (R26 part 2, RUNBOOK): a key from a billed Google Cloud project, separate from `GEMINI_API_KEY`. Empty stores a placeholder and AI fill is refused |
    | `RESEND_API_KEY`, `IMPORT_HASH_KEY` | optional until owner import is turned on (R26, RUNBOOK). Empty stores a placeholder and import is refused |

    Both production workflows stop at once if any of the three Razorpay secrets is empty, even for a site-only deploy.
10. **Deploy the functions.** GitHub > Actions > "Set secrets and deploy functions (production)" > Run workflow > branch `main`, confirm = `PRODUCTION`, deploy = `true` > approve. A first deploy can fail while new permissions spread; wait a few minutes and run it again.
11. **Let the functions sign links.** Resume downloads use signed links, which need this. Enable "IAM Service Account Credentials API". Find the service account the functions run as (Cloud Run > `getfileurl` > Security; usually `<project number>-compute@developer.gserviceaccount.com`). IAM and admin > Service accounts > that account > Permissions > Grant access: principal = the same account, role = Service Account Token Creator.
12. **Razorpay webhook.** Firebase console > Functions > copy the URL of `razorpayWebhook` (do not type it by hand; see RUNBOOK "Webhook URL"). Opening it in a browser must show `POST only`. Then Razorpay (Live mode) > Webhooks > Add: that URL, the secret from step 9, events `payment.captured`, `refund.processed`, `payment.dispute.created`, `payment.dispute.lost`. Turn on email alerts for webhook failures.
13. **Deploy the site.** Actions > "Deploy production" > branch `main`, confirm = `PRODUCTION`, keep `only` = `firestore,storage,hosting` > approve. The site is now on `https://seriohire.web.app`. Check: Firestore > Indexes all show Enabled (the vector index on `jobs.embedding` can take several minutes); Firestore > Rules and Storage > Rules show today's date.
14. **Remove the temporary power.** IAM and admin > IAM > `github-deployer` > remove Project IAM Admin (and any Owner/Editor). Run both production workflows once more to prove they still work. If one fails, send Claude the error; do not add Owner back.
15. **Domain.** Firebase console > Hosting > Add custom domain > `seriohire.com`. In GoDaddy DNS first delete the default A record for `@`, any AAAA records and any domain forwarding, then add exactly the records Firebase shows. Keep the TXT record (certificate renewal). Add `www.seriohire.com` as "Redirect to seriohire.com". Wait for Connected (up to 24 h). Then Authentication > Settings > Authorized domains: `seriohire.com` and `www.seriohire.com` must be listed.
16. **Support email.** `support@seriohire.com` is forwarded by ImprovMX (MX and SPF records in GoDaddy) to the owner's inbox, and the legal pages publish it. Turn on 2-step verification for the mailbox that receives support mail.
17. **Monitoring.** Create the log alert, the uptime check and (if not done in step 12) the Razorpay email alerts, exactly as in RUNBOOK "Monitoring and alerts".
18. **Go-live smoke test** (below) on `https://seriohire.com`.
19. **Search Console and announce.** Add the domain (DNS TXT method) and submit `https://seriohire.com/sitemap.xml`.

No counter backfill is needed in production: the database starts empty.

## Go-live smoke test
Results go in `docs/sdlc/reviews/` as a release note by the release-engineer. Use normal accounts, not an owner email (owner posts are free and would hide credit bugs).
1. `https://www.seriohire.com` redirects to `https://seriohire.com`; padlock valid; `/robots.txt`, `/sitemap.xml`, `/jobs` load.
2. Email-link sign-in in a fresh browser profile: the mail arrives and signs you in. A new member gets exactly 2 welcome credits, once.
3. Scam screen: a job saying "registration fee Rs 500 required" is rejected and no credit is charged. A normal job posts, costs 1 credit and appears on `/jobs`.
4. Real payment: buy the 1-credit pack. Credits appear once, history shows Paid, Razorpay shows the webhook delivered with 200.
5. Refund: before spending that credit, refund the payment in Razorpay. History shows the refund, the balance drops by 1, the account is not blocked. (Fees make this test cost a little.)
6. Apply from a second account with a small PDF resume. The poster can open the resume (step 11) and a status change shows to the applicant.
7. Report-to-hide: three accounts report one test job; it leaves the list and its page returns 410 (a cached copy can last up to 1 hour).
8. Accessibility: keyboard only through home, sign-in, post and wallet; 200% zoom on one page; axe extension on 3 pages with zero violations.
9. Functions logs show no `UNMATCHED PAYMENT`, `PAYMENT NOT CREDITED` or `REVERSAL FAILED`.
10. Clean up: close or delete test jobs. Test posts and offers stay in the public counters, which never go down by themselves; decide whether to reset `stats/public` in the console to 0 before announcing. Remove test accounts by signing in as each and calling `deleteMyData` (RUNBOOK, data deletion).

## Rollback
Same steps as RUNBOOK "Rollback", repeated here for launch day.
- **Site (bad UI):** Firebase console > Hosting > Release history > previous release > Rollback. Then revert the PR on `main`, or the next deploy publishes the bad build again.
- **Functions:** revert the PR on `main` (with its review records), run "Set secrets and deploy functions (production)" with deploy = `true`. Faster for one function: Cloud Run > the function > Revisions > send 100% traffic to the previous revision.
- **Rules:** revert on `main`, run "Deploy production" with `only` = `firestore,storage`.
- **Money emergency:** Razorpay > Webhooks > disable the webhook; to stop sales, deactivate or regenerate the Live API key. Reconcile afterwards (RUNBOOK).
- **Hard stop (data untouched):** remove the custom domain in Hosting, or run `firebase hosting:disable --project seriohire` from a computer signed in as the owner. The `web.app` address stays up if you only remove the domain.
- **Data loss:** there are no scheduled backups (ADR 0001). Payments can be rebuilt from Razorpay; users and jobs cannot.

## Still to confirm during the steps
- The exact role list of the staging deploy account.
- Whether the GitHub plan allows required reviewers on the `production` environment.
- GoDaddy email forwarding price; Razorpay activation time and what it asks to see on the site.

