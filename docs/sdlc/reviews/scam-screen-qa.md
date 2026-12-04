# QA review: scam screen v2 (R19), branch feat/scam-screen @ 8a33529

Run: `npm run check` OK; `npm test` 125/125 pass; `npm run test:e2e` 54/54 pass (mobile 390 + desktop, axe incl. AAA) plus my new R19 e2e (2 more, pass).

## Closed from the first review
- Salary wording ("We pay Rs 50000 per month"), "telegram operator", "application fee waived", "no interview fatigue", "Guaranteed job security", "Signal processing", "Telegram bots", 50 further honest phrases: pass.
- Names and application notes use plain screenText only (verified in store.js and functions/index.js call sites; parity test green).
- Fullwidth, zero-width, soft-hyphen, "Whats App", "registration-fee" evasions: rejected. 300k-char input is fast.
- Rejection message shows in `#err` (role=alert) on post-job and post-skills; no credit is charged. New e2e added: tests/e2e/flow.spec.mjs "R19: scam wording is rejected ...".

## Re-review of f67c1c8 (B1 fix)
`npm run check` OK; `npm test` 125/125; `npm run test:e2e` 56/56 (mobile 390 + desktop, axe incl. AAA, includes the R19 e2e I added).
B1 is closed. Retested and now rejected: "No experience needed but/and registration fee Rs 500", "We never ask for money but training fee Rs 2000", "Not charged for laptop but laptop deposit 5000", plus ";", "-", "&amp;", "plus", "however" variants, "no, registration fee 500", "No fee. No deposit. Pay Rs 500 to apply", "No fee required for demo; fee required for kit".
Never-ask allowance probed: "We never ask you to pay a registration fee" passes (intended). All smuggling attempts after it are rejected: "...a fee, but pay a registration fee of 500", "...a fee. Pay a deposit.", "...a registration fee but a training fee is required", "...a security deposit; kit deposit required", "...a kit fee then pay a joining fee 500", "We dont ask you to pay a deposit and deposit required".
Still passing as honest: "No registration fee", "No fees or deposits for candidates", "Never charged a fee", "Without any fee", "application fee waived", "We pay Rs 50000 per month".
Residual: "Not hiring freshers without a registration fee of 500" passes (a genuine negation, harmless).

## Non-blocking (fraud gaps, accept or follow up)
- Chat app only caught after a contact verb within 30 chars: "WhatsApp me", "Hit us up on WhatsApp", "write to us on telegram", "telegram: @jobs", "whats-app", "Wh@tsapp", "w h a t s a p p" pass.
- Earn patterns: "earn 5k per day", "earn 5000 dollars per day", "Earn upto 5000/day", "earn lakhs daily", "earn 50000 per month guaranteed" pass.
- Fee wording: "Fee: Rs 500 payable", "pay upfront", "upfront payment required", "pay for training to start", "send money", "R3gistration fee" pass.
- False positives (rare, "training fee is reimbursed" is newly rejected because the exemption was dropped on purpose): "Security deposit module in banking app", "send us money-transfer app experience", "Training charges not applicable" are rejected. Users can reword; message is clear.
- Honest phrases that earlier failed now pass: no remaining regression in my 50-item list except the three above.

## Abuse cases
Double submit: button disabled during submit (existing). No credits / expired job: unchanged by this diff, covered by earlier tests. Screen runs before the charge in both store and functions (unit tests assert credits unchanged).

Verdict: PASS
