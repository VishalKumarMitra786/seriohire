# R13, R22 free invited application and job file listing: second QA review

Branch `fix/r13-free-invite-and-jd-list`, commit 2c28a97, `git diff main...HEAD` in full: `firebase/functions/index.js`, `firebase/storage.rules`, `public/js/store-firebase.js`, three unit test files, `TEST-PLAN.md` and the two earlier records. This follows the BLOCK in `r13-invite-jdlist-qa.md`.

## What I ran
Windows, Node 20.12.2.

- `npm run scan`: 172 files clean.
- `npm run check`: exit 0.
- `npm test`: 241 tests, 236 pass, 5 fail (R5 currency code, legal page sync, R21 CSS collapse point, R25 environment templates, R22 SITE_URL env files). These are the five known failures; I did not run `main` to compare. The three new tests and the demo store test for 2 free then 1 credit pass.
- New tests against the `main` versions of `index.js`, `storage.rules` and `store-firebase.js`, in a copy outside the repo: all three fail (`NO_CREDITS` for both R13 tests, rules assertion for R22). The other tests in those three files pass.
- Probe of the real handlers with the in-memory fakes: two skills posts invited to one job with the post then closed (one free application, counter 1); repeat apply (rejected, counter unchanged); blocked, deleted and missing user with an invitation (rejected, no free use counted); missing `jobId` (rejected, no charge).
- Probe of the installed `@google-cloud/firestore` 7.11.6, offline: the new query builds as two equality filters with limit 1, and `Transaction.get` has a branch for `Query`. I also tried odd `jobId` values with the real `db.doc`.

Not run: any real or emulated Firestore or Storage, `npm run test:rules` (Firestore rules unchanged), browser and accessibility tests (port 4173 was held by another process; CI runs them), any live data.

## Checked
- **The High finding is fixed.** `applyToJob` now finds the invitation by `jobId` and `talentOwner`, which `inviteSeeker` writes. Invitations already stored are matched too. All reads in the transaction come before the first write.
- **Index.** By Firestore's documented behaviour, a query with only equality filters is served by the automatic single-field indexes, and `firestore.indexes.json` has no override that turns them off. No composite index should be needed. This is not proven here: the fake database ignores indexes.
- **2-free limit.** The counter is read and written on the user document in the same transaction, so parallel applications should be serialised by Firestore. The fake has no isolation, so this is by reading only.
- **Demo parity.** Both match on job and seeker, allow 2 free applications, then charge 1 credit.
- **Refunds and history.** `refundEligible` excludes `free` applications, so no credit is returned for one that cost nothing. History shows 0 credits and "Free". Auto refund stays paused.
- **Odd `jobId`.** The value only enters the query as a string filter and is tied to the caller's own `uid`. Empty, `a/b`, `a/`, `/a` are refused by the SDK path check before any write. I found no way to get an extra free or unpaid application.
- **Storage rules.** `read` became `get` on `jd/`, so listing is denied and a direct download still works. The app calls no list method. `resumes/` stays unreadable.
- **Browser.** The pre-check is skipped only with a free application left and an invitation for that job. The server still decides the price.

## Findings
High: none.

### Medium: people already charged on `main` are not made whole (can wait)
Before this change no invited application was free on Firebase, although the screen said it was. This branch stops further charges but does not return past ones. It can wait because it is existing data, not a fault in this change, and holding the fix would add more wrong charges. Fix after merge: the owner checks staging and production for applications with `free: false` and an invitation (same job and person) created before them, and returns the credit where one of the 2 free applications was due, with a ledger row.

### Low
- `firebase/functions/index.js` lines 96 to 111: `jobId` is not validated (already so on `main`). A crafted array or number is stored as sent, and `a/b` gives a generic internal error instead of a plain message. Fix: `const jobId = str(req.data.jobId, 128)` and refuse `/`.
- A person who deletes their account and signs up again starts with 2 free applications again, if a poster invites them again. Welcome credits are guarded against this; the invitation counter is not. Record it or key it to the same identity claims.
- The storage rules test checks text only, and the query has not run on a real Firestore. After the staging deploy, do one invite then apply at 0 credits, and confirm that a job file still downloads.

## Sign-off
The blocking fault is fixed and covered by a test that fails without the fix. Merge still needs the security record and green CI, including the browser and accessibility tests I did not run.

Verdict: PASS
