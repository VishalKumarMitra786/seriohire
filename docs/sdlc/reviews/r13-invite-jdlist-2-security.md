# R13, R22 free invited application and job file listing: second security review

Branch `fix/r13-free-invite-and-jd-list`, commit `2c28a97`, `git diff main...HEAD`: `firebase/functions/index.js`, `firebase/storage.rules`, `public/js/store-firebase.js`, three unit test files, `TEST-PLAN.md`. Read for context: `talent.js`, `lifecycle.js`, `firestore.rules`, `firestore.indexes.json`, the functions stub. Follows `r13-invite-jdlist-security.md` (BLOCK).

## What I ran

Windows, Node 20.12.2.

- `npm run scan`: 172 files clean.
- `npm run check`: passed.
- `npm test`: 241 tests, 236 pass, 5 fail. The new R13 and R22 tests pass. Failures: currency detection, legal pages in sync, mobile CSS, per-environment settings, SITE_URL env files.
- Unit tests on an exported copy of `main` (no `node_modules`): the currency, legal, CSS and SITE_URL failures also occur there. The per-environment failure was not compared, because its test file did not load in that copy.
- The branch's three changed test files against `main` source: the three new tests fail, so each detects the fault it covers.
- A scratch script running the real `inviteSeeker` and `applyToJob` handlers on the in-memory stub:
  - Refused with nothing charged: no invitation, invitation for another job, allowance used up, blocked account, deleted account, own job, closed job, a repeat application, an invitation from someone who does not own the job.
  - Two invitations for one job gave one free application.
- A path check against the installed `@google-cloud/firestore` (parsing only, no network) for `jobId` values with slashes, arrays, objects, empty and missing.
- Not run: Firestore or Storage emulator, `npm run test:rules` (Firestore rules unchanged), e2e, any check against a deployed project. Concurrency, the new query inside a transaction, its indexing and the Storage rule are reviewed by reading only.

## Findings

### High

None. H1 of the first record is fixed: a real invitation now makes the application free, twice, then costs 1 credit.

### Medium

- **M1. Credits already taken in error are not returned.** The fault is on `main`, so an invited seeker may have paid for an application that should have been free. The first record asked for a data check; nothing in this branch does it or records it. It can wait for merge, since merging stops further charges. Fix: on each deployed environment, find applications with `free: false` that have an invitation with the same `jobId` and `talentOwner` equal to the applicant, and return the credit where one of the 2 free applications was due.

### Low

- **L1.** `firebase/functions/index.js:96` and `:185` do not check that `jobId` is a string. `["a"]` resolves to job `a`, and the array is stored on the application, so equality matches on `jobId` will miss it. The charge and the one-application rule stay correct. A poster who sends an array to `inviteSeeker` stores an invitation that the new query does not match, so that seeker pays. `"a/"` gives an internal error with nothing charged. Present on `main`. Fix: reject any `jobId` or `talentId` that does not match `^[A-Za-z0-9_-]{1,64}$` in both functions.
- **L2.** The allowance is per account. `deleteMyData` followed by a new sign-up gives a new uid with `freeInvitedApps` at 0. Using it needs another skills post and another invitation. Fix if abused: keep the count against the identity keys, as welcome credits are.
- **L3.** The stub runs transactions without locking and the storage test reads the rules as text, so neither concurrency nor the deployed rules are proven by tests.
- **L4.** A job file stays downloadable by anyone who has its exact path after the job closes. This change stops enumeration only.

## Checked and sound

- **No unowed free application found.** The query takes `talentOwner` from `req.auth.uid`. `inviteSeeker` sets that field from the stored skills post and requires the caller to own an open job. Clients cannot write `invites`, `talent` (except closing their own) or `freeInvitedApps`.
- **Own invitations.** A member can invite their own skills post to their own job, but cannot apply to it. Two cooperating accounts can use the allowance, capped at 2 per applicant account, which R13 permits.
- **Odd `jobId`.** Slash and object values either fail path parsing or name a job that does not exist. The path and the query are built from the same string form, so I found no way to match an invitation for one job while applying to another, or to get two application records for one job.
- **Concurrency (by reading).** The user document, the application and the invitation query are read in the same transaction that writes the counter and the application. Server transactions lock what they read, so parallel requests cannot pass the cap of 2. The query uses two equality filters and needs no composite index.
- **Credit rule.** `spendCredit` still refuses blocked and deleted accounts before the free branch, and needs at least 1 credit otherwise. Free applications are excluded from refunds. The browser change only skips a pre-check.
- **Storage rules.** `allow get` on `jd/` leaves list denied; `resumes/` stays unreadable; create limits are unchanged. I found no list call in `public/js`.

Verdict: PASS
