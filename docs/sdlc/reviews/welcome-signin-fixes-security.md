# Security re-review: welcome credits and sign-in fixes (commit c97ac98, branch fix/security-review-1)

Scope: identity registry, claimWelcomeCredits, ownerCheck, deleteMyData, phone sign-in, CSP, secrets.
`node scripts/secret-scan.mjs --all`: 86 files clean.

## Closed from the first review
- H1 (welcome farming by re-signup, deleted accounts, plus-addressing): closed for the intended cases. Claims are keyed by sha256 of the normalised verified email and phone, held in `welcomeClaims`, which rules deny to clients. deleteMyData does not touch `welcomeClaims`, so delete-and-resign-up gets nothing.
- M1 (claim never retried): closed. ensureUser retries until `welcomed` is true.
- L3 (claim ignores blocked): closed. `life.spendBlock` is checked inside the transaction.
- Transaction correctness: all reads (user, every claim doc, day doc) come before any write. Two uids racing for the same key conflict on the claim doc (a read of a missing doc is still tracked), so one retries and sees it taken. Ledger id `welcome_<uid>` and the `welcomed` flag keep a repeat call idempotent. OK.
- ownerCheck: returns only a boolean about the caller's own verified email. The secret list is never returned, and the call needs auth. No leak. Info only: it is a 1-bit oracle for the caller's own email, which is fine.
- M2 (CSP wildcards): frame-src is pinned to the staging hosts. Google popup (accounts.google.com, firebaseapp.com auth handler) and reCAPTCHA (www.google.com, recaptcha.google.com, gstatic) are all still allowed. See L2 and L3 below.

## Open findings

### H-A (HIGH) India-only phone restriction is client-side only, so SMS pumping (old H2) is still open
- File: public/js/store-firebase.js phoneStart (regex), firebase/functions/index.js (no server check).
- Exploit: the Firebase Web API key is public. An attacker calls Identity Toolkit `accounts:sendVerificationCode` directly with any international or premium-rate number and skips the app UI and its regex. Each SMS costs real money. The cost is not bounded by the welcome cap.
- Fix (config, must be done and recorded before release):
  1. Firebase console, Authentication, Settings, SMS region policy: allowlist IN only.
  2. Enable reCAPTCHA / Identity Platform SMS toll-fraud protection and enforcement for phone auth.
  3. Set a low SMS daily quota, and add a Cloud Billing budget alert.
  4. Record the console state in docs (R18 already requires 1 and 3 but nothing shows they are done).
- Server-side defence in depth: in identity.js `identityKeys`, only count phones matching `^\+91[6-9]\d{9}$`. In claimWelcomeCredits, also reject a token whose `phone_number` is not +91. This does not stop the SMS cost, but it removes the gift incentive for abusing foreign numbers.
- Release is blocked until the console settings are confirmed.

### M-A (MEDIUM) Cap exhaustion permanently takes the gift from real users
- File: firebase/functions/index.js claimWelcomeCredits (`if (used || today >= WELCOME_PER_DAY) { tx.update(ref, { welcomed: true }) ... }`).
- Exploit: an attacker makes 200 accounts a day with distinct verified emails (a custom domain, or any disposable inbox). Every real user who signs up after that gets `welcomed:true` with 0 credits and is never retried. The gift is lost for good, not just for the day. Attacker cost is near zero, and the attacker's own credits are only worth about 200 x 2 x ₹0.5 = ₹200 of real cost.
- Fix: set `welcomed:true` only when `used` is true. On a cap refusal, return `{granted:false, reason:'daily_limit'}` without marking, so the next sign-in tomorrow retries. Optionally make the cap soft, for example require a verified phone once the day passes 100.

### M-B (MEDIUM) Disposable and custom-domain emails and Google+phone each get a separate gift
- File: firebase/functions/identity.js.
- Exploit: unlimited unique `x@owndomain.com` addresses, or disposable mailboxes, each give 2 credits. Mitigations in place: the 200/day cap, verified email only, and plus-addressing collapse (Gmail dots too). A person with one Google account and one phone account gets 2 gifts, because the keys are independent unless both are on one uid.
- Assessment: the Google+phone double gift is an accepted risk at 2 x ₹20 (about ₹1 real cost) and I agree it is acceptable. Custom-domain farming is bounded by the cap at about ₹200/day real cost. I accept that for a ₹10 product only together with the M-A fix. Otherwise the cap becomes a DoS lever.
- Cheap further hardening: a small disposable-domain blocklist, and requiring the phone key for the gift (India phone-only gift, with email users getting it after phone linking).

### L1 (LOW) Unsalted sha256 of email and phone is reversible by dictionary
- File: identity.js `hash`. Phone numbers (10 digits, India) can be brute-forced in seconds. The claims also store `uid`, which links a person to a deleted account.
- Fix: use HMAC-SHA256 with a Firebase secret (`WELCOME_PEPPER`). Document the retention as an anti-abuse legitimate interest in the privacy page.

### L2 (LOW) CSP is still wider than needed
- File: firebase.json. connect-src has `https://*.googleapis.com`, `*.cloudfunctions.net`, `*.run.app`, `*.firebaseio.com` (all needed by the Firebase SDK, but wildcards). `frame-src` hard-codes the staging project, so **production must get its own hosts** or the auth popup and handler iframe will break. `script-src https://apis.google.com` is needed for the Google sign-in. Prefer a per-environment CSP and narrow `*.run.app` to the project's function hosts.

### L3 (LOW) ownerCheck has no rate limit
- It is authenticated and costs one secret read. maxInstances 5 bounds it. Acceptable.

## Verdict
Verdict: BLOCK
