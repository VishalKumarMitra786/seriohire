# R13, R22 free invited application and job file listing: security review

Branch `fix/r13-free-invite-and-jd-list`, commit `42113e3`, `git diff main...HEAD`: `firebase/storage.rules`, `public/js/store-firebase.js`, two unit test files. Read for context: `firebase/functions/index.js`, `firebase/functions/talent.js`, `firebase/firestore.rules`, `public/js/store.js`.

## What I ran

Windows, Node 20.12.2.

- `npm run scan`: 170 files clean.
- `npm run check`: passed.
- Unit tests (`node --test` over `tests/unit/*.test.mjs`): 240 tests, 234 pass, 5 fail, 1 skipped. The new R13 and R22 tests pass. Failures: tests 4, 51, 71, 112, 169 (currency detection, legal pages, mobile CSS, per-environment settings, SITE_URL). Test 4 fails with `navigator is not defined`; I did not diagnose the other four or run the suite on `main`.
- A scratch script on the in-memory functions stub that runs the real `inviteSeeker` and then `applyToJob` (results under High).
- Not run: Storage emulator (the rules change is reviewed by reading only), `npm run test:rules` (Firestore rules unchanged), e2e, any check against a deployed project.

## Findings

### High

**H1. The server never grants a free invited application.** `firebase/functions/index.js:187` stores the invitation as `invites/{jobId}_{talentId}`, where `talentId` is the auto ID of the skills post. `applyToJob` (`index.js:102`) looks for `invites/{jobId}_{uid}`. These never match, so `freeInviteAvailable` is always false.

Reproduced with a real invitation:
- Seeker with 0 credits: rejected with `NO_CREDITS`.
- Seeker with 1 credit: application stored with `free: false`, balance goes to 0, `freeInvitedApps` not set.

The screen says the application is free (`public/js/app.js:384` and `:416`), then a credit is taken. R13's "first 2 invited applications are free" is not met on Firebase. The demo store matches on job and person (`store.js:231`), so it behaves correctly and hides the fault. The bug is already on `main` (the lookup dates from commit `269d15c`), but this branch is meant to fix this flow and does not: with the relaxed pre-check, a 0-credit invitee now uploads a resume and is then refused by the server.

Fix:
- In the `applyToJob` transaction, find the invitation by query, `invites` where `jobId == jobId` and `talentOwner == uid`, limit 1, in place of the document ID. This also works for invitations already stored.
- Add a functions test that calls `inviteSeeker` then `applyToJob` with 0 credits, and checks the third invited application costs 1 credit.
- Check deployed data for applications that have a matching invitation and `free: false`, and return the credit where one of the 2 free applications was due.

### Medium

None.

### Low

- **L1.** `tests/unit/store-firebase.test.mjs:122` stubs `applyToJob` to succeed, so it proves only the browser pre-check. It cannot catch H1.
- **L2.** `tests/unit/storage-rules.test.mjs` is a text check, as its comment says. It does not prove that the deployed rules refuse a list call.
- **L3.** A job file stays downloadable by anyone who has its exact path after the job closes. This change stops enumeration only; it does not revoke saved links.

## Checked and sound

- **Credits stay server-side.** The client change only skips a pre-check. `applyToJob` decides the price and `spendCredit` runs in the same transaction as the application write; without an available free invitation it requires at least 1 credit. I found no path from this change to an unpaid application. The browser cannot write `applications`, `invites`, `credits` or `freeInvitedApps` under `firestore.rules`.
- **A refused application** charges nothing. The uploaded resume is unreadable by clients, and `cleanOrphanFiles` removes unattached files after 2 days.
- **Storage rules.** In rules version 2, `read` covers `get` and `list`; `allow get` leaves `list` on `jd/` denied by default. `resumes/` has `read: if false`, and no other or recursive match grants access. The app builds a direct object URL and calls no list method, so downloads of job files are unaffected by the change.

The Storage rules change is acceptable as it stands. H1 blocks the branch.

Verdict: BLOCK
