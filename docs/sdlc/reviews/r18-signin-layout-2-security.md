# R18 sign-in card layout: security review, second pass

Branch `feat/r18-signin-layout`, commit `7fd7301` against `main`. Follows `r18-signin-layout-security.md` (M1, L1). In scope since then: `public/js/app.js`, `public/js/store.js`, `public/js/store-firebase.js`, `public/css/styles.css`, `tests/e2e/signin.spec.mjs`, `docs/sdlc/TEST-PLAN.md`. The branch changes no functions, rules, `firebase.json`, workflow or package files.

## What I ran

- Read the diff of the last commit, the sign-in paths in both stores, the sign-in and confirm views, and searched functions and `public/js` for other places that create a user name.
- `npm run scan`: 164 files clean. `npm run check`: passed.
- `npm test` (Git bash as the script shell, Node 20.12.2; CI uses Node 22): 235 tests, 230 passed, 5 failed. An export of `main` gave the same counts and the same five test names.
- A throwaway script that ran the real `store-firebase.js` against the SDK stub and recorded the name written to a new profile:

| Path | Name saved |
|---|---|
| Email link, same browser: blank, missing or spaces only | `Member` |
| Email link, same browser: typed name | the typed name |
| Email link, other browser (confirm form), blank | `Member` |
| Google without a display name | `Member` |
| Google with a display name | the display name |
| Phone, blank | `Member` |

- Full e2e suite, mobile and desktop, with a small Node static server (no Python here): 236 tests, 212 passed, 15 skipped, 9 failed. The failures were in `errors`, `flow` and `stats`, which write files to `/tmp`; that folder does not exist on this machine. I reran those three specs from a scratch copy with only that path changed: 46 passed, 14 skipped, none failed.
- Not run: rules tests, and any test against a real Firebase project.

## Earlier findings

- **M1, fixed.** Neither store derives a name from the email on any path that creates a profile (`store-firebase.js:61` and `:80`, `store.js:90`; demo phone already used `Member`; passkey sign-in creates no profile). `Member` meets the users create rule and matches the `safeName` fallback in the functions.
- **L1, fixed** on the sign-in and confirm forms (`app.js:311` and `:346`). See L1 below for the phone field.

## New code

No security issue found. The changes add no user data to markup, no inline script, origin or request, and do not touch credits, payments, uploads or auth calls. The `signin` class on the confirm form and the CSS edits are presentation only.

## Findings

### High

None.

### Medium

None.

### Low

None of these blocks the release.

- **L1. Phone name hint.** `public/js/app.js:304` still says "(new accounts only)" and does not say the name is shown on posts and applications. The phone method is off by default. Fix: use the same hint as the email form before turning it on.
- **L2. Names already saved.** The change applies to new profiles only. An account created earlier with a blank name keeps the email prefix, and so do its posts and applications. I did not check stored data. Fix if any real accounts exist: a one-off admin update of those names.
- **L3. Firebase default untested in the repo.** The new test "R14 a member who gives no name..." runs the demo store only, so a return of the prefix in `store-firebase.js` would not fail CI. Fix: add a unit test with the SDK stub that records `setDoc`.
- **L4. Test plan row.** In `docs/sdlc/TEST-PLAN.md` the new row sits after the "Not covered" paragraph, outside the table. Fix: move it up into the table.

Verdict: PASS
