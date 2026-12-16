# QA record: R16 welcome credits anti-farming (PR #91)

Verdict: PASS
Reviewed commit: 726640d41efdce6e74662e7e88c357c981b88e6c

Reviewer: qa-engineer (independent of the builder). Date 2026-12-16.

## Test runs
- `npm run check`: pass.
- `npm test`: 439 tests, 434 pass, 5 fail. The failures are R5 currency, static legal sync, R21 CSS, R25 per-environment env, R22 SITE_URL. The claim that these are local-only holds up for the first four types: R5, legal sync, R21 and R22 fail identically on a clean origin/main worktree. R25 env fails here because this Windows checkout has CRLF line endings (`i/lf w/crlf`) and the test splits on `\n`. With the three env files converted to LF the whole passkey test file passes (32/32). The R16 and R16 identity tests pass. None of the 5 touch this change.
- `npm run test:e2e` on my own static server (port 4173, stopped afterwards): 368 passed, 20 skipped, 0 failed. This includes the axe AAA, 390px and keyboard specs. No UI file changed, so no UI regression is expected and none was seen.

## Acceptance criteria (R16 wording in REQUIREMENTS.md)
| Criterion | Test / evidence | Result |
|---|---|---|
| Disposable domains and sub-domains get no gift | functions.test.mjs "disposable email domains get no gift..." (mailinator, mixed-case subdomain, yopmail) | OK |
| Writes no record, does not mark | same test: credits 0, `welcomed` not true, 0 ledger rows, 0 welcomeClaims | OK |
| Later verified real email on same account claims once | same test: x@x.com grants 2, a repeat grants nothing, credits stay 2 | OK |
| Daily cap is WELCOME_PER_DAY, default 100 | `defineInt('WELCOME_PER_DAY', {default: 100})`; cap test uses n=100 | OK |
| Cap logs `WELCOME_CAP_REACHED`, counts only | test asserts the warn line exists and the email local part is absent; payload is `{cap, grantedToday}` | OK |
| Cap marks nobody, returns `daily-cap` | test asserts reason and granted false; code path returns before any update; the existing "breaker" test shows a later grant works once there is room | OK |
| Param present in all environments | `WELCOME_PER_DAY=100` in local, staging and production env files (checked in diff) | OK |
| Stub supports defineInt | load-functions.cjs updated; all function tests run | OK |
| REQUIREMENTS.md wording matches behaviour | R16 line states all of the above accurately | OK |

## Blocklist probing (run directly)
- Blocked: mailinator.com, SUB.Mailinator.COM, deep.sub.guerrillamail.com, 10MinuteMail.com, `"a@b"@mailinator.com`, trailing-dot and trailing-space forms, sub.yopmail.com, cool.fr.nf and its children.
- Not blocked (correct): notmailinator.org, xmailinator.com, mailinator.com.evil.org, gmail.com, outlook.com, yahoo.com, yahoo.co.in, icloud.com, proton.me, protonmail.com, hotmail.com, rediffmail.com, fr.nf and anon.fr.nf (parent suffix only).
- 276 domains, all lowercase, none is a bare TLD, and 28 common mainstream providers I tried are absent from the list.
- `+tag` does not change the domain, so it is handled. The unit test covers it via normEmail.
- The check applies only when `email_verified === true`, so an unverified disposable address with a verified phone still claims by phone, which is the intended identity rule.

## Observations (non-blocking)
1. A user whose token carries a verified disposable email AND a verified phone is refused, even though the phone is a valid identity. They can fix this by changing the email to a real one. Acceptable for an anti-farming rule, but worth a line in the requirement if the owner prefers phone to win.
2. The blocklist is static and curated, so new disposable providers need a code change and deploy. Fine at current scale; the cap is the backstop.
3. The client ignores the `reason` field today, so a blocked person sees no message. Stated in the code comment; not an acceptance criterion.
4. Test hygiene: tests/unit/qa-r16-r18.test.mjs cannot run on its own locally (imports an https URL); this is unrelated and pre-existing.

## Result
Every R16 criterion has a passing test, the five failing unit tests are pre-existing or local-environment, and e2e is green. No blocking items.
