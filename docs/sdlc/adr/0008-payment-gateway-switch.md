# ADR 0008: Payment gateway switch (provider-agnostic payments)

Status: Proposed. Date: 2026-12-28. Requirements: R4 (buy credits), R15 (transaction history), R22 (cost guardrail, environments), R24 (INR-only). The live switch is an owner decision that is still pending; nothing here turns payments on in production.
Reconciled with `CLAUDE.md` (rules that never bend), `firebase/functions/payments.js`, `firebase/functions/lifecycle.js`, the Razorpay parts of `firebase/functions/index.js` (`createOrder`, `razorpayWebhook`, `handleReversal`), `public/js/store-firebase.js` (`loadRazorpay`, `checkout`), `docs/sdlc/COST-MODEL.md` and ADR 0005 (spend pause).

## Context
- Razorpay rejected seriohire.com on 12 Dec 2026 (the business model is outside its supported categories; the ticket was closed as final). Money cannot be taken through Razorpay.
- Owner choice: Cashfree first, PayU second. As of 28 Dec 2026 Cashfree is still in review (domain whitelisted) and PayU's line of business is approved with website verification in progress. Whichever approves first goes live first, so the code must support either, and later both, without a rewrite.
- Today the payment path is welded to Razorpay: `createOrder` calls the Razorpay SDK, `razorpayWebhook` reads Razorpay's JSON, `reversalFromEvent` knows Razorpay event names, the browser loads `checkout.razorpay.com`, and the legal pages and the wallet screen name Razorpay.
- What must not change (CLAUDE.md): credits and money change only in Cloud Functions; webhooks are signature-verified and idempotent; amount and currency are checked on the server against the pack price; the browser is never trusted; secrets only in Firebase secrets or GitHub environment secrets; no key in git, docs, tests, PR text or chat.
- Existing pattern worth keeping: the server writes `orders/{id}` (uid, credits, amount, currency) at order time, and the webhook credits from that record, never from anything on the payment. `payments/{id}` existing is the idempotency guard (`recordPayment`). R27 spend pause blocks new orders only (`spend.assertOpen()`); webhooks, refunds and deletion never check it.

## Decision
One small provider interface in `firebase/functions/gateways/`, one module per provider, one param `PAYMENT_PROVIDER` that selects who takes NEW orders, and one shared crediting core that is the existing `creditsForPayment` and `recordPayment` logic (kept pure and unit tested). Provider modules only translate; they never touch Firestore and never decide amounts.

### 1. Selection and switches
- `PAYMENT_PROVIDER`: `defineString`, values `razorpay | cashfree | payu | none`, default `none` in `.env`, `.env.staging` and `.env.production` until the owner switches it. With `none`, `createOrder` throws `failed-precondition` ("Payments are not open yet.") and the Credits screen shows that message instead of pack buttons. A test asserts `.env.production` does not set any provider other than `none` unless the PR carries the owner's recorded approval (same pattern as ADR 0007's `OUTREACH_ENABLED` test).
- `PAYMENT_ENV`: `defineString`, `sandbox | live`. Staging files say `sandbox`, production says `live`. The function refuses to start an order if a provider is selected and `PAYMENT_ENV` is missing. Keys are per Firebase project (secrets are per project), so a sandbox key cannot be used in production by accident, and a test fails if `.env.staging` ever says `live`.
- Webhook functions for every provider are always deployed and always verify the signature, regardless of `PAYMENT_PROVIDER`. Reason: an order made before a switch must still be credited (the same rule as the spend pause). A webhook whose secrets are not configured answers 503 and never credits.
- `INTERNATIONAL_PAYMENTS` (R24) stays as is: currency is INR only. Cashfree and PayU modules accept `INR` only in this ADR; any other currency is rejected in the module as well as in `currencyAllowed` (two checks).

### 2. Provider interface (`firebase/functions/gateways/<name>.js`, plus `index.js` that returns the module for a name)
```
name: 'razorpay' | 'cashfree' | 'payu'
secretNames: [...]                       // for the secrets: [] option of each function
createOrder({ orderId, pack, user, env, returnUrl, notifyUrl })
   -> { providerOrderId, client }        // client = what the browser needs, see section 6
verifyWebhook({ rawBody, headers, body, secrets }) -> boolean   // constant-time compare, false on any missing part
parseEvent({ headers, body }) -> one of
   { type: 'payment', payment: { id, orderId, amount /* integer paise */, currency, status: 'success' } }
   { type: 'reversal', reversal: { kind: 'refund'|'dispute', id, paymentId, amount /* paise */ } }
   { type: 'ignored' }
fetchPayment({ order, secrets, env }) -> same shape as payment or null   // server-to-server confirmation (required for PayU, used for reconcile on Cashfree)
refund({ payment, amount, secrets, env })   // OPTIONAL, not in PR1 or PR2; refunds stay manual in each provider's dashboard
```
Rules for the interface:
- Amounts leave the module as integer paise (Cashfree sends rupees as a number, PayU as a decimal string; modules convert with `Math.round(x * 100)` after a strict numeric check and reject anything not finite, negative or with more than two decimals). `creditsForPayment` is unchanged and still compares `entity.amount` and `entity.currency` to the stored order.
- Only `status: 'success'` becomes a `payment` event; every other status is `ignored` (failed, dropped, pending, user cancelled).
- `parseEvent` is called only after `verifyWebhook` is true.
- Razorpay is moved into `gateways/razorpay.js` unchanged in behaviour (its signature check stays `verifyWebhookSignature`; its event shape is mapped by the current `reversalFromEvent`). It remains selectable (`PAYMENT_PROVIDER=razorpay`) in case an appeal succeeds.

### 3. Cashfree module (`gateways/cashfree.js`)
Facts from official docs (URLs in section 13):
- Create order: `POST https://sandbox.cashfree.com/pg/orders` (sandbox) or `https://api.cashfree.com/pg/orders` (production). Headers `x-client-id`, `x-client-secret`, `x-api-version` (required, YYYY-MM-DD; docs list default `2026-01-01`; pin it in code as a constant), optional `x-idempotency-key` (UUID), optional `x-request-id`.
- Body: `order_id` (3 to 45 chars, letters, digits, `_`, `-`; unique, a reuse gives 409), `order_amount` (number in rupees, up to 2 decimals, minimum 1), `order_currency` (`INR`), `customer_details` (`customer_id` 3 to 50 alphanumeric, `customer_phone` 10 digits; optional name and email), `order_meta.return_url` (max 250 chars, Cashfree sends a GET) and `order_meta.notify_url` (HTTPS, max 250 chars).
- Response: `payment_session_id`, `cf_order_id`, `order_id`, `order_status` (`ACTIVE | PAID | EXPIRED | TERMINATED | TERMINATION_REQUESTED`).
- Hosted checkout: browser loads `https://sdk.cashfree.com/js/v3/cashfree.js`, `Cashfree({ mode: 'sandbox' | 'production' })`, `checkout({ paymentSessionId, redirectTarget })` where `redirectTarget` is `_self` (default), `_blank`, `_top`, `_modal` or a DOM element.
- Webhook headers: `x-webhook-timestamp` and `x-webhook-signature`. Signature = Base64( HMAC-SHA256( key = the Cashfree client secret, message = timestamp + raw body ) ), compared in constant time. The docs' prose pseudocode joins with a dot but its Node sample concatenates with no separator: TO VERIFY which one is right using Cashfree's Dev Studio webhook tool in sandbox before PR1 merges; the module has one constant for the separator and a unit test built from a real sandbox delivery (the secret is never put in the test; the test signs with a dummy key and the shape is the only thing proven by the real delivery).
- Events: `PAYMENT_SUCCESS_WEBHOOK` (`data.order.order_id`, `data.order.order_amount`, `data.order.order_currency`, `data.payment.cf_payment_id`, `data.payment.payment_status` = `SUCCESS`, `data.payment.payment_amount`, `data.payment.payment_currency`), `PAYMENT_FAILED_WEBHOOK`, `PAYMENT_USER_DROPPED_WEBHOOK`. Refund events: `REFUND_STATUS_WEBHOOK` (fields under `data.refund`: `cf_payment_id`, `refund_id`, `refund_status`, `refund_amount`) and `AUTO_REFUND_STATUS_WEBHOOK` (under `data.auto_refund`, no `refund_id`). Dispute event name and fields: TO VERIFY.
- Delivery: answer HTTP 200 or Cashfree retries (default three retries at 2, 10 and 30 minutes). Create the endpoint in the dashboard (Payment Gateway, Developers, Webhooks) with webhook version 2025-01-01 or later (the docs say those versions include an idempotency header).
- Mapping: `payment.id` = `String(cf_payment_id)`; `orderId` = our `order_id` (we generate it, so Cashfree's `order_id` is our `orders/{id}`); `amount` = rupees to paise; reversal `paymentId` = `String(cf_payment_id)`, reversal `id` = `refund_id`. For `AUTO_REFUND_STATUS_WEBHOOK` there is no refund id: derive `auto_<cf_payment_id>`. Refund `amount` is partial-capable, so `creditsToReverse` keeps working.
- Secrets: `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`. The webhook signature uses the same client secret, so no third secret.
- Confirmation call: `GET /pg/orders/{order_id}` (and the payments list of the order) with the same headers; success only when `order_status` is `PAID`. TO VERIFY the exact payments-of-order endpoint used to get `cf_payment_id` and amount for `fetchPayment`.
- Open API detail: whether Cashfree production API calls need a whitelisted server IP. Cloud Functions have no fixed egress IP. TO VERIFY with Cashfree support in the activation thread. If a fixed IP is required, stop and write a new ADR: a static egress IP (VPC connector or Direct VPC egress plus Cloud NAT and a reserved address) is a new paid component, not covered by this ADR.

### 4. PayU module (`gateways/payu.js`)
Facts from official docs (URLs in section 13):
- Hosted checkout: the browser POSTs a form to PayU's `_payment` URL. Test: `https://test.payu.in/_payment`. Production `_payment` URL is not on the pages read: TO VERIFY from the PayU dashboard or integration guide before PR2 (do not guess a host).
- Request fields listed as mandatory on the hosted page: `key`, `txnid` (unique, max 25 chars), `amount`, `productinfo`, `firstname`, `lastname`, `email`, `phone`, `zipcode`, `surl`, `furl`, `hash`, with `udf4` (for payment aggregators) and `udf5` (invoice id) also listed. TO VERIFY which are truly required for our merchant type (see the phone question in section 12).
- Request hash: SHA-512 hex over `key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT` (unused fields stay as empty strings with their pipes). The docs page itself warns that pipe counts in its prose and samples disagree: the developer proves the exact string against `test.payu.in` and PayU's Hash Verification Tool, then freezes it in a unit test with a dummy salt. The salt is never sent in the request, never in a URL, never in the browser.
- Response hash (reverse): SHA-512 hex over `SALT|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key`; with additional charges the value `additional_charges|` goes in front. The code treats a response with an `additional_charges` field as the second formula.
- PayU returns the browser to `surl` (success) or `furl` (failure) with form-encoded fields (`mihpayid`, `status`, `unmappedstatus`, `txnid`, `amount`, `hash`, `bank_ref_num`, `error`, `error_Message`). The page says to compare `txnid` and `amount` with the request and to confirm with the transaction API.
- Verify Payment API: `POST https://test.payu.in/merchant/postservice.php?form=2` (test) or `https://info.payu.in/merchant/postservice.php?form=2` (production), form-encoded `key`, `command=verify_payment`, `var1=<txnid>`, `hash=sha512(key|command|var1|salt)`. Response `status` 1 or 0, `transaction_details[txnid]` with `mihpayid`, `status`, `amt`, `unmappedstatus`. Status values and the exact field for amount to be confirmed in sandbox (`amt` per the docs); TO VERIFY.
- Webhooks: dashboard, Developers, Webhooks, Create Webhook, type Payments, events Successful, Failed, Refund, Dispute. Payment success and failure are form-encoded POSTs carrying `hash` (verify it; only `status=success` counts; `unmappedstatus` `captured` maps to success). Refund and dispute are JSON POSTs and the docs show NO hash field on them. The docs do not describe retries or the response PayU expects: TO VERIFY.
- Secrets: `PAYU_KEY`, `PAYU_SALT` (the 32-character salt v1 per the docs; salt regeneration expires in 15 days if not activated, so the runbook says to activate promptly and update the secret in the same step).
- Consequence of unsigned refund and dispute webhooks: PayU's refund and dispute payloads are never trusted by themselves. In PR2 `parseEvent` returns `ignored` for them and writes a log line `PAYU REVERSAL EVENT, CHECK DASHBOARD` (no personal data). Automatic reversal for PayU is added only if a PayU status API that proves a refund is found in the docs (TO VERIFY: the refund or action status command of the same postservice API); until then the owner takes the credits back with the existing manual route when refunding in the PayU dashboard. This is a deliberate, recorded gap, not a silent one.
- Confirmation before crediting (PayU only, always): after a hash-verified success from the webhook OR the return page, the function calls `verify_payment` for the `txnid` and requires `status` success, `amt` equal to the stored order amount and the key to match, then credits. One extra outbound call per purchase (Rs 0). This turns "hash only" into "hash plus an independent server-to-server answer".
- Webhook IP allow-list (docs list test and production sender IPs): not enforced as the only control (cannot be relied on behind Google's front end); optional extra log field only.

### 5. Data model (nothing breaks; every old document stays readable)
No document is migrated. A missing `provider` field means `razorpay`.
- `orders/{orderId}` (server-only): existing `{ uid, credits, amount, currency, created }` plus `provider`, `providerOrderId` (Cashfree `cf_order_id`, PayU null, Razorpay unchanged), `status` (`created | paid | failed | expired`), `creditedPaymentId` (set in the crediting transaction, see below), `env` (`sandbox | live`). New orders use our own id: `SH` plus 20 random base32 characters (22 chars, fits Cashfree's 45 and PayU's 25 limits, no provider prefix needed because the random space makes collision with Razorpay's `order_...` ids impossible). Razorpay orders keep Razorpay's id.
- `payments/{paymentDocId}` (server-only): existing fields plus `provider`, `providerPaymentId`. `paymentDocId` = `providerPaymentId` for Razorpay (unchanged, so existing history and refunds keep working) and `<provider>_<providerPaymentId>` for Cashfree and PayU (for example `cashfree_1453995084705707520`, `payu_<mihpayid>`). Prefixing makes a collision between providers impossible and makes the id deterministic, which is what idempotency needs.
- `ledger/{id}`: for Cashfree and PayU the id is deterministic, `purchase_<provider>_<providerPaymentId>`, so a second write of the same purchase is impossible at the database level, not only by the `payments` check. Razorpay keeps its auto id (changing it would be churn without benefit). Existing fields unchanged, plus `provider`.
- `refunds/{id}`: id `<provider>_<refundId>` for new providers (Razorpay unchanged).
- One credit per order: inside the crediting transaction read the order; if `creditedPaymentId` is already set to a different payment, do not credit; write `payments/{id}` with `status: 'duplicate-paid'` and log `DUPLICATE PAYMENT` so the owner refunds it by hand. Without this, two successful attempts on one Cashfree order (or a PayU retry with a reused txnid) could credit twice. This adds a read already inside the transaction.
- `recordPayment` signature grows two arguments (`docId`, `provider`) and takes the normalised event; its behaviour for Razorpay is byte-for-byte the same (a test pins the Razorpay documents written).
- Firestore rules: no change. `orders`, `payments`, `refunds`, `ledger` are already `allow read, write: if false`; the existing rules test must keep proving the client SDK is denied (add the new field names to no rule; they are server-only).
- Indexes: none. Every read is by document id; `myHistory` queries `orders`, `payments`, `ledger` by `uid` as today (single-field, automatic). Developer checks `history.js` still joins on `orderId` and shows a purchase for prefixed payment ids (TO VERIFY by test).
- New server-only collection: none. A per-user daily order counter reuses the `searchUsage/{uid}_{date}` pattern in a new document id prefix `orderUsage/` (collection `orderUsage`, rules deny-all like `searchUsage`): cap 20 order creations a user a day, so a signed-in account cannot spam provider order APIs. One read and one write per order (Rs 0 at launch scale). The rules test adds `orderUsage` to the denied list.

### 6. Checkout flow per provider
The browser asks `createOrder({ currency: 'INR', packIndex })` exactly as now. The server returns `{ provider, orderId, client }` and the browser acts on `provider`; it never decides the provider and never receives a secret. `createOrder` still: signs-in check, `spend.assertOpen()`, `currencyAllowed`, `packFor` (server price), user doc exists, per-user cap, then writes `orders/{orderId}` with status `created` BEFORE calling the provider (so a webhook that outruns the response still finds the order), then calls the provider with `x-idempotency-key`/`orderId`, then stores `providerOrderId`. If the provider call fails the order is marked `failed` and the browser gets a plain message.

| Provider | `client` returned | Browser step | Return and confirmation |
|---|---|---|---|
| Razorpay (kept) | `{ keyId, amount, currency }` | existing modal and `loadRazorpay` | existing webhook |
| Cashfree | `{ mode, paymentSessionId }` | load `https://sdk.cashfree.com/js/v3/cashfree.js`, `Cashfree({ mode })`, `checkout({ paymentSessionId, redirectTarget: '_self' })`: full-page redirect to Cashfree's hosted page | `return_url` = `<site>/credits?order=<orderId>` (GET); webhook credits; page polls |
| PayU | `{ action, fields }` where `action` is the PayU `_payment` URL for the environment and `fields` holds the signed form fields (hash computed on the server) | the browser builds a hidden form and submits it (top-level POST navigation) | `surl` and `furl` both point to a function `payuReturn` (below), which then redirects the browser to `<site>/credits?order=<orderId>` |

- Choice of redirect (`_self`) over a popup or the Razorpay-style modal: third-party popups are blocked by some browsers and mobile UPI app switching works best in a full-page flow; the third-party page is outside our DOM so our axe gate cannot cover it, and a full-page provider page is the more predictable keyboard and screen-reader experience. TO VERIFY in the designer review that the hosted pages are keyboard-operable (they are the provider's responsibility; the owner is told this is a limit of the gateway, not of our pages).
- `payuReturn` (`onRequest`, POST only): reads the form fields, checks the response hash (section 4), looks up `orders/<txnid>` (must exist, provider `payu`), calls `verify_payment`, and if all agree runs the SAME crediting transaction the webhook uses (idempotent, so webhook and return can both fire). It never trusts a posted amount. On any mismatch it credits nothing and redirects to `/credits?order=<id>&result=failed`. It only reads the order id from the signed fields; the redirect target is built from our site URL constant, never from request data (no open redirect).
- New callable `orderStatus({ orderId })` (signed in, the order must belong to the caller): returns `pending | credited | not-completed` from our own records. If the order is `created` and older than 60 seconds it asks the provider once (`fetchPayment`) and, if paid, runs the same crediting transaction (reconciliation for a lost webhook). Rate-limited by one call per order per 10 seconds (a field `lastCheck` on the order). The Credits page, when opened with `?order=`, shows "Checking your payment" with a polite live region, polls this callable (replacing the current 15 x 2 s profile poll for redirect providers; the Razorpay modal path keeps its poll), and ends with the existing honest messages ("Payment received. Credits can take a minute...").
- Pending orders: an order that stays `created` for 24 hours is `expired` by a lazy check in `orderStatus` (no new scheduled job; a new job costs about Rs 9 a month per environment, per the ADR 0007 pricing).
- CSP in `firebase.json` is extended per provider only in the PR that adds it: `script-src` and `connect-src` and `frame-src` for `https://sdk.cashfree.com` and Cashfree hosts (TO VERIFY the list in sandbox), and `form-action` for the PayU host. The developer reads the current header first; no `unsafe-inline` is added.
- Prefill: pass the account email and name only (as now). Do not log them.

### 7. Webhook handler shape (one shared function, three entry points)
`razorpayWebhook` (existing name and URL kept), `cashfreeWebhook`, `payuWebhook`, each `onRequest({ secrets, maxInstances: 5 })`, each a thin wrapper over `handleGatewayEvent(provider, req, res)`:
1. POST only (405).
2. `verifyWebhook(...)` on `req.rawBody` and headers; false answers 400 and writes nothing.
3. `parseEvent`. `ignored` answers 200 `ignored`.
4. Reversal: existing `handleReversal` with the provider-aware ids. A reversal that arrives before the payment record answers 503 so the provider retries (unchanged).
5. Payment: load `orders/<orderId>`; for PayU first `fetchPayment` confirmation; `creditsForPayment`; mismatch writes `payments/<docId>` `status: 'unmatched'` and answers 200 (as now); credit via `recordPayment` in one transaction; any exception is rethrown so the function answers 500 and the provider retries.
6. Always answer 200 only after the transaction committed or a deliberate no-credit record was written.
Replay: Cashfree timestamps are in the header; reject a timestamp more than 10 minutes old as well (cheap; TO VERIFY that Cashfree retries re-sign with a fresh timestamp, otherwise the check would drop legitimate retries at 30 minutes: if so, drop the age check and rely on idempotency alone).

### 8. Environments
| | Staging project | Production project (`seriohire`) |
|---|---|---|
| `PAYMENT_ENV` | `sandbox` | `live` |
| Keys | provider sandbox keys, in Firebase secrets of the staging project | live keys, in Firebase secrets of production, entered by the owner only after the owner approves |
| Endpoints | sandbox hosts (Cashfree `sandbox.cashfree.com`; PayU `test.payu.in`) | live hosts |
| Webhook URL registered at provider | staging function URL | production function URL |
| `PAYMENT_PROVIDER` | the provider under test | `none` until the owner switches |
- Secrets are set with `firebase functions:secrets:set <NAME> --project <project>` by the owner (names only here: `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, `PAYU_KEY`, `PAYU_SALT`; Razorpay's three stay). Never pasted into chat, code, tests, docs or PR text. `npm run scan` stays green; the developer adds the new secret names to the scan's allow-list of names only if the scan needs it.
- Deploy detail: a function that declares a secret that does not exist in a project can fail the deploy. TO VERIFY: the owner creates the (sandbox or placeholder-free) secret in a project before the PR that declares it is deployed there, or the developer makes the declaration conditional. Do not store a fake value in production.
- PayU test mode shows specific errors while live mode shows only a generic error (per its hash page), so every hash is proven in test first.
- Sandbox payments must be impossible to confuse with real money: the wallet screen keeps the existing `canTestPay` "Test mode: no real payment is taken." line when `PAYMENT_ENV` is `sandbox`.

### 9. Cost per paid action (prices read 2026-12-28; fee facts supplied by the owner and checked against provider pages; Rs 88 per $1 not needed here)
| Provider | Fee on a Rs 10 credit | With 18% GST on the fee | Source and status |
|---|---|---|---|
| Cashfree | 1.95% = Rs 0.195 | Rs 0.230 (2.301%) | Cashfree's pricing pages list 1.95% for UPI and other domestic modes. A new-merchant promotion (0% platform fee up to Rs 20 lakh GMV a month, valid to 31 Mar 2027, GST still computed on 1.95%) is shown on a Cashfree blog, but its terms conflict with other pages: TO VERIFY and do not rely on it. The signed service agreement and the dashboard rate card are the source of truth (owner to confirm the numbers in them) |
| PayU | platform fee 2% plus 0 to 1% processing = Rs 0.20 to Rs 0.30 | Rs 0.236 to Rs 0.354 (up to 3.54%) | Owner-supplied; PayU's public pricing page snippets are inconsistent about UPI (zero MDR is the RBI rule for UPI, but a platform fee can still apply): TO VERIFY in the signed agreement. Also TO VERIFY whether any per-transaction fixed fee exists |
- UPI processing is 0% per the owner's facts, so a UPI-paid Rs 10 credit costs less than the table (the platform-fee part may still apply: TO VERIFY). Rs 10 is the worst case (a larger pack has the same percentage); the table is the ceiling at about Rs 0.354, under the Rs 0.5 guardrail with Rs 0.146 to spare.
- Added infrastructure per paid action: one extra Firestore read inside the existing transaction (duplicate-order check), one order-counter read and write, one `orderStatus` call or two, and for PayU one outbound `verify_payment` call. About 8 reads and 5 writes at most, about Rs 0.0003 at list prices (same unit prices as COST-MODEL.md R23), Rs 0 inside the free daily quotas. Outbound traffic is a few KB per call, inside the free egress allowance.
- Secrets: up to four new active versions per environment, at most about Rs 21 a month per environment where all are held (COST-MODEL.md R22 row prices Secret Manager at about Rs 4 per extra version; developer re-checks the live Secret Manager page when updating COST-MODEL.md). Razorpay's three secrets can be destroyed once Razorpay is formally dropped.
- No new scheduled job, no new paid Google service, no static IP (see the Cashfree IP risk in section 3). Net: the gateway stays "by far the biggest cost" (COST-MODEL.md); the developer replaces the Razorpay row of COST-MODEL.md with a per-provider table in PR3.
- "Any new paid service needs an ADR": Cashfree and PayU are those services, replacing Razorpay, and this ADR is that record. Owner approval of the chosen provider is the owner's decision recorded in chat and copied into DECISIONS.md by the main coordinating assistant.

### 10. Legal wording and the processor name (same PR as the live switch, PR3)
Pages that currently name Razorpay: `public/contact.html`, `public/pricing.html`, `public/refunds.html`, `public/terms.html`, `public/privacy.html`, `public/js/legal.js` (several lines), `public/js/app.js` wallet line ("Payments use Razorpay."), and `store-firebase.js` comments. Changes:
- One setting: `PROCESSOR_NAME` in `public/js/config.js` (for example "Cashfree Payments"; a display name only, no secret). Static pages use a `data-processor` span that a tiny script fills from config; without JavaScript the span's text is "our payment partner", which is true for every provider and for none. `legal.js` and `app.js` read the same constant. A test fails if the string `Razorpay`, `Cashfree` or `PayU` appears in `public/` outside `config.js` (and outside a documented allow-list of the privacy policy's processor table, see below).
- Terms: payment is processed by the named processor under its own terms; card, UPI and bank details are entered on the processor's page and never reach SeroHire; credits are bought in INR.
- Refunds: "contact us with your payment reference" replaces "Razorpay payment reference"; keep the 5 to 7 working days line only if the provider's own refund time supports it (TO VERIFY in each agreement).
- Privacy: the processor is named as a data processor receiving the payer's name, email and, if required, phone number (see section 12), and what SeroHire stores (order id, payment id, amount, time). If a phone number is collected, privacy and the data-retention and account-deletion path (`orders`, `payments`, `ledger` are already wiped on deletion) are updated in the same PR.
- Contact: "send your account email and the payment reference".
- The wording PR carries the owner's decision about which processor is live; it must not merge before that decision is in DECISIONS.md. If both providers go live later, `PROCESSOR_NAME` is one string for the active one and the privacy page lists both; a later change is a one-line config edit.
- Legal wording is a product decision; the product-owner agent and the owner review the text, not the developer alone.

### 11. Rollout in small PRs
Each PR: branch, tests, QA record, security record (payments), green CI. Production stays at `PAYMENT_PROVIDER=none` through PR1 and PR2.
- PR1, interface plus Cashfree sandbox: extract `gateways/index.js`, `gateways/razorpay.js` (pure refactor, same documents, covered by the existing tests), shared `handleGatewayEvent`, the data-model fields, deterministic ids, one-credit-per-order guard, `orderUsage` cap, `orderStatus`, `gateways/cashfree.js`, `cashfreeWebhook`, client redirect flow, `PAYMENT_PROVIDER` and `PAYMENT_ENV` params, config tests. Owner steps: create the Cashfree sandbox keys as staging secrets, register the staging webhook URL, resolve the separator question with the Dev Studio tool. Exit: a sandbox purchase credits exactly once on staging.
- PR2, PayU: `gateways/payu.js`, `payuWebhook`, `payuReturn`, the form-submit client flow, `verify_payment` confirmation, hash unit tests proven against the PayU test environment. Owner steps: test key and salt as staging secrets, webhook URL registered, website verification finished by PayU. Exit: a test-mode PayU purchase credits exactly once on staging through both the return page and the webhook.
- PR3, wording plus live switch: `PROCESSOR_NAME`, all pages and `legal.js`, COST-MODEL.md per-provider table, a runbook for refunds per provider. The live switch itself (`PAYMENT_PROVIDER=<provider>` in `.env.production`, live keys as production secrets, live webhook registered) is a separate one-line commit in this PR, present only after the owner's explicit yes in chat for that provider, with the date written into DECISIONS.md by the coordinating assistant. Without that yes the PR ships the wording with `none`.
- After the switch: first real payment by the owner for Rs 10 with a refund test; watch logs for `UNMATCHED PAYMENT`, `DUPLICATE PAYMENT`, `REVERSAL FAILED` for a week.

### 12. Open questions that block parts of the build (also in the report to the owner)
1. Phone number: Cashfree's create order lists `customer_phone` (10 digits) in its minimal customer fields and PayU's hosted page lists `phone` (and `lastname`, `zipcode`) as mandatory. SeroHire holds no phone number. Choices: (a) collect a phone at checkout (new personal data, privacy page changes, an extra field that must meet WCAG), (b) send a fixed placeholder value if the provider accepts it (TO VERIFY with each provider; a fake value may break risk checks or violate their rules, so do not do it without written confirmation), (c) use the provider's own optional-field settings if the account allows. Recommended: ask each provider in the activation thread; default to (a) if neither allows (b).
2. Does Cashfree production require a whitelisted server IP for the orders API (section 3)? If yes, a new ADR with a cost is needed first.
3. Which provider goes live first, and when (owner decision, not a code decision).
4. Signed rate cards: Cashfree 1.95% or the promotion, PayU 2% plus 0 to 1%, any fixed fee, UPI treatment, settlement time, refund fees, chargeback fees.
5. Should Razorpay's code stay after PR1? Recommended: keep it behind `PAYMENT_PROVIDER=razorpay` until both new providers are live, then remove it in a cleanup PR.

## Failure modes
| Failure | Effect | Handling |
|---|---|---|
| Webhook never arrives | Customer paid, no credits | `orderStatus` reconciles through the provider's fetch API after 60 s; PayU return page also credits; unmatched list in logs |
| Webhook and return page both fire | Possible double credit | Deterministic `payments/<provider>_<id>` and ledger ids plus `creditedPaymentId` guard inside one transaction |
| Two successful payments on one order | Second must not credit | `status: duplicate-paid`, log, manual refund |
| Wrong signature, wrong secret, wrong environment key | No credits, 400 | Nothing written; alert from log match (existing log-based alert pattern) |
| Amount or currency mismatch | No credits | `unmatched` record, as today |
| Provider API down at order time | Order not created | Order marked `failed`, plain message, no charge |
| Cashfree separator or version wrong | All webhooks rejected | Caught in sandbox before merge (Dev Studio check) |
| PayU unsigned refund webhook | Credits not reversed automatically | Deliberate gap, log line, manual reversal until a verifiable API is confirmed |
| PayU salt regenerated and not activated | Hashes fail | Runbook step, test-mode proof |
| User closes tab mid-payment | Credits arrive later | Webhook credits regardless; Credits page shows pending |
| Spend pause on | No new orders | Unchanged: webhooks, refunds, deletion unaffected |
| Provider disabled by owner after orders exist | Old orders still credited | Webhooks always active |
| Fixed-IP requirement discovered late | Provider API calls fail in production | Section 12, question 2 |

## Options considered
A Provider-agnostic interface with a selectable param (chosen). B Hard-swap Razorpay for Cashfree, later for PayU (rejected: two rewrites, and the first provider to approve is not known). C Both providers live at once with the customer choosing (rejected for launch: two sets of legal wording, reconciliation and fees to explain; the interface allows it later with a small client change). D A payment aggregator wrapper or no-code payment links (rejected: credits could not be tied to a verified server order, and the webhook rules would not hold). E Wallet or UPI intent directly (rejected: not a gateway, no signed confirmation).

## Consequences
- Good: either provider can go live first; adding a third is one module; the money rules live in one tested core; production stays off until the owner switches it; every old document remains valid.
- Cost: no new Google service; provider fee about Rs 0.23 (Cashfree) to Rs 0.354 (PayU worst case) on a Rs 10 credit plus about Rs 0.0003 of infrastructure, under the Rs 0.5 guardrail.
- Risks: unsigned PayU refund webhooks (manual reversal); redirect pages we cannot test with axe (third-party); phone number requirement; a possible static IP requirement; provider terms and fees not yet confirmed from the signed agreements; two providers' hash and signature details are documented inconsistently and must be proven in sandbox.
- Pointers: `docs/sdlc/ARCHITECTURE.md` entry (ADR-013); a note under R4 in `docs/sdlc/REQUIREMENTS.md`; developer updates COST-MODEL.md in PR3.

## Acceptance criteria (developer can test; each maps to R4, R24 or the rules above)
R4, buy credits exactly once:
1. Given `PAYMENT_PROVIDER=cashfree` in staging and a signed-in user, when they choose the 1-credit pack, then `createOrder` returns provider `cashfree`, writes `orders/<id>` with amount 1000 paise, INR, `provider: cashfree`, status `created`, and the browser is sent to Cashfree's hosted page.
2. Given a sandbox payment for that order, when the signed success webhook arrives twice (and once more through the order status check), then the user's credits increase by exactly 1, one `payments/cashfree_<id>` and one `ledger/purchase_cashfree_<id>` exist, and the later deliveries answer 200 without a second credit. Unit test with an in-memory transaction stub that calls the handler three times.
3. Given a valid-looking webhook with a bad or missing signature, a signature made with another secret, or (Cashfree) a tampered body, then the answer is 400 and no document is written. Same for PayU hash.
4. Given a verified success whose amount differs from the order, or a currency other than INR, then no credits are added and `payments/<id>` has `status: unmatched`.
5. Given two different successful payments for the same order, then only the first credits; the second is `duplicate-paid`.
6. Given PayU in test mode, when the user returns through `payuReturn` with a valid response hash and `verify_payment` agrees, then credits are added once; with a tampered `amount` or `status` or hash, nothing is credited and the browser is sent to the failed state; the same payment arriving by webhook afterwards does not credit again.
7. Given a refund webhook for Cashfree (`REFUND_STATUS_WEBHOOK`, status success), then credits are taken back with the existing `reversePayment` rules, once per `<provider>_<refund_id>`; a PayU refund webhook credits nothing and logs the check line (documented gap).
8. Given the browser is closed after paying, then credits still arrive from the webhook, and the Credits page opened with `?order=<id>` shows pending then credited without a manual refresh beyond the poll.
9. Existing Razorpay behaviour is unchanged: the existing payments unit tests pass untouched, and a pinning test shows the same documents written for a Razorpay capture.
R24 and the server-side rules:
10. Given `INTERNATIONAL_PAYMENTS` false, a `createOrder` for USD (or any non-INR) is rejected with `invalid-argument` for every provider, and a provider module called directly with a non-INR pack also throws.
11. Given `PAYMENT_PROVIDER=none`, `createOrder` throws `failed-precondition` and the Credits screen shows no pack buttons; given the R27 spend pause, new orders are refused but a webhook for an earlier order still credits.
12. A client that sends a price, credits, provider or amount in `createOrder` cannot change the charge: only `currency` and `packIndex` are read (test passes extra fields and asserts the stored order).
13. The Firestore rules test shows `orders`, `payments`, `refunds`, `ledger`, `orderUsage` are denied to anonymous, signed-in and owner client SDKs.
Environments and secrets:
14. A test fails if `.env.staging` has `PAYMENT_ENV=live`, if `.env.production` has `PAYMENT_PROVIDER` other than `none` without the recorded approval marker, or if any file in git matches key, salt or secret patterns (`npm run scan` green). No test, doc or PR text holds a real key.
15. With a missing secret or missing `PAYMENT_ENV`, order creation fails closed and the webhook answers 503 without crediting.
Wording (PR3):
16. A test finds no processor name in `public/` outside `config.js`; changing `PROCESSOR_NAME` alone changes every page and the wallet line; with JavaScript off the pages say "our payment partner".
17. Axe reports zero violations (including AAA contrast) on the Credits screen in all states: idle, pending order, credited, not completed, payments not open.

## Sources (read 2026-12-28)
- Cashfree create order: https://www.cashfree.com/docs/api-reference/payments/latest/orders/create.md
- Cashfree webhook signature: https://www.cashfree.com/docs/payments/online/webhooks/signature-verification
- Cashfree webhook overview and retries: https://www.cashfree.com/docs/payments/online/webhooks/overview
- Cashfree payment webhook payloads: https://www.cashfree.com/docs/api-reference/payments/latest/payments/webhooks.md
- Cashfree refund webhooks: https://www.cashfree.com/docs/api-reference/payments/latest/refunds/webhooks.md
- Cashfree hosted checkout (JS SDK, redirect targets, fetch order): https://www.cashfree.com/docs/payments/online/web/redirect
- Cashfree pricing: https://www.cashfree.com/payment-gateway-charges/ and https://www.cashfree.com/blog/10th-anniversary-new-pricing-offer-new-merchants/
- PayU hash (request and reverse): https://docs.payu.in/docs/generate-hash-payu-hosted
- PayU hosted checkout (fields, test URL, responses, verify_payment): https://docs.payu.in/docs/cb-integration-non-seamless
- PayU Verify Payment API: https://docs.payu.in/docs/verify_payment_api
- PayU webhook events and payloads: https://docs.payu.in/docs/webhook-events-and-sample-payloads.md
- PayU create webhook: https://docs.payu.in/docs/create-a-new-webhook.md
- PayU production key and salt: https://docs.payu.in/docs/generate-merchant-key-and-salt-on-payu-dashboard.md
- PayU docs index: https://docs.payu.in/llms.txt
