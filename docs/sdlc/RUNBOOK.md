# Runbook

First-time production setup and the go-live smoke test: `docs/sdlc/PRODUCTION.md`. This file is for running the site afterwards. Never write secrets, member names, emails or account ids into this file, a PR or chat.

## Quick checks
- Payment issue: check the Razorpay dashboard and the `payments` collection; the webhook is idempotent, safe to replay.
- Cost alert fired: check Firestore reads and Hosting transfer first; check for abuse of search.
- Budget alerts: Rs 1,000, 3,000 and 5,000 per month on the billing account, plus one budget filtered to production. Alerts send email; the account budget also drives the spend pause below.
- "The site says Paused": see "Spend pause" below.

## Release (R22)
Staging first, smoke test, then production. Both deploys are manual GitHub Actions run from `main`; nothing deploys on merge.

| Environment | Functions and secrets | Rules, indexes, storage rules, site |
|---|---|---|
| staging | "Set secrets and deploy functions (staging)" | "Deploy staging" |
| production | "Set secrets and deploy functions (production)" | "Deploy production" |

- Production runs need confirm = `PRODUCTION` and the environment reviewer's approval. `only` takes a list such as `firestore,storage,hosting`; do not put `functions` there, use the secrets workflow.
- When a change touches both functions and the client, deploy functions first, then the site and rules (R23 below is an example).
- By hand, if ever needed: render first (`node scripts/render-firebase-config.mjs production`) and pass `--config firebase.production.json`. Never deploy production with the template `firebase.json`. The workflows also write `config.local.js` and the functions env file, so prefer them.
- Each secrets-workflow run adds a new version of every secret it sets, and active versions are billed. After a good deploy, destroy versions older than the previous one (Google Cloud console > Secret Manager). Keep the previous one: a rolled-back function revision may still read it.
- Rotating a secret: change it in the GitHub environment, run the secrets workflow with deploy = `true`. For the webhook secret, change it in Razorpay at the same time.

## Rollback
- Site: Firebase console > Hosting > Release history > previous release > Rollback. Then revert the PR on `main`.
- Functions: revert on `main`, run the secrets workflow with deploy = `true`. Faster for one function: Cloud Run > the function > Revisions > 100% traffic to the previous revision (the next deploy replaces it).
- Rules: revert on `main`, run the deploy workflow with `only` = `firestore,storage`.
- Money emergency: disable the webhook in Razorpay; to stop sales, deactivate or regenerate the API key. Razorpay retries failed deliveries for a limited time only, so afterwards compare captured payments in Razorpay with the `payments` collection and handle gaps as unmatched payments.
- Sign-in abuse or SMS spend: turn off that provider in Authentication > Sign-in method.
- Hard stop: remove the custom domain, or `firebase hosting:disable --project <id>`.
- No scheduled Firestore backups exist (ADR 0001).

## Webhook URL (R22)
- Handler: the `razorpayWebhook` function (region `asia-south1`). It is not routed through Hosting, so it is NOT on `seriohire.com`.
- Get the URL from Firebase console > Functions, or from the deploy log of the secrets workflow. It is a long `run.app` (or `cloudfunctions.net`) address; copy it, do not build it by hand. It stays the same across redeploys. It changes if the function is renamed, moved to another region or the project changes, and then Razorpay must be updated.
- Staging uses the staging project's URL in Razorpay Test mode with its own secret; production uses Live mode. Never cross them.
- Events: `payment.captured`, `refund.processed`, `payment.dispute.created`, `payment.dispute.lost`.
- Health check with no secret: a browser visit answers `POST only` (405). A delivery answered `bad signature` (400) means the secret in Razorpay and in the project differ.

## Monitoring and alerts
- One log-based alert in each live project (Logging > Logs Explorer > run the query > Create alert), email to the owner:

  ```
  resource.type="cloud_run_revision"
  ("UNMATCHED PAYMENT" OR "PAYMENT NOT CREDITED" OR "REVERSAL FAILED" OR "REVERSAL BEFORE CAPTURE" OR "USER BLOCKED" OR "REFUND FAILED" OR "PURGE FAILED" OR "SPEND PAUSE" OR "SPEND BUDGET IGNORED" OR "SPEND OVERRIDE")
  ```

  Add the `PASSKEY` lines below when passkeys are on. Use one policy, not one per message: alert policies are billed per metric reference.
- Uptime check (Monitoring > Uptime checks) on `https://seriohire.com/robots.txt` every 5 minutes (static, so it does not run a function), email on failure.
- Razorpay: email alerts for failed webhooks.
- Weekly in the first month: Billing reports, Firestore usage, Authentication usage, the `welcomeDaily` count (cap 200 a day) for farmed accounts.
- After the first night: check the logs of `purgeExpiredApplications`, `cleanOrphanFiles` and `refundUnanswered` (paused).

## Spend pause (R27, ADR 0005)
At Rs 5,000 of cost in a month, new posts, applications, invitations, imports, payment orders and AI calls stop. Pages stay readable; the payment webhook, refunds and account deletion keep working. It is not a hard cap: billing data lags, so the bill can pass the limit.

### First deploy (each project, before running the secrets workflow)
1. Google Cloud console > select the project > APIs and services > enable **Cloud Pub/Sub API** (it may already be on).
2. The deploy creates the topic `seriohire-budget`, so the deploy service account (`github-deployer` or the staging deployer) needs to create topics. The roles the workflows ask for (Secret Manager Admin, Cloud Functions Admin, Service Account User) are not enough. IAM and admin > IAM > that account > add **Pub/Sub Editor**. You may remove it after the first successful deploy.
3. A project that has never had an event-triggered function also needs Project IAM Admin for that one deploy (PRODUCTION.md steps 7 and 14). A project that already runs `stampJobClosed` does not.
4. Run "Set secrets and deploy functions", then deploy rules and the site.

### Connect the budget (once, on the billing account that pays for the projects)
Do this after the projects have moved to the new billing account and after the first deploy. A budget does not move between billing accounts: make it on the new one. The billing account currency must be INR, or every message is ignored. You need Billing Account Administrator (or Costs Manager) on the account and Owner on the project.
1. console.cloud.google.com > Billing > choose the **new** billing account > **Budgets and alerts** > **Create budget**.
2. Name `SerioHire spend pause`. Time range **Monthly** (no other range works). Projects: **all** (so staging cost counts too). Services: all. Leave the savings and credits boxes as they are, so the figure is what you pay.
3. Amount: **Specified amount**, Rs 5,000. The pause uses `SPEND_LIMIT_INR`, not this amount; keep them equal.
4. Actions: thresholds 20%, 60% and 100% of actual cost, email alerts on.
5. In the same section tick **Connect a Pub/Sub topic to this budget** > project `seriohire` > topic `projects/seriohire/topics/seriohire-budget` > **Finish / Save**. The console lets Google's budget service publish to the topic; accept if it asks.
6. Connect only this one budget to the topic. Other budgets (such as one filtered to a project) stay email only.
7. Check, within a day: Firebase console (`seriohire`) > Firestore > `spendState/current` exists with this month and a `cost`. If not, look for `SPEND BUDGET IGNORED` in the logs of `spendBudgetAlert` and recheck step 5.

Check again after any billing change, and now and then: `updatedAt` in `spendState/current` should be less than a day old. If it is not, the limit is not being enforced.

### Test (staging only)
Google Cloud console (staging project) > Pub/Sub > Topics > `seriohire-budget` > Messages > **Publish message**, with the first day of this month:
`{"costAmount":6000,"costIntervalStart":"YYYY-MM-01T08:00:00Z","currencyCode":"INR"}`
The site should show "Paused for now" on Post job (allow a minute). Then delete the document `spendState/current` to reset. Do not publish test messages in production.

### Pause or resume by hand
Firebase console > Firestore > collection `spendState` > document `current` (create both if missing).
- Force a pause: add field `override`, type string, value `pause`. It stays until you delete the field.
- Resume although the limit was reached: set `override` to `resume`. It lasts for the rest of that month; costs keep rising, so watch Billing reports.
- Back to automatic: delete the `override` field.

The functions obey at once; the message on the site follows within a minute or so. Do not edit `siteStatus/public`: it is a copy and is overwritten.

To change the limit: edit `SPEND_LIMIT_INR` in `firebase/functions/env/<environment>.env` (small PR), run the secrets workflow with deploy = `true`; it applies from the next budget message.

Only costs on the billing account with this budget are counted. A key or project billed elsewhere is not covered.

## Public counters: deploy order and one-time backfill (R23)
Needed only where data existed before R23 (staging). A new production database needs no backfill.

The home page cards show `stats/public` (`jobsPosted`, `applicants`; `offersMade` is counted but not shown). Deploy in this order:
1. Functions only (adds `setApplicationStatus`, `backfillPublicStats`, and the counter increment in `createJob`). Write down the time this finished (the cutoff, in ms: `date +%s%3N`).
2. Then rules and the web client TOGETHER. Before this step the old client still writes statuses directly (those offers are picked up by the backfill); after it the browser cannot write applications. Do not deploy the rules without the new client or status changes stop working.
3. Run the backfill ONCE, signed in as an owner (an email in `OWNER_EMAILS`, verified). In the live site's browser console after signing in, with the cutoff from step 1:
   `const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-functions.js'); const f = httpsCallable(getFunctions(undefined, 'asia-south1'), 'backfillPublicStats'); (await f({ cutoffMs: <cutoff>, dryRun: true })).data`
   Check the numbers (`jobs` = jobs created before the cutoff, `offers` = offered applications not yet counted, `applicants` = people with an application who are not yet counted), then run it again with `dryRun: false`. Running it twice is safe: the jobs step is guarded by the `statsMeta/backfill` marker each offer by its `offerCounted` flag and each person by their `applicantCounted` flag. Offers that were set away from Offered before the deploy cannot be recovered, so the starting Offers number is a lower bound.
4. Reload the home page: the cards show the numbers (or the "We have just opened" line when both are 0).

Adding Applicants where the backfill already ran (staging): deploy functions, then the site, then run step 3 once more (any past `cutoffMs`; dry run first). The marker keeps `jobs` from being added again; only people not yet flagged are counted. People whose applications were already purged or deleted cannot be recovered, so the starting number is a lower bound.

Counters never decrease. If the document is deleted by mistake: delete `statsMeta/backfill`, then run the backfill again with a new cutoff (offers return as a lower bound; jobs are recounted from the job documents). Applicants cannot be rebuilt this way, because flagged users are skipped: set `applicants` by hand to the number of user records with `applicantCounted` true. Rollback of the client or rules does not lose counts. Roll the client and the rules back together: the old client writes application statuses directly, which the new rules deny, and the new client calls `setApplicationStatus`, which only exists after the functions deploy. Set the backfill `cutoffMs` to the time the functions deploy finished, otherwise jobs posted after the deploy are counted twice.

## Unmatched payments (paid but no credits)
Webhook logs `UNMATCHED PAYMENT <id>` and writes `payments/{id}` with `status: 'unmatched'` and a reason. Check the payment in the Razorpay dashboard. If it is genuine, add credits in one Admin-SDK transaction: set `payments/{id}` (uid, credits, amount, currency, at; remove `status`), add a `ledger` row `{uid, delta, reason:'purchase', paymentId}` and increment `users/{uid}.credits`. If not, refund it in Razorpay (the refund webhook is a no-op for unmatched payments).

## Before refunding: check the balance
A refund made in Razorpay takes credits back automatically. If the member holds fewer credits than are taken back, the balance goes negative and the account is blocked. So check first:
1. In Firestore open `payments/{paymentId}`: note `uid`, `credits`, `amount` (in paise) and `reversedCredits` (0 if absent). Open `users/{uid}` and note `credits`.
2. Credits the refund will take back: for a full refund, `credits - reversedCredits`. For a partial refund, `credits x refund amount / amount`, rounded UP, and never more than `credits - reversedCredits`.
3. Refund only if that number is not more than the member's balance. The largest partial amount that cannot block them is `balance x amount / credits`, rounded down to a whole paisa. Example: the 5-credit pack (Rs 45) with 3 credits left: at most Rs 27.
4. Apply the policy on the refunds page (unused purchased credits, within 7 days, on request; free credits are not refundable). The balance mixes free and purchased credits and the policy does not say which are used first (open item L1 in `reviews/r22-legal-security.md`), so that is the owner's call. The check above is only the technical limit.
5. Afterwards confirm the webhook delivery (200), the `payment-refund` ledger row and that `blocked` was not set. The member can spend credits between your check and the webhook.

No credits are taken back for a payment that is `unmatched` or already anonymised (`uid: 'deleted'`).

## Refund or dispute
Razorpay events `refund.processed`, `payment.dispute.created` and `payment.dispute.lost` take back the credits the purchase granted (proportional for partial amounts), write a negative ledger row `payment-refund`/`payment-dispute` and a `refunds/{id}` record. The total taken back for one purchase never exceeds the credits it granted, so created-then-lost does not double count. If the balance goes below zero the user gets `blocked: true` and cannot spend (`ACCOUNT_BLOCKED`). To unblock after the debt is settled: add the credits via a ledger row, then set `blocked: false` in the console. Search logs for `USER BLOCKED` and `REVERSAL`.

## Disputes won or closed (manual)
`payment.dispute.created` and `lost` take credits back automatically. `won` and `closed` are NOT automated: if a dispute is won, check the `refunds/{id}` and `ledger` rows, add the credits back by hand through the Firebase console with a ledger row (`reason: dispute-won`), and clear `blocked` on the user if set. Users who are `blocked` cannot spend credits or delete their data until support clears them.

## A member asks for their data to be deleted
**There is no safe way to run `deleteMyData` for another person.** It is a callable that acts only on the account that calls it (`req.auth.uid`), takes no user id, and no screen in the site calls it. Do not sign in as the member (no custom tokens, no sign-in links sent to yourself), and do not ask them to paste code into their browser console. A "Delete my account" control or an owner-only function would be a code change with its own reviews.

Until then, an owner does it by hand in the Firebase console. The steps below follow what `deleteMyData` does; they are manual and not covered by tests, so tick each one.

Before you start:
1. Confirm the request really comes from the account holder: reply to the sign-in email shown in Authentication > Users and wait for the answer from that address.
2. Copy the User UID from that screen. `<uid>` below.
3. Open `users/<uid>`. If `blocked` is true, stop and settle the refund or dispute first (the function refuses too).
4. Settle money first. If a refund is due, refund it ("Before refunding" above) and wait for the webhook. After step 6, a refund or dispute no longer takes credits back, and the remaining balance is gone. Also look for a payment still in progress: if one is captured after step 6 it cannot be credited (`PAYMENT NOT CREDITED`) and must be refunded in Razorpay.
5. In Authentication > Users, disable the account so nothing new is created. An open session can still work for up to an hour, so wait an hour before step 6.

Delete and anonymise (filter each collection in the Firestore console by the field shown):

6. `applications` where `applicant` = `<uid>`: delete the file named in `resumePath` from Storage, then delete the document. (Every resume of this member is under `resumes/<uid>/`.)
7. `passkeys` where `uid` = `<uid>`: delete. Delete `passkeyUsers/<uid>` if it exists.
8. `talent` where `owner` = `<uid>`: delete. `invites` where `talentOwner` = `<uid>`: delete. Delete `notices/<uid>` and `emailQueue/<uid>` if they exist (R28).
9. `ledger`, `payments` and `orders` where `uid` = `<uid>`: change `uid` to the text `deleted`. Do not delete these rows.
10. `users/<uid>`: set `deleted` = true (boolean), `deletedAt` = current time in ms (number), `name` = empty text, `credits` = 0 (number). Keep the document.
11. Authentication > Users: delete the account.
12. Reply to the member with what was deleted and what is kept. Note the request and completion dates in your private support mail, not in git.

What stays, here and after `deleteMyData` (tell the member; open item M1 in `reviews/r22-legal-security.md`):
- their job posts, with the display name and account id, and the job description files (publicly readable);
- invitations they sent, applications other people sent to their jobs, and their id in a job's `reporters` list;
- `users/<uid>` as a deleted marker, `refunds` records and `searchUsage` rows that carry the id, and payment records (anonymised);
- `welcomeClaims`: a one-way hash of the email or phone, kept so the welcome credits cannot be claimed twice;
- Razorpay's own records and Google's logs, under their terms.

If the member also asks for their posts to go (this is beyond what the function does): on each of their `jobs`, set `open` = false, set `ownerName` to `Member`, delete the file named in `jdPath` and set `jdPath` to null. A cached job page can last up to an hour.

Your own test accounts only: sign in as that account and run in the site's browser console
`const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-functions.js'); (await httpsCallable(getFunctions(undefined, 'asia-south1'), 'deleteMyData')()).data`

## Retention and cleanup (run manually)
Scheduled daily: `refundUnanswered` (14 days; PAUSED, it exits at once while `AUTO_REFUND` is false), `purgeExpiredApplications` (90 days after the earlier of expiry and `closedAt`), `cleanOrphanFiles` (files over 2 days old not referenced). Run one now from Cloud Scheduler (Force run) or `gcloud scheduler jobs run firebase-schedule-<functionName>-<region>`. Each handles up to 500 items per run; run again for a backlog. Logs print counts. Expired job posts and their job description files are not deleted automatically.

## Turning on Google or phone sign-in (each Firebase project)
Launch default is email link only. The Google and phone code is still in the app behind one flag: `SIGNIN_METHODS` in `public/js/config.js` (allowed: `'email'`, `'google'`, `'phone'`). To bring a method back: enable its provider in the Firebase console (prerequisites below), test it on staging, then add it to the list, e.g. `['email', 'google', 'phone']`, and deploy. No CSP change is needed (firebase.json already allows the Google and reCAPTCHA hosts); reCAPTCHA is only loaded when a phone code is requested.

Before turning on phone sign-in:
Phone codes cost money per SMS, and the app's India-only check is only a first filter (the Firebase API can be called directly). In the Firebase console, BEFORE enabling the Phone provider:
1. Authentication > Settings > SMS region policy: allow only India (IN).
2. Turn on SMS toll-fraud protection / reCAPTCHA enforcement for phone auth.
3. Set a low daily SMS quota and a Google Cloud billing budget alert.
4. Production: `firebase.json` is a template. `scripts/render-firebase-config.mjs <env>` writes `firebase.<env>.json` with that project's own auth hosts in `frame-src`; deploy with `--config firebase.<env>.json` (the workflows do this) or the Google popup breaks.

## Turning on passkey sign-in (R25, ADR 0003; each Firebase project, staging first)
Default is OFF in both places: the web list `SIGNIN_METHODS` is `['email']` and the server flag `PASSKEY_ENABLED` is false. Passkeys add no cost beyond a few Firestore operations and a function call per sign-in.

One-time setup per project (no secrets are involved):
1. Enable the IAM Credentials API: Google Cloud console > APIs and services > Library > "IAM Service Account Credentials API" > Enable (or `gcloud services enable iamcredentials.googleapis.com --project <id>`). `createCustomToken` signs through it.
2. Let the functions runtime service account sign tokens as itself. Find the service account the functions run as (Cloud Run > a passkey function > Security; usually `<project number>-compute@developer.gserviceaccount.com`). IAM and admin > Service accounts > that account > Permissions > Grant access: principal = the same service account, role = Service Account Token Creator. This is a grant on that one account, not project wide, and the deploy account does not need it. Without it a correct passkey ends in the generic error and a log line `PASSKEY MINT FAILED`. (In production this is already done by PRODUCTION.md step 11.)
3. Firestore TTL policies (hygiene only; expiry is also checked in code). Firestore > Time-to-live > Create policy: collection group `passkeyChallenges`, field `expiresAt`; and collection group `passkeyUsage`, field `expiresAt`. (Or `gcloud firestore fields ttls update expiresAt --collection-group=passkeyChallenges --enable-ttl --project <id>`, same for `passkeyUsage`.) The deploy tooling does not set these.
4. Per-environment server settings (non-secret). `firebase/functions/env/<environment>.env` holds `PASSKEY_RP_ID`, `PASSKEY_ORIGIN`, `PASSKEY_ENABLED` and `SITE_URL`; each deploy workflow copies it to the gitignored `firebase/functions/.env.<project id>`. Both staging and production ship `PASSKEY_ENABLED=false` (passkeys parked by the owner, 2026-12-11). To run the go/no-go check below, set it to `true` in an uncommitted copy of the staging file; flip production (in a small PR) only after that check passes. Staging is `seriohire-staging.web.app`; production is `seriohire.com`. Never copy `local.env` (localhost) into a deployed project; a unit test checks the templates do not mix hosts. Then run the secrets workflow to deploy functions.
5. Web side, staging: set the GitHub `staging` environment variable `SIGNIN_METHODS` to `["email","passkey"]` (Settings > Environments > staging > Variables). The staging deploy then appends `SIGNIN_METHODS` and `PASSKEY_ORIGIN` to the gitignored `public/js/config.local.js`. Production: `deploy-production.yml` does not read that variable, so turning passkeys on there needs a workflow change (its own PR and reviews) plus the privacy text from ADR 0003. Neither value is a secret. The passkey UI also stays hidden on any other host.
6. Add `PASSKEY CLONE SUSPECTED`, `PASSKEY MINT FAILED` and `PASSKEY DAILY CAP` to the log alert (Monitoring and alerts above).

GO / NO-GO check on staging before anything else (ADR 0003 section 15, item 1). The whole design assumes the ID token that Firebase issues after `signInWithCustomToken` for an existing user carries that user's `email` and `email_verified: true`. Check with a real email-link account:
1. Sign in by email link, note the credits. Add a passkey on `#/security`. Sign out.
2. Sign in with "Use passkey". In the browser console decode the ID token (`(await firebase auth currentUser.getIdTokenResult()).claims`) or temporarily log `req.auth.token` keys in a throwaway function; confirm `email`, `email_verified: true` and `passkey: true` are present.
3. Call `ownerCheck` as an owner email account after a passkey sign-in: it must return `owner: true`. Check credits did not change and there is no second welcome ledger row (`ledger/welcome_<uid>` stays single).
4. If `email` or `email_verified` is missing: STOP. Do not enable. Use the ADR contingency: a small helper used by `ownerOf` and `claimWelcomeCredits` that, when `token.passkey === true` and the claim is missing, reads `admin.auth().getUser(uid)` once and uses `{ email, email_verified: emailVerified }`. Do not set `email` or `email_verified` as developer claims. Failure today is closed (no free posts, no gift, an owner would pay).
5. Also confirm on staging: the real client address header (the passkey rate limit uses the LAST `x-forwarded-for` entry; check it is the caller and not a Google address, otherwise all members share one limit), and test on a real phone and a laptop (Touch ID or Windows Hello, a synced passkey, a phone by QR code), the autofill suggestion in Chrome and Safari, and an in-app browser (it should simply hide the passkey button).

Turning it off again: set `PASSKEY_ENABLED=false` in the env file and redeploy functions (callables refuse at once), and remove `'passkey'` from `SIGNIN_METHODS` in the deployed config. Passkey records stay in Firestore and work again when turned back on. Account deletion removes a member's passkeys.

## Update emails (R28, ADR 0006)
**State: the "new" counts are on; email is off in staging and production.**

| Switch (`firebase/functions/env/<environment>.env`) | Default | Means |
|---|---|---|
| `UPDATE_EMAIL_ENABLED` | false | updates are queued and sent once a day. Off: nothing is queued or sent |
| `UPDATE_EMAIL_ANYONE` | false | false: only `OWNER_EMAILS` addresses get them. True in production only |

Deploying R28 (switches off): run the secrets workflow (functions) first, then the deploy workflow for rules and site together. The secrets workflow moves the `refundUnanswered` schedule to 09:00 India time; that task also sends the update emails.

Turn email on in staging:
1. Check the sending domain `notify.seriohire.com` is verified in Resend with open and click tracking OFF (steps 1 and 2 under Owner import).
2. In the GitHub `staging` environment check the secrets `RESEND_API_KEY`, `OWNER_EMAILS` and `IMPORT_HASH_KEY`. The last one signs the stop link: a long random value, at least 32 characters (command under Owner import). Empty means nothing is ever sent.
3. In a small PR set `UPDATE_EMAIL_ENABLED=true` in `firebase/functions/env/staging.env` (leave `UPDATE_EMAIL_ANYONE=false`) and change the matching expectation in `tests/unit/updates.test.mjs`.
4. Run "Set secrets and deploy functions (staging)" with deploy = `true`.
5. Test: sign in with an owner address and post a job; from a second account apply to it. Do this after step 4: only updates made while the switch is on are queued. Do not open My jobs before the next step, or there is nothing new to send.
6. Google Cloud console > Cloud Scheduler > `firebase-schedule-refundUnanswered-asia-south1` > Force run. The log says `update emails sent 1`.
7. Check the email at the owner address (SPF, DKIM and DMARC pass), open the stop link signed out, press "Stop emails", then turn it back on at `#/emails`. A second Force run the same day sends nothing to that person.

Production: only after staging passes, set both switches true in `production.env` by the same steps. Checklist for production: (1) `RESEND_API_KEY`, `OWNER_EMAILS` and a real `IMPORT_HASH_KEY` (32+ characters) are set in the GitHub `production` environment; (2) in the same PR, change the matching expectation in `tests/unit/updates.test.mjs` for `production.env`; (3) run the production secrets workflow with deploy = `true`; (4) repeat the test in steps 5 to 7 with an owner address before opening it to everyone with `UPDATE_EMAIL_ANYONE=true`.

Running it:
- Add `UPDATE EMAIL FAILED` to the log alert.
- Weekly: bounces and complaints in the Resend dashboard (complaints under 0.08%, bounces under 4%).
- The code counts per project (`mailBudget/shared`: 95 a day, 2,900 in 31 days), but the Resend free quota is per account, shared by staging and production.
- Turn off in a hurry: set `UPDATE_EMAIL_ENABLED=false` and redeploy functions, or revoke the key in Resend. Stop links keep working.

## Owner import (R26, ADR 0004)
**State: publish, notice, removal, claim (parts 1 and 3) and the 10-day return (part 4) are built; AI fill is a separate change. All switches are off in staging and production. Keep them off in production until the staging checks below pass, the legal advice named in ADR 0004 is in, and the production go-live steps below are done.** A held application is delivered when the person claims, returned and its resume deleted 10 days after it was made, or returned at once if the post is removed, closed or hidden by reports.

Switches (non-secret, `firebase/functions/env/<environment>.env`; change in a small PR, then run the secrets workflow with deploy = `true`):

| Switch | Default | Means |
|---|---|---|
| `OWNER_IMPORT_ENABLED` | false | publish and resend work, and an owner sees "Add post" on the home page |
| `IMPORT_EMAIL_ENABLED` | false | kill switch for all import email; with it off nothing can be published |
| `IMPORT_EMAIL_ANYONE` | false | false: email goes only to `OWNER_EMAILS` addresses. Set true in production only |

Removal links, "Stop emailing me", removal by the owner and the daily cleanup work whatever the switches say.

Secrets (GitHub > Settings > Environments > staging or production > Secrets; the secrets workflow copies them to Firebase). When empty, the workflow stores `unset-placeholder`, so deploys do not fail and import is refused:
- `RESEND_API_KEY`: a Resend key with sending access only, one per environment.
- `IMPORT_HASH_KEY`: a long random value, at least 32 characters, different per environment. Make one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` and paste it straight into GitHub. **Do not rotate or delete it**: stop-email records and limits are keyed with it, and remove links already sent would stop matching new records. Emptying it in GitHub replaces it with the placeholder on the next run.

The first functions deploy that includes owner import must go through the secrets workflow (it creates the two secrets). Deploy functions before the site, so the new screens have their functions.

Before the first send in any environment:
1. In Resend, add the sending domain `notify.seriohire.com` and keep open and click tracking off.
2. At GoDaddy add the DKIM TXT and the two CNAMEs Resend shows (ADR 0004, "DNS"). Leave the root MX, SPF and DMARC records as they are.
3. Staging: by owner decision 2026-12-11, for the import test, `firebase/functions/env/staging.env` now has `OWNER_IMPORT_ENABLED`, `IMPORT_EMAIL_ENABLED` and `IMPORT_AI_ENABLED` set to `true`; `IMPORT_EMAIL_ANYONE` and `IMPORT_AI_PEOPLE_ENABLED` stay `false`. Production and local stay `false` for every import switch (a unit test enforces it, and the production assertion must never weaken). Passkeys are off in both staging and production (`PASSKEY_ENABLED=false`). Set `OWNER_EMAILS`, deploy functions, then the site and rules, and the staging deploy carries the switches with it. Publish to your own second address. Check it arrives at Gmail and Outlook with SPF, DKIM and DMARC pass, and that the remove link works.
4. "Add post" shows on the owner's home page after the next page load.

Running it:
- Weekly: check the Resend dashboard for bounces and complaints; use "Mark bounced" on that post. A request to the support address to take a post down: use "Remove", and tick "They asked for no more email" if they did.
- "Not live" in the list means the email was not accepted; use "Send again" (1 notice per address a day). It is removed after 7 days.
- Add `IMPORT HOUSEKEEPING FAILED` to the log alert. The daily task (inside `cleanOrphanFiles`) finishes interrupted removals, drops stale pending posts, deletes addresses after 90 days and records 12 months after the post ends.
- Turn off in a hurry: set `IMPORT_EMAIL_ENABLED=false` and redeploy functions, or revoke the key in Resend.
- If Resend is dropped, delete both CNAMEs and the DKIM record.
- Deleting by hand an account that added posts: first remove every "Not live" and "Live" post on `#/import`.
- "Show more" under Added posts pages through older posts (50 at a time), so a take-down request for an old post can always be reached.

### Claim, activity email and the 10-day return (parts 3 and 4)
What runs, and what to check on staging with a second Google or email account that owns the address you published to:
1. **Claim.** Sign in with the address. A note "SerioHire added a post for your email address" shows at the top of every screen and `#/claim` lists the post. Nothing moves until "This is mine" is pressed; then the post is in My jobs (or My posts) and held applications appear with resumes. "Not mine" asks again, removes the post, returns held credits and suppresses the address. Claim, "Not mine", the stop link and the 10-day return work whatever the switches say and during a spend pause. Claim needs only `IMPORT_HASH_KEY`. It is refused after the 90-day window and for a deleted or blocked account.
2. **Activity email.** Each new held application or invitation can send one plain-text mail to the address (functions `notifyImportApplication` and `notifyImportInvite`): at most 1 a day and 5 in all for a post, 50 a day in all, 90 a day with the live notices, and each takes one slot from the shared mail budget (`mailBudget/shared`, also used by R28 updates). It needs `IMPORT_EMAIL_ENABLED` and the two secrets, and goes only to `OWNER_EMAILS` unless `IMPORT_EMAIL_ANYONE` is true. Its failure never affects applying or inviting. The first deploy of these two Firestore triggers needs the Eventarc API on the project and takes a few minutes to become active.
3. **10-day return.** The daily task (inside `cleanOrphanFiles`; no new Scheduler job) returns the credit once (ledger row `unclaimed_<applicationId>`), deletes the resume and note, and keeps the bare record. To test on staging, apply to an added job, then in the Firestore console move that application's `refundDueAt` into the past and run `cleanOrphanFiles` from the Cloud Scheduler page (or wait a day). A failed file delete leaves the date in place and is retried the next day. A job that is closed, hidden by reports or removed returns its held applications within seconds (trigger `stampJobClosed`).
4. **Alerts.** Add `IMPORT MOVE FAILED` and `HELD REFUND FAILED` to the log alert beside `IMPORT HOUSEKEEPING FAILED`. A claim whose move failed is finished by the next sign-in check and by the daily task (`movePending` on `imports/<id>`).
5. **Production go-live**, after staging passes and legal advice is in: switch on `OWNER_IMPORT_ENABLED` and `IMPORT_EMAIL_ENABLED` first (`IMPORT_EMAIL_ANYONE` stays false for the first imports, which go to your own addresses), publish one post to a second address, claim it, apply from another account and check the credit and resume rules above, then set `IMPORT_EMAIL_ANYONE=true` in a separate small change.

Notes: imports made before this change (staging test data) cannot be claimed (they have no claim hash); remove them from `#/import`. The stop-email hash now drops a `+tag` on every domain, so stop records and limits made earlier for non-Gmail `+tag` addresses do not match.

### AI fill (R26 part 2: paste or upload a job post)
**Owner decision: at launch import is for job posts only.** Reading a resume (the people path) has its own switch and stays off in production until legal advice arrives.

| Switch | Default | Means |
|---|---|---|
| `IMPORT_AI_ENABLED` | false | the owner sees "Fill it from a document" on the job post form (needs `OWNER_IMPORT_ENABLED` too) |
| `IMPORT_AI_PEOPLE_ENABLED` | false | shows the people path on `#/import` and lets AI read a resume for a skills post. **Leave false in production until legal advice arrives** |

Secret `GEMINI_IMPORT_API_KEY` (already in the GitHub staging and production environments): the workflow stores `unset-placeholder` when empty, and AI fill then says "not set up" and the form works by hand. It must be a key from a Google Cloud project with **active billing** (paid tier). Google's terms (checked 2026-12-08) say unpaid use may be used to improve products and read by reviewers; paid use is not. The code cannot tell the tier, so check it yourself.

Turn it on in staging:
1. Confirm in Google AI Studio that the key's project is on the paid tier, restricted to the Generative Language API, with a budget alert.
2. In `staging.env` set `IMPORT_AI_ENABLED=true` (small PR), run the secrets workflow with deploy = `true`, then deploy the site.
3. On `#/import`: paste a job post, tick the box, choose how and when they agreed, press "Fill the form". Check every field filled, then publish by hand to your own address.
4. Try a PDF and a DOCX. **First real check** (checked against Google's docs on 2026-12-09: the model id, `countTokens` body, DOCX support and `thinkingLevel` MINIMAL for this model are documented, but the docs are moving to a new Interactions API and no real call has been made): the request uses `generateContent` with `responseJsonSchema` and `thinkingConfig.thinkingLevel: "MINIMAL"`. If one fails the owner sees "AI fill did not work this time" and fills by hand; report it and the fix is one line in `import-ai.js`.
5. Check the cost line in Cloud Billing after a week (about Rs 0.15 a fill).

Limits (server, transactional, failures count): 25 fills a day per owner, 50 a day for everyone. While the monthly spend pause (R27) is on, no call goes to Google and the form works by hand. Turn off: set `IMPORT_AI_ENABLED=false` and redeploy functions, or revoke the key. The pasted text and the file are never stored or logged; a record without content (who, when, how they agreed) is kept 12 months and deleted by the daily task.

## Outreach (R22, ADR 0007)
**State: built, off everywhere. Nothing is sent until ALL four switches are on, and the templates are NOT YET APPROVED (placeholder text only).**

Sender: scheduled function `sendOutreach` (weekdays 10:00 India, asia-south1), email over SMTP from the mailbox on `hire.seriohire.com`. Contacts, the sent log and the suppression list live only in Firestore (never in git, docs, CI logs or PR text).

| Switch | Where | Off means |
|---|---|---|
| `OUTREACH_ENABLED` | `firebase/functions/env/<environment>.env` (false in all three; a unit test pins it) | the function returns at once and reads nothing |
| Approved templates hash | `outreachState/main.approvedTemplatesHash`, set by the owner | empty or different from the deployed templates: nothing is sent. Any edit to `firebase/functions/outreach-templates.js` cancels approval |
| `paused` | `outreachState/main.paused` | true: nothing is sent. The sender can set it (spike, complaint, policy block, two login failures in a row); only the owner clears it |
| `dailyCap` | `outreachState/main.dailyCap` | default 10; the code ceiling is 20 a day and 200 in 31 days whatever the document says |

Secrets (names only; Firebase secrets, copied from the GitHub environment secrets by the two "Set secrets" workflows; a placeholder is stored if empty and sending is refused): `OUTREACH_SMTP_USER` (the mailbox login), `OUTREACH_SMTP_PASSWORD` (a Google app password, needs 2-step verification), and the existing `IMPORT_HASH_KEY` (keys the contact ids and the shared suppression list). Host and port are plain settings (`OUTREACH_SMTP_HOST`, `OUTREACH_SMTP_PORT`, defaults `smtp.gmail.com` and `465`, TLS only).

Owner steps, in order (staging first; production only after staging passes):
1. Create the mailbox and check SPF, DKIM and DMARC for `hire.seriohire.com`. Create the app password.
2. Put `OUTREACH_SMTP_USER` and `OUTREACH_SMTP_PASSWORD` in the GitHub environment (`staging`, later `production`) secrets, then run "Set secrets and deploy functions".
3. Staging test: use ONE recipient you control. Set `OUTREACH_ENABLED=true` in `staging.env` in a small PR (change the unit test that pins it in the same PR), deploy, then do steps 4 to 7. Production: the same, only after you have approved the real templates in chat.
4. Read the hash: call `outreachStatus` (owner sign-in) and copy `templatesHash`. Approve it ONLY after you have read the template text in the diff and said yes in chat: call `setOutreachApproval({ templatesHash })`. The function refuses a hash that is not the one deployed. Agents and the sender cannot approve.
5. Make sure `outreachState/main` has `dailyCap: 10` and `paused: false` (console write by the owner, or `setOutreachPaused({ paused: false })` and edit `dailyCap`). Raise the cap only by an owner edit, never above 20.
6. Import a batch: `importOutreachBatch({ rows: [{ email, company }] })`. At most 20 rows, one batch per 7 days, business role addresses only (info, hr, careers, jobs, contact, hello, recruitment, admin, support, office and similar), no free-mail domains, nothing already contacted or suppressed. It returns counts only.
7. Force run once from Cloud Scheduler (`firebase-schedule-sendOutreach-asia-south1`). The log says `outreach run: sent N, ...` (counts only). Check the test mailbox: the opt-out line and the unsubscribe header are there.

Every day while sending is on:
- Read the mailbox. A reply of "no", "stop" or "unsubscribe": call `markOptOut({ email })` the same day. A delayed bounce message: `markBounce({ email })`. A spam complaint: `markComplaint({ email })` (this also pauses everything). Never write to that address again.
- `outreachStatus` gives counts (queued, sent, bounced, optout, failed, unknown), paused and its reason, and the last run. Put only counts in `docs/growth/reports/outreach-YYYY-MM-DD.md`: never addresses, company names or message ids.
- Add `OUTREACH RUN FAILED` to the log alert. `unknown` means the send may have reached the mailbox; it is never resent.

Kill switch (fastest first):
1. Pause: call `setOutreachPaused({ paused: true })`, or set `outreachState/main.paused` to true in the console. Takes effect on the next claim.
2. Set `OUTREACH_ENABLED=false` in the environment file and redeploy functions, or disable the Cloud Scheduler job `firebase-schedule-sendOutreach-asia-south1`.
3. Revoke the app password in the Google account. Remove the approval by writing an empty `approvedTemplatesHash`.

To resume after a pause: find out why (`outreachStatus` shows `pausedReason`: bounce spike, complaint, policy block, smtp failures, owner), check the mailbox for Google notices, fix it, then `setOutreachPaused({ paused: false })`. That also clears the recent-bounce window. Per LOOP.md, after any complaint do not resume until the owner has said so in chat.

### Outreach: retention and limits (after the security review)
- Retention: every scheduled run first blanks the plain address and company name of contacts older than 90 days (queued and sending ones are kept). The keyed-hash id and the status stay, so nobody is contacted twice. It runs even while `OUTREACH_ENABLED` is false and logs only a count.
- Google's own daily sending limit (a reply such as 550 5.4.5) is not a bounce: the company is not suppressed, goes back in the queue, and sending stops for the rest of that day (`outreachState/main.deferredDay`); it resumes by itself the next weekday.
- A dropped connection or an error with no SMTP reply is `unknown` (the message may have been delivered) and is never resent; check the mailbox Sent folder if you need to know.

## Payment gateway: Cashfree sandbox on staging (R4, ADR 0008, PR1)
Production stays `PAYMENT_PROVIDER=none` (payments off) and `PAYMENT_ENV=live`. Staging is `razorpay` until the steps below are done, then `cashfree`. Webhooks of every provider are always deployed and always verify the signature; with a missing secret they answer 503 and credit nothing.
1. Before the first staging deploy of this change, store the sandbox keys as GitHub environment secrets named `CASHFREE_CLIENT_ID` and `CASHFREE_CLIENT_SECRET` in the staging environment (values from the Cashfree sandbox dashboard; never in chat, code, tests or docs), then run the set-secrets workflow. If they are empty the workflows store the placeholder `unset-placeholder`, so the deploy works but payments stay closed (orders refused, webhook answers 503). Production gets the same two names later, with live keys, only after Cashfree approves the account.
2. In the Cashfree dashboard (Payment Gateway, Developers, Webhooks) register the staging `cashfreeWebhook` URL (from Firebase console > Functions) with webhook version 2025-01-01 or later. The webhook signature key is the client secret.
3. Prove the signature format once: send a test webhook with Cashfree's Dev Studio tool. A 400 `bad signature` on a genuine delivery means the separator is wrong: the single constant is `SIGNATURE_SEPARATOR` in `firebase/functions/gateways/cashfree.js` (empty string now; the docs' prose shows a dot).
4. Set `PAYMENT_PROVIDER=cashfree` in `firebase/functions/env/staging.env`, deploy, buy 1 credit with the sandbox: credits must rise by exactly 1. Replaying the webhook must not add more. The Credits page shows "Test mode: no real payment is taken." while `PAYMENT_ENV=sandbox`.
5. Logs to watch: `UNMATCHED PAYMENT`, `DUPLICATE PAYMENT` (a second payment on one order: refund it by hand in the Cashfree dashboard; it credited nothing), `ORDER CREATE FAILED`, `WEBHOOK SECRETS MISSING`, `PAYMENT SECRETS MISSING`.
6. Cashfree live API calls may need a whitelisted server IP (open question 2 in ADR 0008). Cloud Functions have no fixed egress IP: if Cashfree requires one, stop and write a new ADR.
7. Putting a provider live in production is a one-line change to `production.env` plus a recorded owner approval line `# OWNER-APPROVED PAYMENT_PROVIDER=<provider> <YYYY-MM-DD>` in the same file; a unit test fails without it.
