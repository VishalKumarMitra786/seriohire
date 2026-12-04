# QA review: R23 public activity counter (branch feat/r23-public-counter)

Reviewer: qa-engineer. Scope: `git diff main...HEAD` against R23 (with Owner decisions), ADR 0002, design note part 1.

Verdict: PASS

## Runs
- `npm run check`: pass. `npm test`: 168 of 168 pass. `PORT=4197 npm run test:e2e`: 180 passed, 14 skipped (by design: stats specs run on the desktop project only), 0 failed.
- Rules tests (`tests/rules`) cannot run here (emulator). Reviewed by reading: stats/public single get only, list and all writes denied, statsMeta closed, applications have no client write (owner status update removed), offerCounted/offeredAt/refunded cannot be written, delete denied. They match `firestore.rules`. No `firestore.indexes.json` change; the backfill queries (equality on status with `__name__` order, single-field range count on jobs) need no composite index.

## Re-review after fix (HEAD d035a95)
- R23-QA-1 CLOSED. CLS after delayed data: 320px = 0, 360 = 0, 390 = 0, 1280 = 0 (both numbers and invitation). Strip is 36px, one line, at 360/390/1280 with no empty gap above the header; 58px (reserved, two lines) at 320. 200% zoom case (640px at 2x = 320 CSS px) is the 320 case: 0. `stats-320.spec.mjs` now passes without `test.fail`.
- Re-runs: `npm run check` pass; `npm test` 168/168; e2e 180 passed, 15 skipped, 1 failed: `errors.spec.mjs:165` (desktop, one-job grid layout) failed once in the full run and passes in isolation on both projects (timing flake, unrelated to the strip; watch in CI).
- R23-QA-2 and R23-QA-4 resolved in REQUIREMENTS and RUNBOOK.
- New non-blocking: at 320px with only one figure showing, the strip reserves two lines (58px) so there is about 22px extra space; at 160px (extreme zoom, not a requirement) the strip still shifts 0.05.

## Blocking (as first found, now closed)
- R23-QA-1 Layout shift at 320px. At 320px the strip is 36px while loading and grows to 58px when the numbers arrive (the two items or the invitation wrap to two lines). Measured CLS 0.026 after the data arrives (delayed-data run, 320px; 360 and 390 give 0). R23 requires CLS 0 from the strip and a reserved height; 320px is a required width and the e2e CLS test only covers 390 and 1280. Expected: reserved height equals final height at every width (for example a taller `min-height` under about 22rem, or shorter wording). Reproduce: `tests/e2e/stats-320.spec.mjs` (added, marked `test.fail`; when fixed it passes and the `test.fail` line must be removed). Also: the "no taller than 40px, one line" wording holds at 390 and up (36px) but not at 320 (58px); acceptable at 320 only if the height is reserved.

## Verified OK
- Placement: `section.stats` sits after the skip link and before `header.site`, outside header and main, `position: static` (not sticky), named region "Site totals" (matches the design note; R23 text said "Site activity", the design note governs), no live region, no focusable element; skip link remains first and works; on every route (render once, not re-rendered on route change), signed in and out.
- Labels exactly "Jobs posted" and "Offers made"; no "hired/placed/successful". en-IN grouping ("1,240", "1,23,456"); numbers show from 1; zero never shown; one-zero shows only the other figure; both zero shows "We have just opened. Be the first to post." (plain text); bad or missing data sets `data-state=off` (hidden, no zero, no error); `visibility:hidden` while loading.
- Header: 58px at 320/390 signed out and 61/62px at 1280 unchanged from the R21 record; sticky only from 78rem; mobile-nav e2e passes; scroll-padding unaffected by the strip (it scrolls away).
- Axe (incl. AAA contrast) zero violations, light and dark, 320/390/1280, signed out and in, many/one/invitation (existing specs, passing); no horizontal scroll; 160px width does not clip. Reduced motion: no animation or transition on the strip (computed `none/0s`).
- Demo parity: post +1, rejected posts and hide/close no change, first Offered +1, toggling no change, old DB migrated once. End-to-end spec confirms. Existing status flows (shortlist, interview, offer, reject) work in flow/errors specs.
- Functions (read): `countJob` runs inside the createJob transaction after the scam screen and `spendCredit`, so failed or screened posts are not counted; `setApplicationStatus` validates id (non-empty string, no slash, length) and status (string in the list) before reading, and returns the same `permission-denied` for missing and not-yours; `offerCounted` read and written in the same transaction so once-only; client cannot inject counter fields; backfill is owner-only (verified email), `cutoffMs` validated, `dryRun` defaults to true and writes nothing, marker stops a second jobs add, and no code path decrements.
- Client: `store-firebase.js` has no remaining application writes (`setDoc` only creates the own user doc; `updateDoc` only on jobs and talent); `setStatus` calls the function; one `getDoc` of `stats/public`, memoised, failures not cached.

## Non-blocking
- R23-QA-2 The requirement text says the read is kept "at most every 5 minutes"; the Owner decision says once per page load. The code also caches 10 minutes in sessionStorage, so a new post may not appear on reload for up to 10 minutes. Within the Owner decision's spirit but not exact; the architect should confirm.
- R23-QA-3 Demo `store.setStatus` does not validate the status value (the server does). Demo only.
- R23-QA-4 Backfill counts jobs created before `cutoffMs`; jobs created between the last pre-deploy post and the cutoff are double counted only if the cutoff is set after the deploy. The RUNBOOK must say: set cutoff to the deploy time. Confirm the RUNBOOK wording.
- Rules tests and functions emulator behaviour of two `tx.update` calls on one document in the same transaction were read, not run.

## Tests added
- `tests/e2e/stats-320.spec.mjs` (320px CLS, `test.fail` until R23-QA-1 is fixed).
