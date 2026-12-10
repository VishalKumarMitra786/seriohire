# Test plan

| Level | Tool | Covers |
|---|---|---|
| Unit | node:test | screenText rules, currency conversion, SEO renderers, store rules (caps, expiry, reports) |
| E2E | Playwright | R1-R3, R5, R6 flows on mobile and desktop |
| Accessibility | axe-core (WCAG 2.2 AA) | every screen, light and dark, zero violations |
| Rules | Firebase emulator (planned, Sprint 1) | R4, R7 Firestore and Storage rules |
| Search quality | golden queries (planned, Sprint 3) | R9 ranking vs keyword baseline |
| Security | security-reviewer checklist | each release |
| Smoke | Playwright against staging | after each deploy |

Traceability: each test names its requirement ID (for example "R6 blocks links").

## Coverage additions (test/coverage-gaps)
| Area | File | Tests | How it runs without a backend |
|---|---|---|---|
| Firebase data layer (R2, R4, R9): error mapping, keyword fallback, anonymous search, getJob permission errors, checkout success/cancel/payment.failed/timeout | `tests/unit/store-firebase.test.mjs` | 11 | Node loader hook (`tests/stubs/register.mjs`, wired into `npm test`) maps gstatic SDK URLs to `tests/stubs/firebase-sdk.mjs` |
| Cloud Functions (R1, R2, R4, R6, R9): webhook (405, bad signature, unmatched, replay = one ledger row), createOrder, searchJobs, createJob, applyToJob | `tests/unit/functions.test.mjs` | 14 | `tests/stubs/load-functions.cjs` intercepts `Module._load` and supplies in-memory firebase-admin, firebase-functions and razorpay |
| Error screen and resilience: failing data layer, Try again, init() throws | `tests/e2e/errors.spec.mjs` | 3 | Playwright routes `js/data.js` to a stub store |
| Double submit (R1, R2): Post job, Submit application | `tests/e2e/errors.spec.mjs` | 2 | Demo store slowed by 400 ms so the second click lands mid-flight |
| Keyboard-only: sign in, buy, post, apply (file attach is set directly; native chooser cannot be keyed in automation) | `tests/e2e/errors.spec.mjs` | 1 | Demo mode |
| Dark-mode axe: home, wallet | `tests/e2e/errors.spec.mjs` | 1 | `colorScheme: 'dark'` |
| Wallet pay buttons disabled during payment (R4) | `tests/e2e/errors.spec.mjs` | 1 | Stub store with a pending `testCheckout` |
| Public counters (R23): jobsPosted per accepted post, scam/no-credit posts not counted, owner-free counted, applicants once per person on the first application (refusals and request fields count nothing), Offered once per application, ownership and input validation of `setApplicationStatus`, backfill once, re-run and dry run | `tests/unit/stats.test.mjs` | 14 | Same fake DB; blind increments are applied by the stub |
| Public counters client (R23): demo store parity, applicants once per person, migration, Firebase store one read and 10-minute cache, null on failure, `setStatus` via callable, card view and markup (0, 1, many, bad data) | `tests/unit/stats-client.test.mjs` | 12 | Firebase SDK stub |
| Public counters rules (R23): `stats/public` get only, no list or writes, `statsMeta` closed, no client write of applications or of the `applicantCounted` flag | `tests/rules/firestore.rules.test.mjs` | 4 added, 2 changed | CI only (needs the emulator) |
| Site totals cards (R23): home page only (visitor and member), states, zero never shown, slow read with CLS 0 at 320, 390, 1280, axe AAA light/dark, 200% text, end to end counting | `tests/e2e/stats.spec.mjs` | 17 (desktop project only) | Demo mode; viewports set in the test |
| Passkey server (R25): challenge once/expiry/type/uid binding, failed check burns it, origin/rpId/UV/signature tampering, identical errors, counter rollback, no mint for unverified/disabled/deleted/unknown users, no write to users/welcome*/ledger, caps, flag off fails closed, remove, deleteMyData, env templates | `tests/unit/passkey.test.mjs` | 33 | Real `@simplewebauthn/server` plus a `node:crypto` software authenticator (`tests/helpers`); in-memory Firestore |
| Passkey client (R25): helpers, availability rules, demo ceremony, Firebase store calls (no profile create, no welcome call) | `tests/unit/passkey-client.test.mjs` | 7 | Firebase SDK stub |
| Passkey rules (R25): four server-only collections closed to anonymous, owner and other members | `tests/rules/firestore.rules.test.mjs` | 1 added | CI only (needs the emulator) |
| Passkey screens (R25): add, sign in, cancel, duplicate, remove and confirm, nudge, unsupported, flag off, autofill, axe AAA at 320, 390, 1280, light and dark | `tests/e2e/passkey.spec.mjs` | 17 (x2 projects) | Chromium CDP virtual authenticator; demo store |
| Legal pages (R22): text matches the code (limits, prices, free use, retention, processors, deletion), business details, refund sentence, static pages in sync; axe incl. AAA contrast and 320px reflow | `tests/unit/legal.test.mjs`, `tests/e2e/legal.spec.mjs` | 11 unit, 13 e2e (x2 projects) | Reads function source; no emulator |
| Workflow hardening (R22): actions pinned to commit SHAs, Dependabot for actions, production secrets step refuses a non-live Razorpay key id without printing it | `tests/unit/prod-workflows.test.mjs` | 3 added | Runs the step in bash |
| Invited applications and job files (R13, R22): real invite then apply is free twice then 1 credit; no balance needed for a free one; storage rules never allow listing | `tests/unit/functions.test.mjs`, `store-firebase.test.mjs`, `storage-rules.test.mjs` | 3 added | Rules checked as text; no Storage emulator |

| Owner import, first slice (R26): owner only, switches and placeholder secrets, publish hidden until accepted, fixed email text, retry cannot deliver twice, N1, N3, N5, N6, limits, consent, screening, held applications and invitations, remove link, removal and refund once, claimed posts untouchable, account deletion, housekeeping and 12-month deletion, server pages, demo parity | `tests/unit/import.test.mjs` | 35 | Real functions on the in-memory database; `fetch` replaced by a fake provider, so no email is sent. The stub now refuses a read after a write in a transaction |
| Owner import rules (R26): six server-only collections; the browser cannot set import marks, open a pending post or read a held application | `tests/rules/firestore.rules.test.mjs` | 2 added | CI only (needs the emulator) |
| Owner import screens (R26): link and form for the owner only, switched off, publish and confirm, send failure, label, held application, invite refusal, remove page, bad link, 320px with 200% text, light and dark, axe AAA | `tests/e2e/import.spec.mjs` | 11 (x2 projects; 2 desktop only) | Demo store |

| Owner import claim and the 10-day return (R26 parts 3 and 4): claim check (verified address, active account, titles only), claim moves the post, held applications and invitations, stop-only tokens, address deleted; N2 (90-day window), N3 (expired before files go), N4 (claimant checked per row); own application closed and refunded once; interrupted move finished; "Not mine"; switches off and spend pause; activity mail (fixed text, own links, 1 a day, 5 in all, shared budget, 50 and 90 a day caps, refused send gives the slot back, never blocks applying); ten-day pass (single refund, free ones, deleted applicant, failed file delete retried, claimed first); closed, report-hidden and expired jobs; `+tag` stop and limit; paged list; 12-month scrub of an unclaimed post; legal text matches the code | `tests/unit/claim.test.mjs`, `tests/unit/legal.test.mjs` | 27 + 1 | Same harness as above; the stub gained `onDocumentCreated` |
| Claim rules (R26): the claimant reads the moved application and invitation, the account that added the post does not, no client write | `tests/rules/firestore.rules.test.mjs` | 1 added | CI only (needs the emulator) |
| Claim screens (R26): note and `#/claim`, nothing shown before choosing, "This is mine", "Not mine" with Keep and Escape, look-alike address offered nothing, ten-day wording and result, closed job, one activity mail a day, 320px with 200% text, light and dark, axe AAA | `tests/e2e/claim.spec.mjs` | 7 (x2 projects) | Demo store |

| Owner import AI fill (R26 part 2): owner only, three switches default off (AI, people, key placeholder), no call to Google when off or paused (R27), server-required consent with how and date, 25 a day per owner and 50 a day cap with failures counted, 7,000 token limit, file type by content (PDF, DOCX; renamed text, zip, exe, html, .doc refused), delimiter break-out, output whitelist (laidOff, owner, flags dropped), links, HTML, contact details, scam wording, injected phrases, long values and bad skills screened, bad JSON and errors fall back to hand, aiUsed derived from a single-use 24 hour record, nothing stored or logged, housekeeping, secrets and env files | `tests/unit/import-ai.test.mjs` | 26 (includes the server refusing skills posts while the people switch is off) | Real functions on the in-memory database; global `fetch` replaced, so Google is never called |
| Owner import AI screens (R26 part 2): job-only form with the people path hidden, paste and PDF file fill, refusals with focus (no tick, no how or date, bad file, 2 MB), unsafe result left out and named, no result, daily cap, AI off, paused, nothing published until Publish now, 320px with 200% text, light and dark, axe AAA | `tests/e2e/import-ai.spec.mjs` | 8 (x2 projects) | Demo store with a fake extractor |
Not covered for R26: real Resend delivery, DNS and spam placement, real Firestore trigger delivery and the Eventarc setup (staging steps in the RUNBOOK); the rules test above was written but not run locally (no Java).
Not covered for R26 part 2: a real Gemini call (request shapes were checked against Google's docs only: staging step in the RUNBOOK).
| Updates (R28): counts per action, held posts tell nobody, switches off by default, one grouped email a day with fixed text, who is skipped, shared budget and R26, send failures, stop link, account deletion, demo parity | `tests/unit/updates.test.mjs` | 27 | Real functions on the in-memory database; `fetch` replaced by a fake provider, so no email is sent |
| Updates rules (R28): own count read and clear only, queue and budget server only, email setting true or false only | `tests/rules/firestore.rules.test.mjs` | 2 added | CI only (needs the emulator) |
| Updates screens (R28): counts in menu and quick links and clearing, no email while off, stop link and setting, bad link, 320px with 200% text, light and dark, desktop header height, axe AAA | `tests/e2e/updates.spec.mjs` | 7 (x2 projects) | Demo store with a pretend mailer |

| Account menu (R28): initials button, Enter and Space, Escape and focus, outside click, exclusive with Menu, Security only with passkeys, items navigate, Sign out, 320px with 200% text, axe AAA light and dark | `tests/e2e/account-menu.spec.mjs`, `tests/e2e/mobile-nav.spec.mjs`, `tests/unit/mobile-nav.test.mjs` | 8 (x2 projects), 1 unit | Demo store |
Not covered for R28: real Resend delivery, Auth lookups and the Cloud Scheduler run (staging steps in the RUNBOOK).

Not covered for R26: real Resend delivery, DNS and spam placement (staging step in the RUNBOOK).

| Area | Where | Tests | Notes |
|---|---|---|---|
| Spend pause (R27): limit, duplicate, late, old and future months, wrong currency and malformed messages, next-month resume, manual override, every gated function, no AI call, webhook, refund and deletion still work, demo and web stores | `tests/unit/spend.test.mjs` | 16 | Real functions on the in-memory database with a fixed clock |
| Spend pause rules (R27): only the paused flag is readable; no client writes | `tests/rules/firestore.rules.test.mjs` | 1 added | CI only (needs the emulator) |
| Spend pause screens (R27): note on each affected screen, no paid action, pause beginning mid-page, axe AAA light and dark, 320px with 200% text | `tests/e2e/spend-pause.spec.mjs` | 7 (x2 projects) | Demo store |

One action, one page draw (R21): sign in, post, apply and sign out in `tests/e2e/render-once.spec.mjs` (1 test, x2 projects).

Not covered for R27: a real budget notification and the Pub/Sub trigger (staging step in the RUNBOOK).

Not covered: real Firestore queries and `findNearest` (fake in-memory DB ignores ordering and vector distance), real Razorpay and Gemini calls, Storage uploads. These need the emulator or staging.
| Sign-in card (R18, R14): name disclosure, compact button, footer position, no overflow at 200% text, neutral default name | `tests/e2e/signin.spec.mjs` | 3 added | Demo mode |
