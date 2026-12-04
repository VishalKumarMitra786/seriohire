# R24 INR-only payments: security review

Branch feat/r24-inr-only, `git diff main...HEAD`. Scope: firebase/functions/index.js, payments.js, public/js/config.js, currency.js, app.js, legal.js and generated legal HTML.
Checks run: `node scripts/secret-scan.mjs --all` (116 files clean); `npm test` (148 pass, 0 fail).

## Verified
- Charge currency and amount: createOrder calls `currencyAllowed(currency)` before `packFor` and before any Razorpay call or Firestore write. With the flag off, only the string `'INR'` (strict ===) passes, so 'inr', 'INR ', arrays, objects, null, undefined and '' are rejected, never coerced. Amount comes from the server PACKS table via packIndex; a client-sent amount is ignored (unit test asserts it).
- Rejection leaves no `orders/` record, no ledger row and no Razorpay call (tests assert all three).
- Webhook (signature check, reversal handling, idempotency via recordPayment) is untouched by the diff. Credits change only in functions.
- INTERNATIONAL_PAYMENTS on the server is read from process.env only, fail-closed (anything other than exactly 'true' is off). The public config.js flag and currency.js `flags` affect display only; the server never reads them.
- No secrets in the diff. CSP/headers not touched. New wallet copy uses only static strings and numbers from server-defined packs via `money()`; user text still goes through `esc`. Legal HTML matches legal.js (the rupee sign is a literal character, no injection).

## Findings
- LOW 1, firebase/functions/payments.js line 17: `currency in PACKS` (flag on only) coerces its operand to a string and matches inherited keys. `['USD']` passes the allow-list and then reaches Razorpay as an array currency, and 'toString' passes it and is then rejected by packFor. Not reachable while the flag is off (the default), and Razorpay would reject the order. Fix before turning the flag on: `typeof currency === 'string' && Object.hasOwn(PACKS, currency)`, and call packFor with that string. Add a test for `['USD']` with the flag on.
- LOW 2, public/js/currency.js: `flags` is exported mutable for tests. It is display only and has no payment effect; keep it that way.
- INFO: the branch carries R20/R21 and design/docs changes besides R24; those have their own security records. Legacy pending USD orders will still be credited by the webhook, which is correct.

No open high or medium findings.

Verdict: PASS
