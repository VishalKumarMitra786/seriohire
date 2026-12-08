# R22 privacy, terms and refund text: security and privacy review

Branch `feat/r22-privacy-terms` at `bc5eec4`, `git diff origin/main...HEAD`. Scope: `public/js/legal.js`, the four generated pages, `tests/unit/legal.test.mjs`, `tests/e2e/legal.spec.mjs`, `TEST-PLAN.md`, `code-review.md`. No functions, rules, stores, dependencies or workflows change in this diff.

## What I ran
- `npm run scan`: 169 files clean. A pattern search of the diff for Razorpay, Google and GitHub keys, private keys and mobile numbers: no matches.
- `npm run check`: no errors.
- `node --test tests/unit/legal.test.mjs`: 11 pass, 0 fail.
- `npm test` (Node 20.12.2, Windows, `core.autocrlf=true`): 245 tests, 241 pass, 4 fail (`currency` R5: `navigator is not defined`; `mobile-nav` R21 CSS; `passkey` R25 env files; `render-config` R22 env files). None of these test files is in the diff. I take them to be Node version and CRLF effects, but did not run them on `origin/main` or on Node 22. CI must be green.
- Read the text against `firebase/functions` (index, lifecycle, search, payments, identity, history, passkey, seo, talent, stats), both rules files, `store-firebase.js`, parts of `store.js` and `app.js`, `config.js`, and the RUNBOOK deletion procedure.
- Not run: e2e and axe, rules tests, any emulator, staging or production call. The scheduled deletion jobs and the Gemini and Razorpay calls were checked in source only.

## Verified
- Visibility: skills posts reach signed-in members only through `listTalent`, without email or account ID; applications are readable by applicant and job owner; resumes are unreadable by clients and served by a 10 minute signed link; invitations are readable by both parties; open job records include `owner` and `reporters` even after expiry.
- Gemini gets job title, location and description, and signed-in search words only. The query cache holds no account ID. Resumes and skills posts are not sent.
- Razorpay gets amount, name, email and account ID (plus the credit count). Card and UPI details are not stored.
- Retention: 90 days after the earlier of expiry and closure, orphan files after 2 days; the listed records have no automatic deletion.
- Deletion: the removed and kept lists match `deleteMyData`. There is no delete button, and the RUNBOOK has a manual procedure for emailed requests, which covers earlier finding M1. M2 to M4 and L1 in `r22-legal-security.md` are addressed in the text.
- Published business name, address and support email are the owner-supplied ones. No other personal data or secret was found in the diff.

## High
None.

## Medium (fix before this merges)
- M1 False statement about names. `public/js/legal.js` privacy, "What we collect": "If you give no name, we use the part of your email before the @." Since commit `4446941` (#59, merged into this branch) the default is `Member` (`public/js/store-firebase.js` `ensureUser`, and `store.js`). Failing case: sign up with no name; the account is named `Member`. Fix: say "If you give no name, we show Member." Accounts created before that change may still carry the email prefix, so it is worth adding that. Rebuild the pages and add an assertion to `legal.test.mjs`.
- M2 Free invited application is not delivered at a zero balance. Terms, "Free use", says it costs nothing. `store-firebase.js` `apply` calls `needCredit()` first, which throws `NO_CREDITS` when the balance is below 1 and the caller is not the owner, so `applyToJob` is never reached although the server would accept it free. Failing case: invited member with 0 credits and 0 free applications used. The screen says "free", then refuses. The bug predates this diff; the demo store behaves correctly. Fix: skip the check for an invited free application (own PR with a test), or until then state that a balance of at least 1 is needed.
- M3 Job description files are more exposed than stated. `firebase/storage.rules` has `allow read: if true` on `jd/{uid}/{file}`, and `read` includes `list`. The account ID is in every open job record, so anyone can list all of that member's description files, including those of closed or hidden jobs, without having a link. The text says "Anyone with the link can download". Found by reading the rules; not run against an emulator. Fix: change to `allow get` in a separate rules change with a rules test (preferred), or say that anyone can find and download these files, also after the job closes.

## Low
- L1 Omissions worth one sentence each: SerioHire staff can access stored data, including resumes ("only you and that poster can get a download link" reads as if nobody else can); a member who invites you can see your account ID (the invite record holds `talentOwner`); after deletion, Razorpay and Google keep their own records and logs (the RUNBOOK says this, the policy does not); Razorpay's payment window runs in the browser and collects data under its own policy; technical logs include IP addresses.
- L2 Before production go-live, confirm that the three scheduled jobs run there (R12 is still "pending staging verification") and that the Gemini key is on a tier whose terms do not use inputs for training.
- L3 Before passkeys are enabled in production, add the passkey and hashed IP text that ADR 0003 requires. The new unit test forbids the word "passkey", so it must change with it.
- L4 `tests/unit/legal.test.mjs` repeats the full business address. It is already public, but importing and pattern-checking it would avoid a second copy.
- L5 `docs/sdlc/PRODUCTION.md` line 23 still lists these text corrections as outstanding.
- Note for the owner, not a code check: the pages state no minimum age and name no grievance contact beyond support. Ask for legal advice on India's data protection law before launch.

No money, credit, auth or secret exposure is introduced by this change. M1 to M3 are places where the published text does not match the product, which R22 requires, so they need fixing and a new review record.

Verdict: PASS WITH FIXES
