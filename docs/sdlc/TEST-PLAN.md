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

Not covered: real Firestore queries and `findNearest` (fake in-memory DB ignores ordering and vector distance), real Razorpay and Gemini calls, Storage uploads. These need the emulator or staging.
