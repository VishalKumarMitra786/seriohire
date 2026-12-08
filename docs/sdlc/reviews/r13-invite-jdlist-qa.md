# R13, R22 free invited application and job file listing: QA review

Branch `fix/r13-free-invite-and-jd-list`, commit 42113e3, `git diff main...HEAD`: `firebase/storage.rules`, `public/js/store-firebase.js`, `tests/unit/storage-rules.test.mjs`, `tests/unit/store-firebase.test.mjs`.

## What I ran
Windows, Node 20.12.2.

- `npm run scan`: 170 files clean.
- `npm run check`: exit 0.
- `npm test`: 240 tests, 235 pass, 5 fail (R5 currency code, legal page sync, R21 CSS collapse point, R25 environment templates, R22 SITE_URL env files). The count matches the five known failures on `main`; I did not run `main` to compare. Both new tests pass.
- A script outside the repo that calls the real `inviteSeeker` and then `applyToJob` handlers with the in-memory fakes in `tests/stubs/load-functions.cjs`. Results are under High below.
- Read the functions, both stores, the apply and invitation screens, and searched the app, functions, scripts and tests for Storage calls.

Not run: browser and accessibility tests (port 4173 was held by another process, so I could not be sure which tree it served), Firestore rules tests, the Storage emulator, any live Firebase project. The UI at 0 credits was checked by reading the code only.

## Findings

### High: the server never finds the invitation, so no invited application is free
`firebase/functions/index.js` line 187 saves the invitation as `invites/{jobId}_{talentId}`, where `talentId` is the random ID of the seeker post. Line 102 (`applyToJob`) reads `invites/{jobId}_{uid}`. These do not match, so `free` is always false. The bug is already on `main` (the log points to commit 269d15c), but it defeats the purpose of this change.

Reproduced:

| Seeker balance after a real invite | Result |
|---|---|
| 0 credits | rejected with `NO_CREDITS` |
| 1 credit | applied with `free: false`, balance 0, `freeInvitedApps` not set |

Effect in the Firebase app with this branch:
- The screen says "This is an invited application: free" (`public/js/app.js` lines 384 and 416).
- At 0 credits the browser now uploads the resume, then the server refuses and the page says "You are out of credits". The upload is left for `cleanOrphanFiles`.
- With credits, the person is told it is free and is charged 1 credit. This breaks R13 (first 2 invited applications are free).

Fix: in `applyToJob`, find the invitation by query inside the transaction (`invites` where `jobId == jobId` and `talentOwner == uid`, limit 1) instead of by document ID. This also covers invitations already stored. Add a functions test that runs `inviteSeeker` and then `applyToJob` at 0 credits, and checks the third invited application costs 1 credit. Consider whether anyone was charged for an invited application on staging or production and is owed a credit; I did not check any live data.

### Low: tests did not exercise the server path
`tests/unit/store-firebase.test.mjs` stubs `applyToJob`, and `tests/unit/talent.test.mjs` calls `freeInviteAvailable` directly. The demo store test passes because the demo matches invitations by `talentOwner`. So the demo and the functions disagree and nothing catches it.

### Low: test plan not updated
`docs/sdlc/TEST-PLAN.md` has no entry for the two new tests.

## Checked and found correct
- Browser logic in `apply`: it skips the balance check only when free applications remain and an invitation for that job exists. A failed invitation read falls back to the balance check. It writes no credits. This matches the demo store and the intended server rule.
- At 0 credits, the code shows "Apply (free)" and the free message, and I found nothing that disables the submit button.
- Storage rules: the app uses only `uploadBytes` (create) and a direct object URL with `?alt=media` (get). I found no `list` or `listAll` call from the browser. `cleanOrphanFiles` and the resume signed links use the Admin SDK, which rules do not limit. Resumes stay unreadable. The new rules test is a text check only.

Verdict: BLOCK
