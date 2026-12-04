# QA re-review: welcome gift and sign-in fixes (commit bae1279, branch fix/security-review-1)

Scope: `git diff main...HEAD` against R16, R17, R18. Rules tests (emulator) cannot run here; they run in CI.

## Results
- `npm run check`: pass. `npm test`: 108 of 108 pass. `npm run test:e2e`: 54 of 54 pass (desktop and 390px mobile, axe AAA clean on /signin, keyboard order test passes).

## My earlier bugs
- R16 claim not retried: FIXED (ensureUser claims whenever `welcomed !== true`; test in qa-r16-r18 passes).
- R16 existing members without the flag: FIXED (same path; server is idempotent).
- R17 owner with 0 credits pre-blocked: FIXED for posting (needCredit asks ownerCheck; server still decides).
- R18 sign-in: unchanged and passing.

## Adapted tests still mean what they should
- India-only message (store, store-firebase, qa-r16-r18, e2e use 9876543210): still assert rejection before any network call and the +91 normalisation. Good.
- ownerCheck test: verified owner true, unverified false, unauthenticated rejected, case-insensitive. Good.
- Claim needs a verified token: tests cover unverified, empty token, foreign phone, Gmail dot/plus/googlemail alias, same phone with spaces, mixed email+phone, daily cap then retry once room exists. These assert real outcomes (credits, welcomed flag, ledger), not just no-throw.
- Rules test change: only adds `welcomeClaims/c1` and `welcomeDaily/2026-01-01` to the read-and-write-denied list, matching `allow read, write: if false`. Correct and sufficient. Weakness: it only runs against a client with no auth bypass, which is the right check. No test that a client cannot set `welcomed` on create or update; the existing keys().hasOnly and affectedKeys rules do block it, but an explicit rules test would be cheap (see N3).

## Hunted cases
- Unverified email user: the callable throws failed-precondition, the client swallows it and retries each sign-in. Real sign-in methods (Google, email link, phone) all give a verified identity, so this is theoretical. Fine.
- Phone-only user (no email): gets a `p_` key and the gift. Covered by tests. A foreign number gets no key, so it fails with "Verify your email or phone number first" and is never told why; the client ignores it. Acceptable because phone UI refuses foreign numbers anyway.
- Owner with 0 credits uploading a JD or posting a talent profile: works (ownerCheck). See N1 for apply.
- Normalisation: Gmail dots, +tag and googlemail.com map to one key. Non-Gmail drops +tag only, so `a+b@corp.com` and `a@corp.com` collide. Two different people sharing a mailbox base on a plus-sensitive provider is very rare, and the cost is 2 credits missed. Accepted, note only. Phone key keeps the 91 prefix so it cannot collide with another country. An email key and a phone key never collide (e_ / p_ prefixes).
- Residual farming: one person with a Google account and a phone account on separate uids gets two gifts; custom-domain or disposable emails each get a gift, bounded by 200 a day. Accepted trade-off per R16 text ("watch the daily caps").
- `welcomed:true` when refused (already claimed): the user is told nothing and has 0 credits. Acceptable: no screen promises free credits (grep of public/ finds no welcome or free-credit copy), so nothing false is shown. Recommend a one-line notice later (N4).
- Daily-cap refusal: FIXED in bae1279. The flag is not set, so the next sign-in retries; the unit test proves refusal then success when the cap has room. Remaining gap: retry only happens on an explicit sign-in, not on session restore (N2).

## New findings (none blocking)
- N1 (Low) Owner with 0 credits who APPLIES to a job: the client pre-check now passes (ownerCheck says owner) but only posts are free for owners on the server (applyToJob calls spendCredit without owner), so the resume is uploaded and the server answers NO_CREDITS. This leaves an orphan resume file. Fix: needCredit should skip the owner check for apply, or the server should treat owners as free for apply. Pre-existing related gap: a user with 0 credits invited to a job (first 2 invited applications are free, R13) is pre-blocked by the client check.
- N2 (Low) The claim retry runs only in sign-in flows, not when an already-signed-in session is restored (init). A user whose first claim failed and who stays signed in sees 0 credits until they sign out and in. Suggest calling the claim from init when `welcomed !== true`.
- N3 (Low) Add rules tests that a client cannot create or update `welcomed` (CI-only, not written here because it cannot be run locally).
- N4 (Low, product) Users refused the gift are not told. Consider a short message on the credits screen.
- N5 (Info) package.json `check` now loops over every function file; good, it covers identity.js.

## Blocking list
None.

Verdict: PASS
