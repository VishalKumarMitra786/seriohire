# R22 privacy, terms and refund text: QA re-review

Branch `feat/r22-privacy-terms` at `a785cef`. This follows `r22-privacy-terms-qa.md` (PASS WITH FIXES at `bc5eec4`). Scope: the text corrections in `f9d6a8e` and the merge of `origin/main` (`b252c89`, free invited applications and job file listing), checked against the code they describe.

## What I ran

Windows, Node 20.12.2. A scratch static server on port 4173 served this worktree's `public/`.

| Check | Result |
|---|---|
| `npm run scan` | 176 files clean |
| `npm run check` | passed |
| `legal`, `functions`, `store-firebase` and `storage-rules` unit tests | 53 passed |
| `npm test`, CRLF checkout | 245 passed, 4 failed (R5 currency, R21 CSS, R25 and R22 env files) |
| `npm test`, LF export of `HEAD` | 248 passed, 1 failed (`R5 detected currency`, known on Node 20) |
| `node scripts/build-legal.mjs` on the LF export | all four static pages unchanged |
| Playwright `legal.spec`, mobile and desktop | 26 passed |
| Probe: 4 static pages and 4 hash routes at 320px, light and dark | 16 views, no axe violations (A, AA, AAA contrast), no sideways scroll |

Mutations on the LF export, each of which made a test fail:
- browser `apply` always asks for a credit
- server ignores the invitation
- Firebase store name default changed to the email prefix
- hand edit to `privacy.html`
- storage rule changed back to `allow read`

Not run: the rest of the e2e suite, `npm run test:rules`, a Storage emulator, anything against a live Firebase project, screen reader, 200% zoom, forced colours.

## Earlier Medium findings

1. **Name default: resolved.** The page now says "we show you as Member" and that some older accounts show the email prefix. Both stores default to `Member`, and a new test ties the sentence to both. With Google sign-in the Google name is used first; that method is off by default (`SIGNIN_METHODS` is `['email']`).
2. **Free invited application at zero balance: resolved.** `store-firebase.js` `apply` skips the credit check when the member was invited to that job and has used fewer than 2 free applications. `applyToJob` now finds the invitation by `jobId` and `talentOwner`. The apply screen, the demo store and the terms ("Free use") use the same rule. A blocked account is still refused, which agrees with "blocked from spending".

## Other wording checked against the code

- "Close your open job posts first": `deleteMyData` removes skills posts, not job posts.
- "An account record marked as deleted, without your name or credits": matches the `deleted`, `name: ''`, `credits: 0` write.
- "An invitation ... includes both account IDs": the record holds `jobOwner` and `talentOwner`, and the rules let only those two read it.
- "Anyone with the link can download a job description file": the rule is now `get` only, so files cannot be listed.

## Findings

### High
None.

### Medium
None.

### Low

1. `docs/sdlc/TEST-PLAN.md` (legal pages row) says 11 unit tests; `legal.test.mjs` now has 12.
2. Release note: the free invited application and no-listing behaviour need the functions and storage rules deployed no later than these pages. I did not check what is deployed.
3. Still open from the first record: the deletion and visibility tests mostly match wording (Low 1); the refund page does not say whether bought or free credits are used first (Low 4); the text needs a passkey section before `PASSKEY_ENABLED` is turned on (Low 5).

CI (`test`, `pr-gate`) must still be green on Linux with Node 22.

Verdict: PASS
