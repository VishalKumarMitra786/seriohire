# ADR 0003: Passkey sign-in (WebAuthn) next to the email link

Status: Implemented (PRs #47, #48), off by default and not yet enabled in any environment; the staging go/no-go check (RUNBOOK) is still to be run, and the answers to the questions at the end are assumed, not confirmed. Date: 2026-12-07. Requirement: R25 (open questions 7, 8, 9 in `docs/sdlc/REQUIREMENTS.md`).
Note: ADR-001 to ADR-005 live in `docs/sdlc/ARCHITECTURE.md`; 0001 is `0001-production-environment.md`, 0002 is `0002-public-counters.md`. When merging, add a one-line pointer in ARCHITECTURE.md and a row in COST-MODEL.md (other agents own those files, not touched here).

## Context
- R25: a member signs in with fingerprint, face or screen lock instead of waiting for an email link. The email link stays the way to create an account and the recovery path (R7, R18).
- Facts found in the code that shape the design:
  - Credits, the welcome gift and the owner switch all read the ID token claims `email` and `email_verified` from `req.auth.token` (`firebase/functions/identity.js` `identityKeys`, `owner.js` `isOwner`). Both fail closed when the claim is missing: no verified email means no welcome keys and no owner match.
  - `claimWelcomeCredits` is idempotent: `users/{uid}.welcomed` plus one `welcomeClaims/<hash of normalised verified email>` row. A second sign-in by any method on the same uid grants nothing.
  - The browser creates `users/{uid}` itself (rules: credits 0, role member). Functions never create users. A passkey path must never reach that create for a new uid.
  - All Functions are v2 callables in `asia-south1`, Node 22 (`firebase/functions/package.json`). Server-only collections use `allow read, write: if false`. The pattern for per-user daily caps already exists (`searchUsage`).
  - `firebase.json` CSP: `script-src 'self'` plus Razorpay, gstatic, apis.google.com, recaptcha; `connect-src` already has `*.cloudfunctions.net`, `*.run.app`, `*.googleapis.com`. Staging and production get separate rendered configs (ADR 0001, decision 5).
  - `SIGNIN_METHODS` in `public/js/config.js` is a committed constant (`['email']`), the same for both environments.
- Research (2026-12-07), what is and is not available:
  - Firebase Authentication does not offer passkey sign-in. The official reply in the firebase-js-sdk WebAuthn request (issue 2123) says "We don't currently support WebAuthn" and the team is "definitely interested" in the long term, with no date. The same thread says Google Cloud Identity Platform announced passkey support in private preview, not integrated into Firebase. The Google API discovery documents list an `identitytoolkit v2 accounts.passkeySignIn` resource with `start` ("Creates and returns the passkey challenge") and `finalize` ("Verifies the passkey assertion and signs the user in"), but I found no public guide, no pricing, no web SDK call and no release note for it. The Firebase release notes page I could read (about the first 100,000 of 512,000 characters, up to July 2026) has no passkey entry. Conclusion: not usable as a supported, documented feature today; it must not be a dependency. Re-check before building: if a documented, GA, web-SDK-supported passkey feature appears, supersede this ADR.
  - The supported route is the standard one: a WebAuthn relying party in our own backend, then the Admin SDK `createCustomToken(uid)` and `signInWithCustomToken` in the browser. Firebase documents that the signing service account needs `iam.serviceAccounts.signBlob` and that custom tokens expire after one hour. Corbado's Firebase page describes the same pattern.
  - Library: `@simplewebauthn/server` 13.1.1 on npm, MIT licence, about 257,000 weekly downloads, "Node LTS 20.x and higher" on npm and "Node LTS 22.x and higher" in its docs (we run Node 22). Server API: `generateRegistrationOptions`, `verifyRegistrationResponse`, `generateAuthenticationOptions`, `verifyAuthenticationResponse`; `expectedOrigin` and `expectedRPID` accept arrays; it returns `newCounter`. Not retrieved: last publish date, dependency list, install size. The developer must record `npm ls --omit=dev` for it and pin the exact version (see consequences).
  - Community packages `@firebase-web-authn/*` exist; the `functions` one shows a deprecation notice. Rejected.

## Decision

### 1. Architecture (cheapest sound option)
Own relying party in Cloud Functions with `@simplewebauthn/server`; a verified assertion yields a Firebase custom token for the EXISTING uid; no new paid service, no new secret, no new host.

- Six callables in a new file `firebase/functions/passkey.js` (pure logic, dependency-injected like `stats.js`) exported from `index.js`, v2, `asia-south1`, `maxInstances: 5`, `require('@simplewebauthn/server')` lazily inside the handler (keeps cold start of unrelated functions unchanged):
  - `passkeyRegisterOptions()`: signed in only.
  - `passkeyRegisterVerify({ ceremonyId, response, name })`: signed in only.
  - `passkeyAuthOptions()`: no sign-in required.
  - `passkeyAuthVerify({ ceremonyId, response })`: no sign-in required, returns `{ token }`.
  - `listPasskeys()` and `removePasskey({ id, signOutEverywhere })`: signed in only.
- Browser: a small own module `public/js/passkey.js` (about 80 lines: base64url helpers, `navigator.credentials.create/get`, JSON in and out). Not `@simplewebauthn/browser`: our CSP allows only same-origin scripts and the app has no bundler, so a vendored copy is more code to review than the helper. Third-party hosts: none.
- Sign-in sequence: `passkeyAuthOptions` -> browser `navigator.credentials.get` -> `passkeyAuthVerify` -> `signInWithCustomToken(token)` -> the existing post-sign-in code (which calls `claimWelcomeCredits`, a no-op for an existing member).
- The uid in the token always comes from the stored credential record, never from the request. The function then calls `admin.auth().getUser(uid)` and refuses unless the user exists, is not disabled, has an email and `emailVerified === true`, and `users/{uid}` exists and is not `deleted`. So `createCustomToken` can never create a new Auth user (it would if given an unknown uid) and can never run for an unverified email. The token carries one developer claim `passkey: true` (audit and step-up only; `email` and `email_verified` are NOT set by us, they come from the Auth user record).

### 2. Same account, no new welcome gift, owner switch unchanged
- A passkey can only be registered by a session whose token has `email_verified === true` and an `email`, so passkey is a convenience factor on the same verified email identity, not a new identity. A member with no verified email cannot add one (R25 Q9, proposed answer yes).
- Passkeys are not identity keys: `identityKeys` is unchanged and ignores them. No code path in the passkey functions touches `users/{uid}.credits`, `welcomed`, `welcomeClaims`, `welcomeDaily` or `ledger`. `claimWelcomeCredits` after a passkey sign-in sees `welcomed === true` and returns `granted: false`. If the ID token ever lacked `email_verified`, it returns `failed-precondition` (no gift). Either way no second gift.
- Owner switch: `isOwner` still needs `email_verified === true` and a matching email in the token. If the ID token minted from our custom token carries the user record's `email` and `email_verified` (expected, see "Cannot be verified here" item 1), owner behaviour is identical to an email-link sign-in. If it does not, the failure is closed (an owner would pay or be refused, never gain free posts).
- Contingency if the claim is absent on the real project (decide only after the staging check): add a small helper used by `ownerOf` and `claimWelcomeCredits` that, when `token.passkey === true` and the claim is missing, reads `admin.auth().getUser(uid)` once and uses `{ email, email_verified: emailVerified }` from the record. Do not add `email` or `email_verified` as developer claims (behaviour on conflict with the built-in claims is not documented).
- Fail-safe unit test: "a passkey token for an unverified or unknown uid is never minted" and "mint is called with exactly the uid from the credential record".

### 3. Registration (only when signed in)
- Preconditions: `req.auth`, `token.email_verified === true`, `users/{uid}` exists and not `deleted`, fewer than 10 passkeys for the uid (R25), `auth_time` within the last 15 minutes (recent sign-in; else the client says "For your safety, sign in again first" and offers the email link or a passkey sign-in). Rate limit 10 registration options per uid per hour.
- Options: `rpName: 'SerioHire'`, `rpID` from config, `user.id` = a random 32-byte handle stored in `passkeyUsers/{uid}` (never the uid, never the email), `user.name` = the verified email, `user.displayName` = the member's name (these show in the OS passkey picker; the member already knows them), `attestationType: 'none'`, `excludeCredentials` = the member's existing credential ids, `supportedAlgorithmIDs: [-7, -257]` (ES256, RS256; avoids the Ed25519 problem the docs mention on older runtimes and keeps the surface small), `authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }`, `timeout: 300000`. No `authenticatorAttachment`: platform authenticators, phone-by-QR (hybrid) and security keys all work.
- Verify: `verifyRegistrationResponse({ expectedChallenge, expectedOrigin, expectedRPID, requireUserVerification: true })`. On success store the credential (section 4). The challenge's `uid` must equal the caller's uid.
- Cancel on the device: the browser throws `NotAllowedError`; the client shows "No passkey was added" and writes nothing (the unused challenge expires).
- Name: member-supplied, 1 to 40 characters, plain text, defaults to "Passkey 1", "Passkey 2" (no user-agent sniffing, nothing about the device is stored).

### 4. Data model (all server-only; Admin SDK only)
Existing documents: no change. New collections, all `allow read, write: if false` in `firebase/firestore.rules`:

| Collection / doc | Fields | Notes |
|---|---|---|
| `passkeys/{sha256hex(credentialId)}` | `uid`, `credentialId` (base64url string), `publicKey` (Bytes), `counter` (int), `transports` (string[]), `deviceType` (`singleDevice` or `multiDevice`), `backedUp` (bool), `name`, `rpId`, `createdAt` (ms), `lastUsedAt` (ms or null), `disabledAt` (ms or null), `suspectAt` (ms or null) | Doc id is a hash so any credential id length fits the id limit; lookup by credential id on sign-in is one `get`. Listing a member's keys is `where('uid','==',uid).limit(10)` (automatic single-field index). |
| `passkeyUsers/{uid}` | `handle` (base64url, 32 random bytes), `created` | The WebAuthn user handle. Reused for every passkey of that member. Deleted with the account. |
| `passkeyChallenges/{ceremonyId}` | `challenge`, `type` (`reg` or `auth`), `uid` (reg only, else null), `rpId`, `origin`, `created` (ms), `expiresAt` (Timestamp) | `ceremonyId` = 16 random bytes, base64url, returned to the browser. Single use (section 5). |
| `passkeyUsage/{scope_key_bucket}` | `n`, `fails`, `expiresAt` (Timestamp) | Rate limit counters (section 8). |

- Firestore rules: add `match /passkeys/{id}`, `passkeyUsers`, `passkeyChallenges`, `passkeyUsage` each `allow read, write: if false;`. Rules tests: anonymous, signed in as the owner of the passkey, and an unrelated member can all NOT get, list, create, update or delete in any of the four; existing tests unchanged.
- Indexes: none composite. Add Firestore TTL policies on `passkeyChallenges.expiresAt` and `passkeyUsage.expiresAt` (declare as `fieldOverrides` with TTL in `firebase/firestore.indexes.json`, or set in the console; the developer confirms which the deploy tooling supports). TTL is hygiene only: expiry is also enforced in code on every read, so a late TTL sweep is harmless. No scheduled job is added (a fourth Cloud Scheduler job costs about $0.10 a month per ADR 0001).
- `deleteMyData` gains: delete the member's `passkeys` and their `passkeyUsers` doc (the Auth user is already deleted there). A rules/functions test covers it.

### 5. Authentication ceremony and challenge handling
- Discoverable-credential flow only ("usernameless"): `passkeyAuthOptions` returns options with `allowCredentials: []`, `userVerification: 'required'`, `rpId`, a 32-byte server challenge, `timeout: 300000`. The server stores the challenge under a random `ceremonyId` (type `auth`, uid null) and returns `{ ceremonyId, options }`. The browser shows the OS picker (or, with conditional UI, the autofill suggestion); the member picks an account; `passkeyAuthVerify` gets `{ ceremonyId, response }`.
- Why discoverable-only instead of username-first: no email is typed, so the server is never asked "does this email have a passkey?", which removes enumeration by construction (R25 "No account enumeration") and needs no per-email state. Cost: needs a discoverable credential, which is why registration requires `residentKey: 'required'`. Security keys without resident-key storage are not supported (stated in the UI help text).
- Single use: the challenge doc is consumed in a Firestore transaction (read, check exists, check `type`, check `expiresAt > now` and `created + 5 min > now`, for `reg` check `uid === caller`, then delete) BEFORE the signature is verified. A failed verification still burns the challenge, so a stolen `ceremonyId` cannot be retried against a different response. A second use finds nothing and fails with the generic error.
- Binding: stored `rpId` and `origin` are compared with the server config; the library is called with `expectedChallenge`, `expectedOrigin` (single-element list from config), `expectedRPID` (single value), `requireUserVerification: true`. The library also checks the `rpIdHash`, the origin and `type` inside `clientDataJSON`, the user-present and user-verified flags and the signature.
- After the library verifies: check `response.userHandle`, when present, equals the stored `passkeyUsers/{uid}.handle` for the credential's uid (spec requirement); check `disabledAt` is null; compare counters (section 7); update `counter`, `lastUsedAt`, `backedUp`; then the checks in decision 1 (`getUser`, `users/{uid}`); then mint.

### 6. rpId and origin per environment (no cross-accept)
Server config comes from non-secret function params (`defineString`) set in per-project env files (`firebase/functions/.env.seriohire-staging`, `.env.<production project id>`; the file names follow the project ids, so a staging deploy can never read production values):

| Param | Staging | Production |
|---|---|---|
| `PASSKEY_RP_ID` | `seriohire-staging.web.app` | `seriohire.com` |
| `PASSKEY_ORIGIN` | `https://seriohire-staging.web.app` | `https://seriohire.com` |
| `PASSKEY_ENABLED` (`defineBoolean`) | `true` once Vishal approves staging | `false` until launch decision |

- Exactly one origin per environment. `seriohire-staging.firebaseapp.com` and `www.seriohire.com` are NOT accepted: `www` redirects to the apex (ADR 0001), and the `firebaseapp.com` host is the auth domain, not where members sign in. The client hides passkey UI unless `location.origin` equals the origin the server will accept (client constant `PASSKEY_ORIGIN` in the rendered `config.local.js`, or compared against the options' `rpId`), so a member on the wrong host sees only the email link.
- No cross-accept, three independent walls: (a) different Firebase projects, so separate Firestore, so a staging credential id does not exist in production; (b) the authenticator signs over the `rpIdHash` of `seriohire-staging.web.app` and the browser refuses to use an rpId that is not a suffix of the page's domain, so a staging credential cannot even be asserted for `seriohire.com`; (c) the server compares `expectedRPID` and `expectedOrigin` from its own env. A unit test asserts that the staging params contain no `seriohire.com` host and the production params contain no `web.app` or `staging` host (same idea as the CSP test in ADR 0001), and a verify test fed an assertion for the other rpId returns `verified: false`.
- Consequences of the rpId choice (Vishal's question 8): a passkey made on staging does not work on production and vice versa (accepted, they are different member bases anyway). The production rpId is the registrable apex `seriohire.com`; if the domain is ever changed all passkeys become unusable and members fall back to the email link. Choosing the apex also means a future `app.seriohire.com` could use the same passkeys.
- Local dev and the Playwright run use `PASSKEY_RP_ID=localhost` and `PASSKEY_ORIGIN=http://localhost:4173` via the emulator env file; production and staging env files must not contain them (the unit test covers that).

### 7. Counters, clone detection, attestation
- Attestation: `none`. We do not need to know the authenticator make or model; `none` avoids the metadata service, certificate chains and a privacy cost. Enterprise attestation is out of scope (R25).
- Counter policy (from the library docs): store `counter` at registration; on each sign-in pass the stored value in and save `authenticationInfo.newCounter`. Many authenticators (Touch ID, synced passkeys from Apple or Google) always return 0; for those the check is skipped by the library when both are 0, so counters alone are weak evidence. If the stored counter is above 0 and the new one is not greater, treat as a possible clone: reject the sign-in with the generic error, set `suspectAt` and `disabledAt` on that credential, and `console.error('PASSKEY CLONE SUSPECTED', hash-of-id, uid)` for the log alert (same style as `UNMATCHED PAYMENT`). The member sees only "That did not work. Send yourself a sign-in link" and can re-add a passkey after signing in by email. We store `backedUp` and `deviceType` from the response flags for the member's list ("Synced" or "This device only"), not for decisions.
- Synced (multi-device) passkeys are allowed. Device-bound-only would block most phones' default behaviour and push members to the email link, which defeats R25.

### 8. Rate limits and abuse (App Check is a later item)
- `maxInstances: 5` on all six functions is the hard brake on cost.
- Per IP (hash of the client IP plus the date, truncated; derived from `req.rawRequest`; the developer must confirm on staging which header value is the real client address behind Google's front end and use the entry Google appends, never a client-supplied leftmost value): `passkeyAuthOptions` 30 per hour; failed `passkeyAuthVerify` 10 per hour, after which the response is the same generic error without doing any crypto. Per credential: 20 failed verifies per day, then `disabledAt` is set (member re-adds after email-link sign-in). Per uid: 10 registration options per hour, 10 passkeys max, 20 removals per day.
- Global circuit breaker: 5,000 `passkeyAuthOptions` per day, then the generic error and a `console.error('PASSKEY DAILY CAP')` (same idea as `WELCOME_PER_DAY`; at the "Busy" row of COST-MODEL.md, 5,000 logins a day is already a large share of members, adjust upward if real traffic needs it).
- Counters live in `passkeyUsage`, written in the same transaction that creates the challenge (one extra write per sign-in).
- Honest limit: per-IP caps do not stop a distributed attacker, but an attacker gains nothing by guessing, because a valid assertion needs the private key held by an authenticator and a one-time challenge. The risk that remains is cost (invocations and a few writes), bounded by the caps above and `maxInstances`. App Check (ADR 0001, item 9) will cut it further.
- The hashed IP is still personal data (an IPv4 space is small enough to reverse a plain hash); it lives at most about two days (TTL) and the privacy text says so.

### 9. Errors and account enumeration
- Every failure of `passkeyAuthVerify` (unknown credential, wrong signature, expired or reused challenge, disabled credential, counter rollback, unverified or deleted account, rate limit, flag off) returns the same `HttpsError('unauthenticated', 'That did not work. Try again, or send yourself a sign-in link.')` with no detail field. Details go to server logs only (never the token, never full credential ids or IPs).
- `passkeyAuthOptions` has an identical shape for everyone and takes no input, so nothing about any account can leak.
- The client maps `NotAllowedError` (cancel or timeout), `NotSupportedError`, `InvalidStateError` (already registered) and the server error to the plain messages required by R25, with the email-link form always usable. If `PASSKEY_ENABLED` is false the callables return the same generic `unauthenticated` (sign-in ones) or `failed-precondition` "Passkeys are not available right now." (registration ones, which only a signed-in member can reach).

### 10. Listing, revoking, lost device
- Account page `#/account` calls `listPasskeys()` and shows name, date added, last used, "Synced" or "This device only". The response never includes the public key, credential id or counter.
- `removePasskey({ id, signOutEverywhere })`: the server checks the doc's `uid` equals the caller (a mismatch returns the same not-found shape), requires `auth_time` within 15 minutes, deletes the document (the next sign-in with it fails immediately), and when `signOutEverywhere` is true also calls `admin.auth().revokeRefreshTokens(uid)`. Honest limit: already issued ID tokens stay valid up to about an hour, and callables do not check revocation by default, so this ends sessions within an hour, not instantly; the account page says "within an hour".
- Lost device: the sign-in page says "Lost your device? Send yourself a sign-in link." The email link signs the member in as the same uid; they remove the lost passkey, optionally sign out everywhere, and add a new one. A passkey is therefore never stronger than the member's email account (recovery path): this is stated in the privacy and help text, not hidden.
- Deleting the account removes passkeys (section 4).

### 11. Client behaviour, flag and browser support
- Flag (R25 "Launch default"): `'passkey'` is added to the allowed values of `SIGNIN_METHODS`; the committed default stays `['email']`. The passkey UI shows only when the list includes `'passkey'` AND WebAuthn is usable AND the origin matches. The server has its own `PASSKEY_ENABLED` and refuses when false, so a stale client cannot use it.
- Per-environment rollout needs a per-environment list, but `config.js` is committed and shared. Decision: `config.js` reads an optional `SIGNIN_METHODS` export from the gitignored `config.local.js` (already rendered per environment by the deploy workflows from `FIREBASE_WEB_CONFIG`; the list is not a secret, so a GitHub environment variable `SIGNIN_METHODS` per environment is enough). If absent, the committed default applies. Staging then has `['email','passkey']` and production has `['email']` until launch. Server `PASSKEY_ENABLED` is set the same way per project (env files above).
- Detection: `window.PublicKeyCredential` must exist. Show "Use fingerprint or face next time" only when `PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()` resolves true. Show "Sign in with a passkey" when `PublicKeyCredential` exists (a phone can serve it by QR code). Hide everything otherwise: no error, no empty space (R25). Conditional UI: when `PublicKeyCredential.isConditionalMediationAvailable()` is true, start `navigator.credentials.get({ mediation: 'conditional', ... })` on the sign-in page and put `autocomplete="username webauthn"` on the existing email input, with an `AbortController` cancelled when the member submits the email form, presses the passkey button (modal flow) or leaves the page. The explicit button is always shown, so conditional UI is an extra, not the only way (accessibility: nothing depends on an autofill popup).
- These UI details come from the WebAuthn specification and general knowledge; I could not re-open web.dev or MDN in this session (the fetch was refused), so the developer must check them against MDN and caniuse before building. Browser support percentages are not quoted here for the same reason.
- Accessibility: the passkey buttons are real text buttons, 44px targets, progress and results go through the existing polite status region, focus returns to the button or the new list row after each step; the OS prompt itself is outside our control and not testable in axe.

### 12. CSP and hosting
- No new hosts. WebAuthn is a browser API, not a network request. `signInWithCustomToken` and the callables use hosts already in `connect-src` (`*.googleapis.com`, `*.cloudfunctions.net`, `*.run.app`). `public/js/passkey.js` is same-origin so `script-src 'self'` covers it. No `Permissions-Policy` change is needed (the app embeds no cross-origin frames that call WebAuthn; the Razorpay frame is unrelated). The developer confirms with the CSP unit test and one staging run, and the existing per-environment CSP test must stay green.

### 13. IAM and operations
- `createCustomToken` signs through the IAM Credentials API unless a key file is used (never, per CLAUDE.md). One-time step per project: enable `iamcredentials.googleapis.com` and grant the functions runtime service account `roles/iam.serviceAccountTokenCreator` on itself. Add to `docs/sdlc/RUNBOOK.md` and `PRODUCTION.md`; do it on staging first. This is a narrow grant on one service account, not a project-wide role, and the deploy service account does not need it. Without it `passkeyAuthVerify` fails after a successful verification with a generic error (logged as `PASSKEY MINT FAILED`).
- Log lines to alert on (same approach as payments): `PASSKEY CLONE SUSPECTED`, `PASSKEY MINT FAILED`, `PASSKEY DAILY CAP`.

### 14. Test strategy
- Unit (`npm test`, no emulators), against `firebase/functions/passkey.js` with the store and library injected: challenge expired, challenge reused, challenge of the wrong type, registration challenge used by a different uid, failure still burns the challenge; counter rollback disables the credential; identical error for unknown credential, bad signature and disabled credential; token minted for the credential's uid only, never for an unverified, disabled or deleted user and never for an unknown uid; no write to `users`, `welcomeClaims`, `ledger`; limit of 10 passkeys; recent-sign-in requirement; per-IP and global caps; flag off refuses; staging and production param sets do not contain each other's hosts; rules test for the four collections. A crypto test using a software authenticator built with `node:crypto` (ES256 key, authenticator data, `none` attestation) that drives the real `@simplewebauthn/server` verify path for one registration and one assertion, plus tampered origin, rpId, flags and signature cases.
- Demo store parity (R25): a fake passkey store in `public/js/store.js` (a localStorage list, the same challenge rules, `navigator.credentials` stubbed in tests) so the UI and axe runs need no Firebase.
- E2E (`npm run test:e2e`, Chromium only): Playwright with a CDP session, `WebAuthn.enable`, then `WebAuthn.addVirtualAuthenticator` with protocol `ctap2`, transport `internal`, `hasResidentKey: true`, `hasUserVerification: true`, `isUserVerified: true`, `automaticPresenceSimulation: true`. Covers: add a passkey, sign out, sign in with it (button, then conditional UI), remove it, cancel path, unsupported browser (delete `window.PublicKeyCredential` with `addInitScript`), flag off, plus axe with the AAA contrast rule on the account page and sign-in page in light and dark. One end-to-end run against the Firebase emulators (Auth, Firestore, Functions) with `PASSKEY_RP_ID=localhost` proves the real ceremony and library together. Firefox and WebKit have no equivalent CDP, so they only get the "hidden when unsupported" and flag tests.
- Staging, manual, on real devices, written into the QA record: see the next section.

### 15. Cannot be verified in the sandbox (honest list)
1. The most important one: that on the REAL Firebase Auth service an ID token obtained with `signInWithCustomToken` for an existing user carries that user's `email` and `email_verified: true`. Firebase's own pages I could read do not state it (the reference only says both fields are optional). The Auth emulator may behave differently. This is the go/no-go gate: check on staging with a real email-link account before enabling anything, then call `ownerCheck` and `claimWelcomeCredits` after a passkey sign-in. If missing, use the contingency in decision 2.
2. That the runtime service account can sign (`iamcredentials` API enabled, token creator binding), and whether the IAM Credentials API is billed (I did not find a price; I expect none for this volume, unconfirmed).
3. Real authenticators and sync: Touch ID, Windows Hello, Android biometric, Google Password Manager, iCloud Keychain, hybrid (phone by QR code), security keys; real counter values; whether those authenticators return `userHandle`.
4. Conditional UI (autofill) in Safari, Firefox, Samsung Internet and Android Chrome; in-app browsers and WebViews (Instagram, WhatsApp) that may lack WebAuthn; screen reader and keyboard behaviour around the OS prompt.
5. `rawRequest` client IP behind Google's front end; Firestore TTL timing; real cold start and memory of the library on Node 22 in `asia-south1`; real Firestore and Functions cost on the bill (estimates below).
6. Library facts I could not read: publish date, dependency list, advisories (the Snyk page was in search results but not opened). The security reviewer must run `npm audit` and check these.
7. That the `www` redirect and the apex are configured as ADR 0001 says (production does not exist yet).

## Options considered
| Option | Verdict |
|---|---|
| A. Native Firebase Authentication / Identity Platform passkeys | Not available as a documented, supported feature (official reply: not supported; Identity Platform private preview; an undocumented REST resource exists). Cannot be a dependency. Revisit when GA with web SDK support. |
| B. Own WebAuthn relying party in Functions + custom token (chosen) | No new service, small cost, full control of same-uid rule. We own the verification flow (mitigated by a maintained, MIT library). |
| C. Third-party passkey service (Corbado and similar) | Rejected: new vendor and paid plan (needs its own ADR under the cost guardrail), member data leaves our project. |
| D. Hand-written WebAuthn verification with `node:crypto` | Rejected: CBOR and COSE parsing and flag checks are the part that goes wrong; use the maintained library. |
| E. Community Firebase extension `@firebase-web-authn/*` | Rejected: deprecation notice on one package, extra moving parts. |
| F. Username-first (email, then passkey) | Rejected: leaks whether an email has a passkey unless padded with fake options; adds per-email state. Discoverable credentials avoid the problem. |
| G. Device-bound keys only (no synced passkeys) | Rejected: most members would fall back to the email link. |
| H. Passkey as the only credential (no email) | Out of scope (R25). |

## Consequences
- Good: no new paid service, no secrets, no new hosts or CSP changes; same uid, same verified email identity; welcome gift and owner switch are structurally unreachable from the passkey code; enumeration-free by design; the email link remains the recovery path.
- Cost of the change: six callables, one new module and tests, four server-only collections plus rules, TTL policies, a small client module and account page, demo-store parity, one IAM binding per project, per-environment env files and a config override for `SIGNIN_METHODS`.
- Risk: the custom-token claim behaviour (section 15, item 1). Mitigated by the staging gate and the documented contingency; failure mode is closed.
- Risk: a passkey is only as safe as the email account used for recovery and as the member's device unlock; stated honestly.
- Risk: rpId lock-in to the domain; accepted.
- Risk: supply chain of one new production dependency (and its sub-dependencies). The developer pins an exact version, records the dependency list and install size in the PR, runs `npm audit`, and the security reviewer signs off (security record required: auth).
- Risk: sessions from a lost device live up to about an hour after revocation (Firebase behaviour).
- No Firestore backups are planned (ADR 0001 open risk): losing `passkeys` only sends members back to the email link, so passkey data is not worth a backup on its own.

## Cost impact (prices checked 2026-12-07; Rs 88 per $1, same as ADR 0002; upper bounds)
Sources: `firebase.google.com/pricing` (Cloud Functions: no cost up to 2M invocations a month then $0.40 per million, 400K GB-seconds free; Authentication: no cost up to 50K MAUs) and `cloud.google.com/firestore/pricing` (reads $0.03, writes $0.09, deletes $0.01 per 100,000; free quota per day 50,000 reads, 20,000 writes, 20,000 deletes; the page shows one table and no Mumbai-specific rate, so treat as an upper bound). I could not read the per-GB-second compute price (the pricing page fetch was refused), so compute is bounded by the free tier below, not priced.

One passkey sign-in (2 invocations, about 4 reads, 3 writes, 1 delete):
| Item | Price | Rs |
|---|---|---|
| 2 callable invocations | $0.40 per million | about 0.00007 |
| about 4 document reads (challenge, credential, `users`, rate counter) | $0.03 per 100,000 | about 0.0001 |
| 3 writes (challenge with rate counter, credential counter and last used) | $0.09 per 100,000 | about 0.00024 |
| 1 delete (challenge consumed) | $0.01 per 100,000 | about 0.00001 |
| Total | | about Rs 0.0004 |

- Compute: about 0.2 GB-seconds per sign-in (2 calls, 256 MiB, about 0.4 s each, an estimate to be measured on staging). The free 400K GB-seconds a month covers about 2 million sign-ins; beyond that, check the compute price on the Cloud Run functions pricing page before the numbers matter.
- Registration: about 6 reads and 4 writes plus 2 invocations, about Rs 0.0005 once per passkey. Listing: up to 10 reads, only when the account page opens.
- Fixed: none. No new secret, no Scheduler job (TTL replaces a cleanup job), no extra MAU (same uid). Storage: about 0.5 KB per passkey, negligible. Identity Platform bills MAUs; a passkey sign-in is the same member, so no change. It also removes the cost of a phone SMS code (Rs 6 each, ADR 0001) for members who would otherwise use phone sign-in.
- Against the guardrail: a sign-in is not itself a paid action, and even charged entirely to one paid action it is under 0.1% of Rs 0.5. At launch scale everything sits inside the daily free quotas (Rs 0). COST-MODEL.md "Busy" row: 500,000 sign-ins a month would add about Rs 200 at the upper-bound Firestore and invocation prices (about Rs 0.0004 each), compute still inside the free tier.
- No new paid service, so no extra approval is needed under the cost guardrail; the new npm dependency is free (MIT).

## Data-protection notes for the privacy page (owner to turn into text)
- What we store per passkey: credential id, public key, sign-in counter, transports, device type and backed-up flag, a name the member chose, created and last used times, linked to the account. We never receive or store fingerprints, face data or the screen-lock secret; they stay on the member's device or password manager.
- Short-lived technical data: a random one-time challenge (about 5 minutes) and a hashed IP address plus counters for rate limiting (about 2 days, then deleted automatically).
- Purpose: signing in and protecting against abuse. Legal basis and the processor (Google Cloud, same as the rest of the app) are unchanged; no new processor.
- Deleting the account deletes the passkeys. Removing a passkey on the account page deletes its record at once.
- The privacy and terms text must be updated (R22 already flags it as out of date), and must say the email link is the recovery route.

## Questions for Vishal
1. Approve the design and the one new npm dependency (`@simplewebauthn/server`, MIT), with a hard go/no-go on the staging email-claim check before anything is enabled? (Recommended: yes.)
2. Relying-party ID: `seriohire.com` for production and `seriohire-staging.web.app` for staging, no sharing, passkeys made on one do not work on the other and would stop working if the domain ever changed. OK? (R25 Q8; recommended: yes.)
3. Adding or removing a passkey needs a sign-in within the last 15 minutes, and a member without a verified email cannot add one or be asked to verify again (R25 Q9; recommended: yes to both).
4. Allow synced passkeys (Google or Apple password manager), not only keys bound to one device? (Recommended: yes.)

## Implementation notes (developer, 2026-12-07)
Where the build differs from, or settles, the text above:
- Library pin: `@simplewebauthn/server` is pinned at exactly 13.3.3, not 13.1.1. `npm audit` flags every version up to 13.3.1 for GHSA-6hxq-p678-4hr2 (low: attestation certificate chains are not verified to a trust anchor on registration); we use attestation `none`, so it does not apply, but 13.3.3 is the non-major fix and costs nothing. Version 14 (2026-09) was not taken: the ADR research covered 13.x only.
- Route: the page is `#/security` (the design note), not `#/account`.
- Per-environment settings: `.env.*` files are gitignored, so the committed templates are `firebase/functions/env/{staging,production,local}.env` and the RUNBOOK copies one to `.env.<project id>` before deploy. The web side reads `SIGNIN_METHODS` and `PASSKEY_ORIGIN` from the gitignored `config.local.js` (committed default `['email']`, no origin).
- Counter policy: the library is called with stored counter 0 so that its own counter check never throws; our check (`stored > 0 and new <= stored` disables the credential and logs `PASSKEY CLONE SUSPECTED`) is the only one.
- The client does NOT call `ensureUser` or `claimWelcomeCredits` after a passkey sign-in (the server guarantees the profile exists; the browser never creates one on this path).
- Not built: "Sign out everywhere" has no checkbox on the Security page (the server supports `signOutEverywhere`; the design note shows no such control), and the Synced / This device only label is not shown (also absent from the design note). Both are small follow-ups if the owner wants them.
- Dependency list recorded in the PR (`npm ls --omit=dev`): 8 packages under the library (`@hexagon/base64`, `@levischuck/tiny-cbor`, `@peculiar/asn1-android`, `-ecc`, `-rsa`, `-schema`, `-x509`, `@peculiar/x509`, plus their `asn1js`, `pvtsutils`, `pvutils`, `tslib`); about 4 MB installed.
