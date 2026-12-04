# QA review: R24 INR-only payments switch

Branch feat/r24-inr-only, `git diff main...HEAD`. Reviewer: qa-engineer. Date: 2026-12-04.

## Results
- `npm run check`: pass. `npm test`: 148 of 148 pass.
- `npm run test:e2e`: 129 of 130 pass on the full run. The one failure (desktop, "R4 wallet: every pay button is disabled while a payment is in progress") passed twice when re-run alone on mobile and desktop. See F1 (flaky test, not a product bug).
- Ad-hoc run on the demo store at 320, 390, 768 and 1280 px, light and dark, locale de-DE (Berlin time): axe with wcag2a/aa/21aa/22aa/2aaa/best-practice reported zero violations on home, terms, privacy, refunds and contact (signed out), Post skills and Find people (signed out), and home, Credits, Post job, Post skills, Find people (signed in). No page showed a Display currency control, `#vc`, `#cur` or `#pay`. Page text had no $, euro, pound or USD.
- Menus: signed in at 320/390 the open menu lists Jobs, Find people, Post job, Post skills, My jobs, My applications, Sign out. At 768 and 1280 the same items show inline with the credits link. No currency item at any width.
- Credits page in en-US, en-GB and de-DE (covered by `tests/e2e/inr-only.spec.mjs`): "1 credit costs ₹10.", "Prices are in Indian rupees (INR).", packs Pay ₹10 / ₹45 (₹9 each) / ₹160 (₹8 each), "Pay with UPI, cards or netbanking." No "Pay in" choice.
- Forms: no Currency select on Post job or Post skills; the label reads "(₹ per year ...)"; saved records have currency INR (e2e). A legacy USD job card shows "≈ ₹... (listed as $...)". A saved `jb_cur=EUR` is ignored.
- Flag true (route override of config.js): `#vc` select, Pay in choice and Currency fields return (e2e, and re-checked by hand at 1280 and 390).
- Keyboard: Tab order at 1280 and 390, flag off and on: skip link, brand, nav items, then main. At 390: brand, credits link, Menu button, then main. There is no dead stop where the dropdown was. With the flag on, `#vc` is in the nav as before.
- Legal pages: `node scripts/build-legal.mjs` produces no diff against the committed terms.html and privacy.html. Terms now says prices are INR for everyone and that the bank may convert; privacy no longer mentions display currency. Neither contradicts R24.
- Server: `createOrder` calls `currencyAllowed` before `packFor` and before any Razorpay or Firestore write. With the flag off, 'USD', 'GBP', 'inr', ' INR', '', null, undefined, objects and arrays are all rejected as invalid-argument (unit tests cover 'inr', 'INR ', null, undefined and an object; array and ' INR' follow the same strict `===`). Amount and credits come from the server pack list; a client-sent amount is ignored (unit test). With the flag on, USD still works.
- Regression: R20 home copy, R21 menu and sign-in e2e specs pass.

## Findings
- F1 (non-blocking, test flake). `tests/e2e/errors.spec.mjs` line 153 reads `packs.count()` straight after `goto`, with no wait, so it can see 0 buttons. Suggested fix: `await expect(packs.first()).toBeVisible()` first. Not changed here because it belongs to the builder's test file and the failure is intermittent.
- F2 (non-blocking, wording). R24 says a credit is shown as "Rs 10"; the build uses the rupee sign (₹10), as CLAUDE.md and the design doc do. Suggest the product owner update the R24 wording to match.
- F3 (non-blocking, hardening, flag on only). `currencyAllowed` uses `currency in PACKS`, and `in` coerces an array such as ['USD'] to 'USD', so it passes the check. Flag off is not affected. Suggest `typeof currency === 'string' && Object.hasOwn(PACKS, currency)`.
- F4 (non-blocking, pre-existing). With the flag on, the Credits page says "1 credits in USD".
- Untested by me: live Razorpay, and the real Firebase `INTERNATIONAL_PAYMENTS` environment variable on deploy. The functions flag defaults to off, so a missing variable is the safe case. The release engineer should set it only with the public flag.

Verdict: PASS
