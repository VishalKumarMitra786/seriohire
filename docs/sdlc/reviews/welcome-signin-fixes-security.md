# Security re-review: welcome credits and sign-in fixes (branch fix/security-review-1)

Scope: `git diff main...HEAD` (identity.js, claimWelcomeCredits, store-firebase.js, firestore.rules, firebase.json CSP, RUNBOOK).

## Prior findings
- H-A (phone India-only was client-side): CLOSED in code. `normPhone` accepts only `^91[6-9]\d{9}$`; any other phone yields no key, so `claimWelcomeCredits` throws failed-precondition before any write (test: "foreign phone number gets no gift"). The SMS cost side is not a code matter; see Deploy precondition.
- M-A (cap refusal set welcomed permanently): CLOSED. The cap path returns false without writing; only the `used` path sets `welcomed`. Test covers refuse-then-retry-succeeds.
- M-B (disposable-email gifts): ACCEPTED, as agreed, now that M-A is fixed. Residual exposure is bounded to 200 gifts/day x 2 credits.
- L1 (unsalted SHA-256): accepted as low. Collection is server-only (`welcomeClaims`, `welcomeDaily` deny all in rules, rules test added); a phone-space of ~4e9 is brute-forceable only by someone who already has Admin read access.
- L2 (CSP): frame-src wildcards replaced by pinned staging hosts. Production hosts are tracked in RUNBOOK item 4 (availability issue, not a security hole; fails closed).

## Checks requested
- Can a cap-refused user spin the daily counter? No. `welcomeDaily/{day}` is written only inside the transaction branch that also grants credits and writes the claim keys. A refusal performs reads only. The counter is deny-all to clients. Only successful grants (each needing a distinct, unused, verified identity) can advance it.
- Is retrying on every sign-in cheap? Yes. The client calls only when `welcomed !== true`; the server does 1 user read + N claim reads + 1 daily read (N<=2) in a transaction with no writes, once per sign-in, `maxInstances: 5`, auth required. Missing or foreign identity returns before any Firestore access. Roughly 4 reads per sign-in; no amplification, no loop.
- Client cannot set `welcomed`, `credits`, `blocked`, `deleted` (create is `hasOnly` 4 keys, credits == 0; update only name/currency). Verified in firestore.rules.
- Claims survive account deletion (never deleted), so delete-and-resign-up gets nothing.
- `ownerCheck` leaks only the caller's own owner status, requires auth, and the server still enforces owner logic in createJob/createTalent. No regression.

## Findings
- LOW-1: Cap exhaustion by an attacker with ~200 fresh verified emails/day denies the gift to real users that day (they are retried next sign-in). Fix when it matters: alert on `welcomeDaily` n >= 150 (add to RUNBOOK); no code change required now.
- LOW-2: `welcomeDaily` is a single hot document; 200 writes/day is far below the ~1/s limit. Informational.
- LOW-3 (informational): A user whose claim is refused for an unverified email gets failed-precondition on each sign-in; the client swallows it. Fine.

No open high or medium findings.

## Deploy precondition (agreed, not a code defect)
Phone provider stays OFF until the RUNBOOK checklist is done in each Firebase project: SMS region policy IN only, toll-fraud protection, SMS quota and budget alert, production CSP hosts. The server-side India check limits gift abuse but cannot stop SMS cost from direct API calls, so the console region policy is the real control. Enabling phone without it is a release blocker.

Verdict: PASS
