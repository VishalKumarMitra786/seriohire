# Runbook (stub, grows with releases)
- Deploy: `firebase deploy` to staging, run smoke test, then production. Rollback: redeploy the previous git tag.
- Payment issue: check Razorpay dashboard and the `payments` collection; webhook is idempotent, safe to replay.
- Cost alert fired: check Firestore reads and Hosting transfer first; check for abuse of search.
- Budget alerts: ₹2,000 and ₹5,000 per month.

## Public counters: deploy order and one-time backfill (R23)
The strip shows `stats/public` (`jobsPosted`, `offersMade`). Deploy in this order, in each environment (staging first):
1. Functions only: `firebase deploy --only functions` (adds `setApplicationStatus`, `backfillPublicStats`, and the counter increment in `createJob`). Write down the time this finished (the cutoff, in ms: `date +%s%3N`).
2. Then rules and the web client TOGETHER: `firebase deploy --only firestore:rules,hosting`. Before this step the old client still writes statuses directly (those offers are picked up by the backfill); after it the browser cannot write applications. Do not deploy the rules without the new client or status changes stop working.
3. Run the backfill ONCE, signed in as an owner (an email in `OWNER_EMAILS`, verified). In the live site's browser console after signing in, with the cutoff from step 1:
   `const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-functions.js'); const f = httpsCallable(getFunctions(undefined, 'asia-south1'), 'backfillPublicStats'); (await f({ cutoffMs: <cutoff>, dryRun: true })).data`
   Check the numbers (`jobs` = jobs created before the cutoff, `offers` = offered applications not yet counted), then run it again with `dryRun: false`. Running it twice is safe: the jobs step is guarded by the `statsMeta/backfill` marker and each offer by its `offerCounted` flag. Offers that were set away from Offered before the deploy cannot be recovered, so the starting Offers number is a lower bound.
4. Reload the site: the strip shows the numbers (or the "We have just opened" line when both are 0).
Counters never decrease. If the document is deleted by mistake: delete `statsMeta/backfill`, then run the backfill again with a new cutoff (offers return as a lower bound; jobs are recounted from the job documents). Rollback of the client or rules does not lose counts. Roll the client and the rules back together: the old client writes application statuses directly, which the new rules deny, and the new client calls `setApplicationStatus`, which only exists after the functions deploy. Set the backfill `cutoffMs` to the time the functions deploy finished, otherwise jobs posted after the deploy are counted twice.

## Unmatched payments (paid but no credits)
Webhook logs `UNMATCHED PAYMENT <id>` and writes `payments/{id}` with `status: 'unmatched'` and a reason. Check the payment in the Razorpay dashboard. If it is genuine, add credits in one Admin-SDK transaction: set `payments/{id}` (uid, credits, amount, currency, at; remove `status`), add a `ledger` row `{uid, delta, reason:'purchase', paymentId}` and increment `users/{uid}.credits`. If not, refund it in Razorpay (the refund webhook is a no-op for unmatched payments).

## Refund or dispute
Razorpay events `refund.processed`, `payment.dispute.created` and `payment.dispute.lost` take back the credits the purchase granted (proportional for partial amounts), write a negative ledger row `payment-refund`/`payment-dispute` and a `refunds/{id}` record. Each purchase can be reversed at most once in total, so created-then-lost does not double count. If the balance goes below zero the user gets `blocked: true` and cannot spend (`ACCOUNT_BLOCKED`). To unblock after the debt is settled: add the credits via a ledger row, then set `blocked: false` in the console. A dispute that is later WON is not restored automatically: add the credits back by hand with a ledger row `dispute-won`. Search logs for `USER BLOCKED` and `REVERSAL`.

## Retention and cleanup (run manually)
Scheduled daily: `refundUnanswered` (14 days; PAUSED, it exits at once while `AUTO_REFUND` is false), `purgeExpiredApplications` (90 days after the earlier of expiry and `closedAt`), `cleanOrphanFiles` (files over 2 days old not referenced). Run one now from Cloud Scheduler (Force run) or `gcloud scheduler jobs run firebase-schedule-<functionName>-<region>`. Each handles up to 500 items per run; run again for a backlog. Logs print counts. `deleteMyData` is a callable the signed-in user triggers; it removes resumes, applications and the Auth user, anonymises ledger/payments/orders (`uid: 'deleted'`) and marks `users/{uid}.deleted`. Their job posts stay until expiry.

## Disputes won or closed (manual)
`payment.dispute.created` and `lost` take credits back automatically. `won` and `closed` are NOT automated: if a dispute is won, check the `refunds/{id}` and `ledger` rows, add the credits back by hand through the Firebase console with a ledger row (`reason: dispute-won`), and clear `blocked` on the user if set. Users who are `blocked` cannot spend credits or delete their data until support clears them.

## Turning on Google or phone sign-in (each Firebase project)
Launch default is email link only. The Google and phone code is still in the app behind one flag: `SIGNIN_METHODS` in `public/js/config.js` (allowed: `'email'`, `'google'`, `'phone'`). To bring a method back: enable its provider in the Firebase console (prerequisites below), test it on staging, then add it to the list, e.g. `['email', 'google', 'phone']`, and deploy. No CSP change is needed (firebase.json already allows the Google and reCAPTCHA hosts); reCAPTCHA is only loaded when a phone code is requested.

Before turning on phone sign-in:
Phone codes cost money per SMS, and the app's India-only check is only a first filter (the Firebase API can be called directly). In the Firebase console, BEFORE enabling the Phone provider:
1. Authentication > Settings > SMS region policy: allow only India (IN).
2. Turn on SMS toll-fraud protection / reCAPTCHA enforcement for phone auth.
3. Set a low daily SMS quota and a Google Cloud billing budget alert.
4. Production: firebase.json `frame-src` is pinned to the staging hosts; add the production auth domain (`<project>.firebaseapp.com`, `<project>.web.app`) before launch or the Google popup breaks.
