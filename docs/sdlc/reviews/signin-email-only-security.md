# Security review: email-only /signin (R18 flag, branch feat/signin-email-only)

Scope: `git diff main...HEAD`. Branch also carries R20/R21 work (home, mobile nav, docs) already reviewed separately. Auth-relevant change: `/signin` view in public/js/app.js, `SIGNIN_METHODS` in public/js/config.js, playwright.config.mjs, tests, docs.

Re-review after commit 01d96ed (email submit handler: clears #msg, disables submit while sending, ignores a second submit while disabled, re-enables on pending or error). Only app.js changed. The new code adds no interpolation: #msg and #err are set via textContent (the pending text includes `r.email`, set via textContent, so it cannot inject markup), escaping is unchanged, and the store.signIn call and server behaviour are unchanged. The disabled guard is a client-side double-submit convenience only; server-side limits are unchanged and are not relied on from it.

Checks run: `node scripts/secret-scan.mjs --all` (116 files clean); `npm test` (140 pass, 0 fail). No changes to functions, firestore/storage rules, firebase.json (CSP) or store-firebase.js/data.js.

## Verified
- Server controls untouched: welcome-credit registry, India-only phone rule, email_verified requirement and claimWelcomeCredits are not in the diff.
- The flag is display-only. `SIGNIN_METHODS` is read only by `signinMethods()` in app.js to decide which markup renders. It is client-visible, so anyone can edit it or call the SDK directly, but that grants nothing the server would refuse. Unknown values are ignored and empty falls back to email.
- Email-link flow, `/confirm`, `takeLinkError`/`linkMsg` handling and hash redirects are unchanged. `linkMsg` is still rendered through `esc()`. `fail()` uses textContent (only a constant string uses innerHTML). Error messages are not changed, so no new account-enumeration signal.
- No new inline script or style on /signin; the only index.html change is header markup for R21. CSP unchanged. With phone off, the reCAPTCHA verifier (created lazily in store-firebase.js) and Google calls are not made; a test asserts this.
- playwright.config.mjs: `PORT` defaults to 4173, so CI behaviour is unchanged. The `desktop` viewport widened 1200 to 1280, a test-only change. `withSigninMethods` only routes config.js inside the test browser.
- No secrets added.

## Findings
- HIGH: none.
- MEDIUM: none.
- LOW-1 (owner decision, Firebase console) Hiding Google and phone in the UI does not disable the providers. If they are enabled in the console, a direct SDK call can still use them. This is not a vulnerability: the same server-side rules apply (welcome-credit registry, India-only phone, email_verified). It does leave a larger abuse surface (SMS pumping on phone auth). Fix: disable the Google and phone providers in Firebase Auth for launch, and re-enable them with the RUNBOOK prerequisites when adding them back to `SIGNIN_METHODS`. If phone stays enabled, keep an SMS region allow-list (India only) and quota alerts.
- LOW-2 (carried, pre-existing) `j.id` is unescaped in data-report and apply hrefs in app.js. Use `esc(j.id)`.
- LOW-3 (hygiene) Confirm squash-merge so the transient node_modules symlink commits (see r21 record) do not reach main.

Verdict: PASS
