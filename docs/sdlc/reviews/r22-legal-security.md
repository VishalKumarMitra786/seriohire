# R22 legal pages: security review

Branch feat/r22-legal, uncommitted change. Scope: public/js/legal.js, public/{terms,privacy,refunds,contact}.html, tests/unit/legal.test.mjs.
Method: read the current content of the changed files and checked their claims against firebase/functions, the rules, scripts/build-legal.mjs and the RUNBOOK. The reviewer had no shell, so git diff, `npm test` and `npm run scan` were not run, and the list of changed files is as supplied by the builder. CI must be green.

## Verified
- Escaping: build-legal.mjs escapes & < > " ' in titles, descriptions, headings, body and date; the in-app legalView also uses esc. The canonical path comes from constant keys. The new text adds no markup, link or script. The four pages read consistent with legal.js, and a unit test enforces it.
- Secrets: no key, token or credential in the changed files.
- Personal data: the owner supplied the name, address and support email for public display and confirmed after being told anyone can see them. A search found the address and email only in legal.js and generated pages (not in tests or docs).
- Claims backed by code: INR-only orders by default; credits added only from the signed, idempotent webhook; no card or UPI details stored; resumes unreadable by Storage rules and served by a 10 minute signed link to the applicant or job owner; functions in asia-south1.
- Refunds: a Razorpay `refund.processed` event takes credits back in proportion, once per refund id; a balance that would go negative blocks the account. No automatic refund is promised.

## High
None.

## Medium (fix before production go-live; the first four are in public/js/legal.js, then rebuild)
- M1 Deletion promise is wider than the code. "You can ask us to delete your account and data" but `deleteMyData` (firebase/functions/index.js) keeps job posts with the display name, their job description files (public, never purged while the post document exists), invitations the member sent, the user document marked deleted, and hashed email/phone in `welcomeClaims` forever. No screen in public/js calls it, it acts only on the caller's own uid, and the RUNBOOK has no way to run it for someone who writes in. Fix: state what is kept and why (payment records, one-way hash to stop repeat welcome credits, job posts); add an operator deletion procedure to docs/sdlc/RUNBOOK.md or a "Delete my account" control; delete or anonymise posts and JD files on deletion.
- M2 Processor missing. Job title, location, description and signed-in members' search queries are sent to the Google Gemini API (firebase/functions/search.js), but only Firebase and Razorpay are named. Fix: name the Gemini API and what is sent, and confirm the production key is on a tier whose terms do not use the data for training.
- M3 Collection and visibility incomplete. Skills posts (name, role, skills, about, expected pay, "recently lost my job") are shown to other signed-in members and are not mentioned. Invitations, reports and the public display name on job pages are also missing. Fix: add them to "What we collect" and "Who can see".
- M4 Retention text is stale. It says automatic resume deletion is "not yet live", but `purgeExpiredApplications` exists. Fix: confirm the scheduled job runs on production, then say applications and resumes are deleted 90 days after the job closes or expires. Also say that expired posts and JD files are not deleted automatically. R22 acceptance criteria require this text to match the product.

## Low
- L1 Refund rule is ambiguous (legal.js, refunds). There is one credit balance, so "unused purchased" is undefined when a member also has free credits, and pack discounts make the per-credit value unclear. Fix: state which credits are used first and that the refund is unused credits x (pack price / pack credits); add to the RUNBOOK "check the balance before refunding", otherwise the automatic reversal can block the account.
- L2 The published support mailbox will attract phishing. If it is also an admin or OWNER_EMAILS sign-in (Firebase, GitHub, Razorpay), turn on 2-step verification, or publish the support@ alias from PRODUCTION.md step 16.
- L3 Before passkeys are enabled in production, add the text ADR 0003 requires: passkey data, hashed IP kept about 2 days (TTL policies set), email link as recovery.

## Notes (outside this change)
- Open job documents are publicly readable in full, including `owner` uid and the `reporters` uid list (firebase/firestore.rules). Move reporters to a server-only collection in a later change.
- terms still says "Poster or Applicant" although R14 has one member type.

No dependency, rules, functions, upload limit or rate limit change is in scope. The M items are inaccuracies in policy text with no exposure of money or credentials introduced by this change; they do not block this merge.

Verdict: PASS
