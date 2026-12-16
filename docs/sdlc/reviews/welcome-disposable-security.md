# Security review: R16 welcome credits, disposable email block (PR #91)

Verdict: PASS

Reviewed commit: 726640d41efdce6e74662e7e88c357c981b88e6c

Scope: firebase/functions/index.js (claimWelcomeCredits), firebase/functions/disposable-domains.js, identity.js (unchanged, read), env files, tests/stubs/load-functions.cjs, tests.

## What was checked and held
- Credits change only server side: the only credit write is the `increment` inside the existing Firestore transaction in the Cloud Function. No rules, client or Storage change in this diff.
- Double grant / race: unchanged transaction reads user, claim keys and day counter, then writes flag, claim keys, counter and ledger row (`welcome_<uid>`, fixed id) together. Concurrent calls on one uid or one identity serialise on those reads. The `welcomed` flag, claim keys and fixed ledger id give idempotence.
- Disposable early return happens before any read or write, so it writes nothing and cannot burn a person. Different-provider bypass on the same uid cannot double grant: a later verified real email or Indian phone claims once, then `welcomed` and the claim keys stop repeats. A token with a disposable verified email plus a verified phone is refused (conservative, not an exploit).
- Unverified email: skips the disposable branch but produces no identity key, so with no phone the call fails with failed-precondition. No gap.
- Matching: lowercased, trimmed, one trailing dot stripped, parent-domain walk (sub.mailinator.com blocked), `notmailinator.org` and `gmail.com` not blocked. Plus tags and Gmail dots do not affect the domain. Tested by hand: `A@MAILINATOR.com`, `mailinator.com.`, `mailinator.com..`, trailing space all blocked. Punycode (`xn--`) and fullwidth variants are not equal to a listed ASCII domain, but they are different domains that Firebase must verify by mail delivery, so this is not a bypass of the list, just a not-listed domain (see residual risk 1).
- Logging: the only new log is `WELCOME_CAP_REACHED` with `cap` and `grantedToday` numbers. No email, uid or hash. Unit test asserts the email is absent.
- Param and env files: `defineInt('WELCOME_PER_DAY', default 100)` and `WELCOME_PER_DAY=100` in local, staging and production env files. Non-secret, matches the existing pattern. Test stub gained `defineInt` only (test-only, loaded by tests, not shipped).
- Secrets: `node scripts/secret-scan.mjs` reports 274 files clean. The blocklist holds public domain names only.
- Tests: `node --test` over tests/unit gives 439 tests, 434 pass, 5 fail. The same 5 are unrelated to R16 (R5 currency, static legal pages, R21 CSS, R25 per-environment env files, R22 SITE_URL). The env-file ones fail locally because the Windows checkout has CRLF endings and the regexes expect LF (seen in the assertion output). Unmodified main also fails R5, legal pages, R21 CSS and R22 SITE_URL when run in a scratch worktree (its R25 tests could not load there because of a symlinked node_modules, so that one was checked on the PR branch only). The new R16 tests pass. `npm test` itself does not expand the glob in this shell, so tests were run with the glob expanded by the shell.

## Findings (ranked)
No high or medium blocking findings.

Low 1. Residual: farming with a non-listed domain. An attacker with their own domain (catch-all) or any provider not in the list can mint unlimited verified emails, 2 credits each, until the daily cap. The list is a speed bump, not a wall. Mitigated by the cap (100 grants a day, 200 credits, about Rs 2,000 of free credit at most) and by identity normalisation. Fix if abused: add a domain-age or MX heuristic, require phone for the gift, or lower the cap.

Low 2. Residual: cap exhaustion denies real users for the day. Anyone able to farm per point 1 can fill the 100-a-day cap and block genuine new members (they are not marked and retry at a later sign-in; the client ignores the `daily-cap` reason today, so they get no message). The cap was halved from 200 to 100, which makes this slightly easier. This is a known and accepted trade-off of a circuit breaker (R16 text now says users are retried the next day), but R16 does not name the deliberate-exhaustion case. Suggested follow-up: add one sentence to R16 or the RUNBOOK, wire an alert on `WELCOME_CAP_REACHED`, and show the user a message for `daily-cap`.

Low 3. Residual: normalisation only collapses Gmail dots and `+tags`. Other providers' dot or alias tricks (and custom domains) give extra identities. Pre-existing, not changed by this PR.

Low 4. Info: once the cap is hit, each blocked call logs one warning line (log volume only, needs an authenticated account).

Low 5. Info: the response `reason: 'disposable-email'` tells the caller the domain is listed. Harmless, it only reveals the caller's own address status.

Residual risks are listed plainly above; none lets a user gain credits without server checks, double grant, or leak PII.
