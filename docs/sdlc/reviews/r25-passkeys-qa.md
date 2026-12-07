# QA review: R25 passkey sign-in (branch feat/r25-passkeys)

Reviewer: qa-engineer. Scope: `git diff main...HEAD` (HEAD a017011) against R25, `docs/design/passkey-sign-in.md` and ADR 0003. No source edited, no tests added.

Verdict: PASS

## Runs
- `npm run check`: pass.
- `npm test`: 207 of 207 pass (two clean re-runs). One run, made while the e2e suite was running in parallel, reported 206 of 207 with one failure I did not capture; it did not repeat in two later runs (suspected timing flake under load; watch in CI).
- `PORT=4402 npm run test:e2e`: 215 passed, 15 skipped (by design, desktop-only specs), 0 failed, 5.3 min.
- Rules tests (`tests/rules`) need the emulator and were not run here. Read instead: `passkeys`, `passkeyUsers`, `passkeyChallenges`, `passkeyUsage` are `allow read, write: if false`, which matches the one added rules test.
- Not done: a real phone or real browser passkey. The e2e uses a Chromium CDP virtual authenticator against the demo store, and the server logic uses the real `@simplewebauthn/server` with a software authenticator. A staging check on a real device is still required before the owner turns it on (R25 Launch default; RUNBOOK go/no-go).

## Acceptance criteria
Naming follows the design note, which the earlier records also treated as governing: route `#/security` (not `#/account`), button "Use passkey" (not "Sign in with a passkey"), "Use fingerprint or face next time" is the nudge line, remove confirm reads "Remove <name>? ...". The design note states these choices deliberately (1-2 word button rule).

| Criterion | Result | Evidence |
|---|---|---|
| Add a passkey (verified email, list with name and date, confirmation, cancel says nothing added) | Met | e2e "add a passkey", "cancel on the device"; server `registerOptions` needs verified email and a sign-in within 15 minutes; message "Nothing was added. Choose Add passkey to try again." (no blame) |
| Sign in with a passkey, no link, lands as the email link would | Met | e2e "sign in with a passkey" (email field empty, signed in, 2 credits) and autofill spec |
| Same account always (same uid, no new account, no second welcome gift, owner switch unchanged) | Met | `passkey.js` only mints a custom token for the existing uid after checking the Auth record and member doc (verified email, not disabled, not deleted); unit tests assert no write to users, welcome claims or ledger; client calls no profile create or welcome call; e2e shows credits stay at 2. Owner switch matching on the verified email read from code only; the custom-token ID token must carry `email_verified` (see N1) |
| Email link stays (creates accounts, recovery, lost device text) | Met | sign-in page keeps the form and says "Lost your device? Send yourself a sign-in link."; passkey cannot be added when signed out (Security redirects to sign-in) |
| Manage passkeys (list, remove with confirm, removed cannot sign in, server-side, max 10) | Met | e2e remove spec (Keep, Escape, confirm, then sign-in fails); server limits to 10 in `registerOptions` and `registerVerify`; rules deny the browser |
| Hidden when unsupported / flag absent | Met | e2e "browser without passkeys" (no button, no passkey text, no divider, Send link primary) and "flag off" (no button, no Security link, `#/security` redirects home) |
| No account enumeration, one-time 5 minute challenge, origin and rpId checks, counter, rate limits | Met | Sign-in asks for no email; every failure returns the same generic error; challenge consumed in a transaction before verification; type, rpId, origin and age checked; counter rollback disables the credential; per-IP, per-credential and global caps; covered by 33 server unit tests |
| Honest errors, email form stays usable | Met | e2e error texts are plain, focus stays on the button, no codes |
| Launch default off, and server refuses when off | Met | `SIGNIN_METHODS` defaults to `['email']` in `public/js/config.js`; `PASSKEY_ENABLED` default false, production and staging env files are `false`; unit test "flag off ... fails closed" and the loader test; callables fail closed when rpId or origin is missing |
| Accessibility and mobile | Met | axe with AAA tags: zero violations on sign-in (idle and error), Security (empty, with passkey, confirm, cancelled, unsupported), home with nudge, 320px, dark; targets at least 44px; 40-character name wraps with no sideways scroll; `role=status` region announces progress (design note wording "Waiting for your device..."), `role=alert` for errors; focus moves to h1, new card, Remove button, list after each step; tab order pk, email, name, Send link |
| Parity and tests | Met | demo store has a fake flow driven by the virtual authenticator; unit, rules and e2e coverage listed in TEST-PLAN (R25 rows added) |

## Email-link flow unchanged
With the default flag the sign-in page is the email form only (R18 default specs pass: one primary button, no divider, no Google or phone requests). Existing R16 test (two credits, none added on second sign-in), keyboard order (email, name, Send link) and the Enter-submit test pass. With passkey on, Send link becomes secondary by design and still works.

## Abuse cases covered by existing tests
Replayed or expired challenge, challenge for another user, tampered origin or rpId, missing user verification, unverified or deleted member, counter rollback, caps, passkey added twice on one device ("This device already has a passkey for you..."), double click while waiting (`aria-disabled`, focus kept). No credits are touched, so no-credit and expired-job cases are not affected by this change.

## Blocking findings
None.

## Non-blocking notes
- N1 Staging check needed: that a Firebase session from `signInWithCustomToken` carries `email_verified` and the verified email, so R17 owner matching behaves as after an email-link sign-in; and that the function's service account may create custom tokens (ADR open point). Not testable here; both are in the RUNBOOK go/no-go.
- N2 Staging check needed: the client IP is taken from the last `x-forwarded-for` entry (the code says "confirm on staging"); wrong choice would weaken the per-IP caps.
- N3 Real-device test is still required before enabling passkeys on staging (R25 Launch default).
- N4 Rules test not run locally (emulator, CI only).
- N5 The requirement text names `#/account` and the buttons "Sign in with a passkey" and "Remove this passkey?"; the shipped screens use `#/security`, "Use passkey" and "Remove <name>?" per the design note. The product owner should update R25 wording to match, as was done for R23.
- N6 One unit test failure seen once while e2e ran in parallel, not reproduced (see Runs).
