# Optional Name field (R14, R18, PR 90): security review

Scope: full `git diff origin/main...HEAD` at c614ad1 (public/js/app.js, public/css/styles.css, e2e specs, tests/unit/store-firebase.test.mjs, design note). `node scripts/secret-scan.mjs`: 271 files clean. `tests/unit/store-firebase.test.mjs` (with the stub loader, as `npm test` runs it): 15 of 15 pass. Rules tests were read, not run (no Java here); CI runs them.

## What changed
The Name input is always visible and marked optional on /signin (email), /confirm and the phone code form; the old "New here? Add your name" disclosure is gone. The "link sent" message gained wording and a scrollIntoView call. No function, rule, auth, payment or config file changed.

## Checks
- Length cap: unchanged. `ensureUser` stores `nm.slice(0, 60)`; Firestore create rule requires `name` to be a string of 1 to 60 characters. A blank field falls back to the provider display name or "Member" (`(name || '').trim() || u.displayName || 'Member'`), so the rule's non-empty check still holds and no blank name can be written. Update rule is unchanged (name 1 to 60).
- Server-side authority: the profile is written only by `ensureUser` via `setDoc` under the existing create rule: uid match, `credits == 0`, `role == 'member'`, keys limited to name, role, credits, currency. Update allows only name, currency, emailOff. A client cannot set `credits`, `welcomed`, `blocked` or `deleted`. No rule change in this PR.
- HTML injection: the new "link sent" message is set with `textContent` (`$('msg').textContent`), so the echoed email is not parsed as HTML. The new label and hint are static strings. The name is displayed escaped: header button uses `textContent` and `setAttribute` (app.js:114); bylines and lists use `esc()` (applicantName, ownerName, p.name). `ensureUser` and the new test touch no markup. No unescaped name in `innerHTML` found in the paths this change affects.
- Auth flow: unchanged. `signIn` still sends the link with `url: location.origin + '/'` and `handleCodeInApp: true`; no redirect parameter from user input, so no open redirect. `jb_pending` still holds only `{ email, name, role: 'member' }` (the new unit test pins this with a blank name) and is removed in `finishLink` after a successful sign-in.
- Welcome credits: untouched. `claimWelcomeCredits` is a server call; identityKeys logic in functions is not in the diff.
- Third parties and CSP: none added. No new script, inline handler, style attribute or external request; the CSS change is a two-line style adjustment.

## Findings
High: none. Medium: none.
- L1 (Low, note, pre-existing): `jb_pending` is removed only after a successful `finishLink`, so a failed attempt leaves the email and name in localStorage on that device until the next success. Data is the user's own and same-origin only; not changed by this PR.
- L2 (Low, note, pre-existing): the name is not stripped of `<` and `>` at write time (the passkey name in store.js is). Every display path found escapes it, so this is defence in depth only.
- L3 (Low, note): the demo store (`store.js`) was not changed and is not a production path.

Reviewed commit: c614ad13d867d638c520037717a2225afb4d54d9

Verdict: PASS
