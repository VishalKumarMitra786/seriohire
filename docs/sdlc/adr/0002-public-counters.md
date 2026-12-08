# ADR 0002: Public counters ("Jobs posted", "Offers made")

Status: Accepted and built (R23). Owner decisions that override the text below: each real number shows from 1 (no minimum, never 0); owner-free posts count; hidden, closed and expired jobs count; labels are exactly "Jobs posted" and "Offers made"; the client strip is above the header (not a footer line), not a live region. The reconcile mode in section 5 is not built yet. Date: 2026-12-04. Requirement: R23 (taken from the branch name; confirm the ID in `docs/sdlc/REQUIREMENTS.md`). Architect: design only, nothing implemented.
Amendment 2026-12-08 (R23): `stats/public` gains `applicants`, the number of accounts that have ever applied. `applyToJob` adds 1 in the same transaction only when `users/{uid}.applicantCounted` is not true, and sets that flag; the flag is Functions-only (rules limit client user writes to name and currency). The backfill counts each person who still has an application, once, by the same flag, with no marker, so it is safe to re-run where the first backfill already ran. The client shows "Jobs" and "Applicants" as two home-page cards; `offersMade` is still counted but no longer read by the client.
Note: ADR-001 to ADR-005 live in `docs/sdlc/ARCHITECTURE.md`; 0001 is `0001-production-environment.md`. Add a one-line pointer to this ADR in ARCHITECTURE.md and a row in COST-MODEL.md when merging (not done here, other agents own those files).

## Context
Every page should show two numbers to everyone, including signed-out visitors: "Jobs posted" and "Offers made". They are social proof for a paid-per-action board, so they must be cheap to read, hard to fake, and never go down.

Facts found in the code that shape the design:
- `createJob` (functions/index.js) screens text (`screenPost`) before the transaction, then one transaction spends the credit and `tx.set`s the job. A job doc therefore exists only if it passed the screen and the credit (or owner-free path) succeeded. Jobs are never deleted by code. Hide (3 reports), owner close and expiry only flip `open` or pass `expires`.
- There is NO function for application status changes. `setStatus` in `public/js/store-firebase.js` is a direct client `updateDoc`, allowed by the `applications` rule (job owner may change `status` and `updated`). A counter cannot be incremented from that path without a server component. This is the main design problem.
- Applications are deleted: `purgeExpiredApplications` (90 days after the job ended) and `deleteMyData`. Re-counting "offered" applications later gives an undercount, so a recount cannot be the source of truth; the counter must be.
- Owner accounts (secret `OWNER_EMAILS`) post jobs for free, up to 50 per day (`owner.OWNER_POSTS_PER_DAY`), and the doc is marked `ownerFree: true`.
- Invited applicants can apply free (`free: true`), so applications are not always paid.
- Firestore rules default to deny; each collection is listed explicitly. The demo store (`public/js/store.js`) mirrors every method of `store-firebase.js` through `public/js/data.js`.

## Decision

### 1. Definitions (decided here, change only by a new ADR)
- Jobs posted: the number of job documents ever created by `createJob` after the screen and credit step succeeded. Cumulative and monotonic. Hidden (reported), closed and expired jobs still count: it is a count of posts made, not of listings live. Seeker "looking for work" posts (`createTalent`) do NOT count. Owner-free posts DO count (see decision 1 below and the integrity section).
- Offers made: the number of applications that have moved to status `offered` at least once. Each application counts once, ever, even if the poster toggles offered -> rejected -> offered. Moving away from offered never decrements. Later purge or user deletion of the application never decrements.
- Increments are always exactly +1 and happen only in the two transactions below. Nothing else may write the doc, except the owner-only backfill/reconcile (section 5), which can only add or, with an explicit force flag and audit record, correct.

### 2. Data model
New document `stats/public` (the only document in the collection that is publicly readable):

    stats/public = { jobsPosted: number (integer >= 0), offersMade: number (integer >= 0), updated: number (ms epoch) }

No other fields, nothing personal, nothing per-job. Created implicitly by the first `FieldValue.increment` (increment on a missing field starts at 0; use `tx.set(ref, {...}, { merge: true })`).

New server-only collection `statsMeta/{id}` (rules: no read, no write for clients). Documents: `backfill` (marker: `{ done, cutoff, jobs, offers, at }`) and `audit-<ms>` (one per reconcile correction).

Existing documents gain fields:
- `applications/{jobId_uid}`: `offerCounted: true` and `offeredAt: ms`, set once, only by the server, in the same transaction as the increment. A client can no longer write the application at all (section 3), and today's rule already limits clients to `status` and `updated`.
- `jobs/{id}`: no change. (Counting once per job needs no flag because the increment sits in the same transaction as the single `tx.set` of a brand-new doc id; a retried transaction either committed both or neither.)

Firestore indexes: none new. Backfill uses single-field queries and aggregation `count()` only (automatic indexes). Existing indexes unchanged.

### 3. Write paths (all in Cloud Functions, same transaction as the state change)

Jobs posted: in `createJob`, inside the existing `db.runTransaction`, next to `tx.set(ref, {...})`, add a blind write `tx.set(db.doc('stats/public'), { jobsPosted: inc(1), updated: Date.now() }, { merge: true })`. It is a blind transform with no `tx.get` of the stats doc, so concurrent posts never make each other's transactions retry; they only queue on the document's write throughput. The embedding step after the transaction is unchanged and cannot affect the count. If the transaction fails (no credit, blocked account) nothing is written, so no phantom count. If the function is retried by the client after a timeout, a new job doc id is made only if the transaction runs again; a transaction that did commit is not re-run by Firestore (the transaction callback re-runs only on contention before commit, and then the earlier attempt was discarded).

Offers made: because status changes are client writes today, add a new callable `setApplicationStatus({ applicationId, status })` and remove the client `update` rule on `applications` (rules below). The callable runs one transaction:
1. `tx.get` the application; require `jobOwner === uid` (else `permission-denied`), `status` in the same list the rules allow today (`applied, shortlisted, interview, offered, rejected`).
2. `tx.update(appRef, { status, updated: now })`.
3. If `status === 'offered'` and `app.offerCounted !== true`: also `tx.update(appRef, { offerCounted: true, offeredAt: now })` and blind `tx.set(stats/public, { offersMade: inc(1), updated: now }, { merge: true })`.
Exactly once: the flag is read and written inside the transaction, so retries, double-clicks, concurrent toggles and a client re-sending the call all see `offerCounted === true` and skip the increment. Toggling offered -> rejected -> offered leaves the count unchanged. Put the transaction body in a pure module (suggested `firebase/functions/stats.js`, same style as `lifecycle.js` `refundApplication(tx, refs, ...)`) so it is unit tested without emulators.

Rejected alternative: a Firestore `onDocumentUpdated` trigger on `applications` (same pattern as `stampJobClosed`). It needs no client change, but delivery is at-least-once with retries off by default, so an event that fails is lost forever and the counter drifts; and the increment is not in the same transaction as the status change, which the brief asks for. It would also leave the client write path open. Rejected.

The client write path closing is also a small security gain: the server now validates the caller and the transition instead of trusting rules alone.

### 4. Firestore rules
Add to `firebase/firestore.rules`:

    match /stats/{id} {
      allow get: if id == 'public';   // anyone, signed in or not; this one doc only
      allow list, create, update, delete: if false;  // no queries, no client writes; Functions use the Admin SDK
    }
    match /statsMeta/{id} { allow read, write: if false; }

And remove the `allow update` block inside `match /applications/{id}` (leave `allow read` as is). Status changes go through the callable.

Rules tests (add to the existing rules test suite; find it with `grep -rl "firestore.rules"`):
- anonymous `get stats/public` succeeds; signed-in `get stats/public` succeeds.
- `list`/query on `stats` fails; `get stats/other` fails; `get statsMeta/backfill` fails.
- `set`, `update`, `delete` on `stats/public` fail for anonymous, signed-in, and a job owner (try `{ jobsPosted: 999999 }` and `increment`).
- A job owner `update` of `applications/{id}` `status` now FAILS (was allowed), and applicant/owner `read` still works.
- Existing jobs/users/talent tests unchanged and still pass.

### 5. Backfill and reconcile (owner-only callable, run by hand)
Callable `backfillPublicStats({ cutoffMs, dryRun })`, guarded by `ownerOf(req)` (verified-email owner list, same as `ownerCheck`), `maxInstances: 1`, `timeoutSeconds: 540`. Run once per environment, right after the new functions and rules are deployed.
- `cutoffMs` = the deploy time written down by the release engineer (any instant after the new `createJob` is live, before running the backfill). Jobs created after the deploy are already counted by the live path; jobs before are counted here.
- Jobs: `count()` aggregation on `jobs where created < cutoffMs` -> `n`. Cost is one read per 1,000 index entries.
- Offers: page through `applications where status == 'offered'` (single-field query). For each application with `offerCounted !== true`, run its own small transaction (same code as the live path: set `offerCounted`, increment `offersMade`). Per-application transactions make a crash or a second run safe and exactly-once. Applications that were offered and then moved away before the deploy are not recoverable from data, so the starting number is a lower bound; accepted (the alternative is a number nobody can verify).
- Jobs step is guarded by the marker `statsMeta/backfill`: one transaction reads the marker, and if absent writes the marker and `stats/public.jobsPosted += n` together. Running it twice adds nothing. Using an additive increment (not a `set`) means jobs posted while the backfill runs are never overwritten, so there is no race with live traffic.
- `dryRun: true` (the default) returns the numbers it would apply and writes nothing.

Reconcile (same function, `mode: 'check'`, also owner-only, read-only by default): compares the doc with live data and returns the differences.
- Jobs: since jobs are never deleted, `jobsPosted` must equal `count()` of all job docs. Any difference is drift.
- Offers: `offersMade` must be >= `count(applications where status == 'offered')` and >= `count(applications where offerCounted == true)`. Lower than either is drift; higher is normal (purged or deleted applications).
Run it monthly and after any manual console edit (runbook line, no scheduler needed; a fourth Cloud Scheduler job would cost about $0.10 a month per the pricing already recorded in ADR 0001, which is not worth it).

### 6. What to do on drift
- Counter lower than the live floor (lost increment, manual deletion of the doc, bug): `reconcile` with `apply: true` raises the field to the floor and writes `statsMeta/audit-<ms>` (before, after, who, why). Raising is allowed; it is correcting an undercount.
- Counter higher than the data can explain for jobs (should be impossible unless a job doc was deleted by hand): do nothing automatic. A decrease needs `force: true`, a reason string and an audit record, and a human decision (decision 3 below). Counters are never decreased by any automatic code path.
- Stats doc deleted or corrupted: re-run backfill with a new `cutoffMs` (delete the marker first, audit it); offers come back as a lower bound.
- If a bug double-counted: fix the bug first, then reconcile with `force`.
- Alert: log `console.error('STATS DRIFT', ...)` when reconcile finds a difference, so the existing log-match alert approach can pick it up.

### 7. Client read strategy
- New store method `publicStats()` returning `{ jobsPosted, offersMade }` or `null`.
- Firebase store: `getDoc(doc(db, 'stats', 'public'))` (one document read, works signed out under the rule above). Validate that both values are non-negative safe integers, otherwise return `null`. Any exception returns `null`; never throw and never show an error.
- Cache: in-memory promise (one read per page load, not per hash route) plus `sessionStorage` key `jb_stats_v1` with `{ at, v }` and a 10-minute TTL, so reloads and tab switches inside a session cost nothing. Do not cache failures beyond the page load.
- UI (designer to own the markup): a footer line rendered after the first paint, e.g. "12,345 jobs posted. 678 offers made." formatted with `Intl.NumberFormat`. When `publicStats()` is `null` render nothing at all (no placeholder, no error, no layout jump: reserve the line's height). Plain text, not a live region, so screen readers are not interrupted. Contrast must pass the AAA rule like the rest.
- Server-rendered `/jobs` pages (`seo.js` `page()`): read `stats/public` once per render with the Admin SDK and add the same footer line; these responses are CDN cached (`max-age=300, s-maxage=3600`), so it costs a read only on a cache miss. On any failure omit the line.
- Static pages that do not load the SPA (if any, for example standalone legal HTML): not covered by this design; see decision 2.

### 8. Demo store parity (`public/js/store.js`)
- Add `db.stats = { jobsPosted, offersMade }` to the localStorage database.
- `createJob`: increment `db.stats.jobsPosted` right before the same `save(db)` that persists the job (this is the demo's "same transaction").
- `setStatus`: when status becomes `offered` and `a.offerCounted !== true`, set `a.offerCounted = true` and increment `db.stats.offersMade` before `save(db)`.
- `publicStats()`: returns `db.stats` (no auth needed, callable signed out), never throws.
- Migration: in `load()`, if `db.stats` is missing, derive it once from existing data (`jobs.length`, apps with `status === 'offered'` marked `offerCounted`) so old demo databases show sensible numbers. This is the demo analogue of the backfill.
- `data.js` needs no change: it wraps every function on the demo store automatically. Unit tests cover: create job increments once; toggling offered/rejected/offered increments once; a signed-out `publicStats()` works.

### 9. Failure modes
| Failure | Effect | Handling |
|---|---|---|
| Stats read fails (offline, rules, outage) | Counter line hidden | `null` result renders nothing; page unaffected |
| `createJob` transaction fails | No job, no count | Same transaction, so both or neither |
| `setApplicationStatus` retried or double-clicked | Count unchanged | `offerCounted` flag inside the transaction |
| Poster toggles offered repeatedly | Count unchanged | Same flag; never decremented |
| Application purged (90 days) or user deletes data | Count unchanged | Counter is the source of truth, not a recount |
| Hot document write limit | Firestore cannot update one document at an unlimited rate (counters guide); the guide mentions shards at roughly one write per second | At launch and growing scale (about 1 paid action per second only at about 2.6 million actions a month, far above "Busy" in COST-MODEL.md) one document is enough. If sustained peaks near 1 write/second appear, move to N shard docs `stats/public_shard_0..N` summed by a function and cached; written as a follow-up ADR, not now |
| Caller sends `status: 'offered'` for someone else's application | Rejected | Callable checks `jobOwner === uid` |
| Function deployed before rules | Old client `updateDoc` still works until rules change; those offers would not be counted | Deploy order: functions, then rules and client together; run backfill after (it also picks up any offered application lacking the flag) |
| Doc missing before first write | Reads as no document | Client treats a missing doc as `null` (hidden); backfill creates it |

### 10. Integrity and abuse
- Inflation of Jobs posted is bound by money: each post spends 1 credit (Rs 10), capped at 5 posts per user per day (`LIMITS.postsPerDay`); the screen runs before the count. Inflation of Offers made is bound the same way: an offer needs an application, which costs 1 credit unless it was a free invited application (max 2 per user, `freeInviteAvailable`), and a poster cannot apply to their own job; the per-application flag stops repeated toggling from adding more. A poster could use sock-puppet accounts, each paying Rs 10 per application, so each fake offer costs real money and the welcome gift is once per person (verified email or phone).
- Owner-free posts: owner accounts post at no cost, up to 50 per day, and the counter includes them. That is real inflation relative to the "every post is paid" story. It is bounded (only the verified-email owner list, 50 per day) and visible in data (`ownerFree: true`), but a public number that includes free seeding can read as misleading. See decision 1.
- Free invited applications can lead to offers counted without payment; at most 2 per user, so negligible.
- Denial of wallet: the doc is public, so anyone can read it repeatedly. One read is about Rs 0.0000264 (below), so a million scripted reads cost about Rs 26; the first 50,000 a day are free. App Check (already planned in ADR 0001, item 9) can cut it further. No new exposure: the doc holds two integers and a timestamp.
- Cheating through the owner callable: the backfill/reconcile is owner-only with the verified email check; every correction writes an audit doc.

## Options considered
| Option | Verdict |
|---|---|
| A. One doc `stats/public`, increments inside the existing transactions, new status callable (chosen) | Exactly once, same-transaction, one public read. Needs a small client change and a rules tightening. |
| B. `onDocumentUpdated` trigger for offers | Rejected: at-least-once delivery without retries means silent drift; not in the same transaction. |
| C. Compute counts on read with `count()` aggregation | Rejected: costs one read per 1,000 index entries on every view, grows with data, and offers would undercount after purges. |
| D. Scheduled function that recounts into the doc every N minutes | Rejected: a fourth Scheduler job costs money, still undercounts after purges, and is always stale. |
| E. Sharded counters from day one | Deferred: one document is enough far beyond the scale in COST-MODEL.md. |
| F. CDN-cached JSON function for the counters on every page | Considered. Cheaper per view at very high traffic and works on static pages without the Firebase SDK, but adds a function and a cache layer for savings of a few rupees. Revisit if static pages need it (decision 2). |

## Consequences
- Good: one document read per session to show both numbers; exactly-once counting; no new indexes; no new paid service; offers can no longer be changed from the browser except through a validated function.
- Cost of the change: a new callable, a rules tightening on `applications` (the client `setStatus` and its tests change; the demo store gets matching logic), a one-time operator step (backfill), and a monthly reconcile habit.
- Risk: the Offers number starts as a lower bound (offers that were toggled away from "offered" before the deploy are not countable). Accepted and stated.
- Risk: stats doc is a single write hot spot at very high volume (above). A follow-up ADR shards it.
- Not covered: counting talent posts, counting hires, per-currency or per-location splits.

## Cost impact (prices checked 2026-12-04; Rs 88 per $1)
Sources: firebase.google.com/pricing (Firestore Standard free quota 50K reads and 20K writes a day; Cloud Functions 2M free invocations a month, then $0.40 per million) and cloud.google.com/firestore/pricing (reads $0.03 per 100,000, writes $0.09 per 100,000; the page shows one price table and did not give a Mumbai-specific rate, so treat the figures as an upper bound and confirm in the console billing estimate).

| Item | Unit price | Rs per unit |
|---|---|---|
| Stats read (one `getDoc`) | $0.03 per 100,000 reads | about Rs 0.000026 |
| Extra write on a job post (stats increment) | $0.09 per 100,000 writes | about Rs 0.000079 |
| Offer path: one callable invocation, one application read (already read for the owner check), flag in the existing application write, stats write | invocation $0.40 per million, 1 write $0.09 per 100,000 | about Rs 0.00012 |

Per page view: at most one read per session (10-minute cache), about Rs 0.000026 when billed and Rs 0 inside the free 50,000 reads a day.
At 10,000 views a month: at most 10,000 reads, about 333 a day, entirely inside the free daily quota, so Rs 0. Even if every view were billed it is $0.003, about Rs 0.26 a month.
Per paid action: added cost under Rs 0.0002 (job post about Rs 0.00008; offer about Rs 0.00012, and an offer is not itself a paid action). Against the Rs 0.5 guardrail that is under 0.05%; the COST-MODEL.md "Firebase + embeddings" column does not change materially. For the COST-MODEL "Busy" row (550,000 paid actions): about Rs 44 a month of extra writes at most, plus reads for the views. Status-change invocations are extra calls that were free direct writes before: at 500,000 applications and about 3 status changes each, 1.5 million invocations, which still sits inside the 2M free tier; compute time is not separately priced here and is small at this size.
Backfill and reconcile: a few thousand reads once, under Rs 1.
No new paid service, so no extra approval is needed under the cost guardrail.

## Decisions needed (also in the final report)
1. Should owner-free (seeded) posts count in "Jobs posted"? Recommended and implemented as written: yes, count everything that passed the screen (matches the brief), but be aware this includes up to 50 free owner posts a day. Alternative: skip the increment when `isOwner` (one condition in `createJob`) so the number reads as paid posts only; the backfill then subtracts `ownerFree == true` posts created before the cutoff (an equality query on `ownerFree`, filtered by date in memory, no new index).
2. "Every page": confirm it means every SPA route plus the server-rendered `/jobs` pages. Static HTML pages that do not load the SPA (if any, e.g. standalone legal pages) need either no counters or the CDN-cached JSON option F. Pick one.
3. May an owner ever lower a counter (force plus audit) or is raise-only the policy? Recommended: raise-only automatically, force-lower only by manual owner action with an audit record.
4. Accept that closing the client write path on `applications` (status via a callable) is in scope, since the counter cannot be exact otherwise. The developer must update `setStatus` in both stores, the rules test and any e2e test that sets a status.
5. Show "0 offers made" at launch, or hide a counter until it reaches a floor (designer and product-owner call; an engineering default of "show it, it is honest").
6. Confirm the requirement ID (R23) and that backfill is run per environment (staging now, production at launch).
