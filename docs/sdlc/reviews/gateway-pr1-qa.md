# QA record: payment gateway PR1 (ADR 0008), R4 and R24

Verdict: PASS

Reviewed commit: 4d1c3a4c3d73a8681668d1869f7a0e4570805141

Reviewer: qa-engineer (independent, not the builder). Scope: `git diff origin/main..HEAD`, plus a re-review of 364b821..4d1c3a4 after an earlier BLOCK.

## Findings

### Blocking
None. The earlier blocker (B1: functions deploys would fail because CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET were declared as secrets but no workflow stored them) is fixed:
- `set-secrets-staging.yml` and `set-secrets-production.yml` now pass both secrets in the env block, include them in the name loop, and use the same `unset-placeholder` fallback as the other optional secrets (RESEND, IMPORT, OUTREACH). Both files are changed identically. Header comment and RUNBOOK step 1 updated.
- `payflow.js` `missing()` treats empty or `unset-placeholder` as not configured: createOrder refuses without calling Cashfree, the webhook answers 503, orderStatus skips the provider check. New unit tests cover this.
- Related fix: the Cashfree refund doc id now includes cf_payment_id (refund_id is only unique per order), so two orders cannot collide on a refund record.

### Non-blocking
N1. The wallet footer still reads "Payments use Razorpay." (expected until PR3).
N2. TO VERIFY items need a Cashfree sandbox run before any live switch: empty `SIGNATURE_SEPARATOR` (single pinned constant), 10-minute `MAX_AGE_MS` replay window, `API_VERSION` pin `2026-01-01`, the `GET /pg/orders/{id}/payments` shape for `fetchPayment`, dispute payloads (logged only, no auto reversal), and that the CSP hosts added (sdk.cashfree.com script; sandbox, payments and payments-test frame/connect; api.cashfree.com connect) are sufficient.
N3. E2E payment tests use a stubbed store; the real Cashfree redirect is untested until the sandbox run.
N4. A real key whose value is literally `unset-placeholder` would be treated as unconfigured. That is the intended behaviour.

### Baseline (same failures as unmodified main locally, not regressions)
R5 currency, static legal sync, R21 CSS, R22 SITE_URL, passkey file.

## Checks against ADR 0008 and R4, R24
Unchanged from the first review and still holding: Cashfree valid, invalid, other-secret, tampered, old-timestamp and replayed webhooks; amount and currency mismatch recorded unmatched; duplicate deliveries credit once; second payment on one order is `duplicate-paid`; missing secret gives 503; daily cap 20; spend pause refuses new orders yet credits earlier ones; provider none, missing env, unbuilt payu and non-INR all fail closed; Razorpay documents and responses pinned identical and the old webhook credits once; production.env provider none with no approval marker, staging.env razorpay and sandbox, local.env none, PAYMENT_PROVIDER and PAYMENT_ENV in all three env files; Credits page states (idle with sandbox note, payments off, checking, not completed, credited, redirecting) clean in axe including AAA at 390px and 1280px, native buttons so keyboard operable.

## What I ran (on 4d1c3a4)
- `npm test`: 435 tests, 430 pass, 5 fail (the five baseline failures above, no new).
- `npm run check`: pass.
- `npm run scan`: pass, 283 files clean.
- `npm run test:e2e` (full, mobile and desktop, node static server on 4173, stopped afterwards): 400 total, 380 passed, 20 skipped, 0 failed.
- `npm run test:rules` not run (needs the Firebase emulator; no rules change since the first review).
- Workflows read and compared with the other optional-secret handling; no real deploy attempted.
