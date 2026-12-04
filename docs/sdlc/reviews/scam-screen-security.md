# Security re-review: scam screen (branch feat/scam-screen, R19, HEAD f67c1c8)

Scope: `git diff main...HEAD`; screenText, screenPost, unNegate, applyToJob, createJob, createTalent, store.js, tests.

## Prior findings
- MEDIUM-1 (quadratic email regex, note screened before slicing): CLOSED. Input sliced to 2000 first; email regex bounded; applyToJob screens `str(note, 200)`.
- MEDIUM-2 (no normalisation): CLOSED. NFKC plus stripping of U+00AD, U+200B-200F, U+2060, U+FEFF.
- LOW-1 (negation could hide a real fee): CLOSED. Gap is now 0-2 words and excludes but/and/then/however/except; refunded/reimbursed removed; the never/don't-ask allowance has bounded quantifiers.

## Timing (node, 2000 chars)
New unNegate tested on 21 adversarial prefixes x 4 shapes (repeats, trailing whitespace runs, near-matches) through screenPost: worst 3.2 ms. Earlier measurements of the chat-app, phone and email regexes unchanged (all under 4 ms). No backtracking blow-up. Every caller caps input before the regex (title/location 80, description/about 280, skills 10x30, note 200, names via slice-first screenText).

## Negation smuggling re-test
Now BLOCKED: "no questions asked just a security deposit", "No experience needed and a refundable security deposit", "Security deposit refunded in 7 days", "Not hiring without paying a registration fee".
Still allowed (honest): "no registration fee", "no hidden fee", "We never ask you to pay a registration fee", "We never ask applicants for a fee", "We do not charge any fee", "application fee waived".
Smuggle attempts via the never-ask alternative, all BLOCKED: followed by "but pay a registration fee", ". Registration fee 500", "and a registration fee", ", then pay a security deposit", "; deposit required", ", however fee of Rs 500 required", ". Pay a deposit", ". Message us on WhatsApp", ". earn Rs 5000 per day". Also "no fee but pay a registration fee" and "no x y fee registration fee" blocked.
Conservative false positive (acceptable): "never ask you to pay a registration fee or a security deposit" is blocked.
Residual: leetspeak, spaced letters and misspellings still pass (LOW-2, accepted; report-to-hide, daily caps and per-post credit cost are the backstop).

## Other checks
- Scam block identical in store.js and functions/index.js (diff clean; parity test passes).
- No literal invisible characters in public, firebase, tests, scripts, docs.
- `node scripts/secret-scan.mjs --all`: 96 files clean. `npm test`: 125 pass, 0 fail.

Verdict: PASS
