# R23 public counters: security review

Branch: feat/r23-public-counter (diff main...HEAD). Reviewer: security-reviewer. Date: 2026-12-05.
Checks run: `npm test` 168/168 pass; `node scripts/secret-scan.mjs --all` clean (126 files). Rules tests not run (emulator unavailable); read for correctness: they cover owner/applicant/anon writes, offerCounted/offeredAt, stats get vs list, statsMeta closed.

## Findings (none high, none medium)

- LOW-1 setApplicationStatus has no per-user rate cap (firebase/functions/index.js). Only the job's poster can call it, maxInstances 10, repeat Offered cannot recount. Fix if abuse appears: reuse a daily counter like countSince.
- LOW-2 Backfill (index.js backfillPublicStats) runs one transaction per offered application sequentially under a 540s timeout; a very large offered set could time out. It is safe to re-run (offerCounted flag), and the marker `offers` tally can undercount on a timeout (cosmetic). Fine at launch scale.
- LOW-3 Rollback: rolling back the client alone while the new rules stay deployed breaks status changes (rules deny all application writes). Rolling back functions alone breaks setStatus calls. Counts are never lost. Runbook says rules+client move together; add one sentence that they also roll back together.
- LOW-4 Inflation: owner-free posts (50/day, verified owner emails) count in Jobs posted; sock-puppet offers cost Rs 10 each plus a once-per-person welcome gift. Accepted in ADR 0002. Display-only number.
- LOW-5 A poster can move an application back to `applied` (previously allowed by the old rule too), which re-enables the no-response refund. Pre-existing, not introduced here.

## Verified
- Authz: setApplicationStatus requires auth, validates applicationId (string, 1-200, no `/`) and status (allow-list), reads the application inside the transaction, and returns the same permission-denied for missing and not-yours (no enumeration). Client cannot supply offerCounted/offeredAt; only status and updated are written by the caller path. Exactly-once: flag read and set in the same transaction as the counter increment.
- Counter integrity: stats/public is written only through the Admin SDK (createJob in the post transaction after the scam screen and credit spend; offer first-time; backfill). Rules: stats `get` only for id 'public', list/create/update/delete false; statsMeta closed; applications have no client write at all.
- Backfill: need() plus owner.isOwner (requires email_verified === true, secret list), dryRun defaults true (only `=== false` writes), cutoff validated, jobs step guarded by statsMeta/backfill marker inside a transaction, offers guarded per application, count() aggregation for jobs, paged scan of 500.
- Rules regression: every client write in public/js is setDoc users (own create, unchanged), updateDoc jobs/talent open:false (unchanged). Applications were never created by client (applyToJob function) and the only client write, setStatus, moved to the function. Resume upload (Storage) untouched. No feature left calling a denied path.
- Client cache jb_stats_v1: cleanStats accepts only safe non-negative integers, else null and the strip hides; TTL 10 minutes with clock-skew check; tampering by the user affects only their own display. Numbers go through Intl.NumberFormat into textContent (no innerHTML). No XSS or JSON-LD change.
- Deploy order (functions, then rules+client together) is correct; old client plus old rules continue to work during step 1; offers set by the old client in the gap are picked up by the backfill.
- No secrets added. Dependencies: no new packages in this diff.

Verdict: PASS
