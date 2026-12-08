# R22 support address: security review (post-merge)

This is a **post-merge review**. PR #67 (commit 6f49271) was merged to `main` by mistake without the security record that `pr-gate` requires for `public/js` changes. This record does not change that: the gate was not met at merge time.

Reviewed: `git show HEAD` on branch docs/r22-support-security-record (at origin/main). Scope: `public/js/legal.js`, `public/contact.html`, `public/privacy.html`, `tests/unit/legal.test.mjs`, `docs/sdlc/PRODUCTION.md`, `docs/sdlc/reviews/r22-support-address-qa.md`.

## What I ran (Windows, Node 20.12.2)
- `node scripts/secret-scan.mjs`: 184 files clean.
- `npm run check`: pass.
- `node --test tests/unit/legal.test.mjs`: 13/13 pass.
- `npm test` in the worktree: 248/252. Failing: R5 currency, R21 CSS, R25 per-environment settings, R22 SITE_URL env files.
- `npm test` on LF exports (`git archive`) with the worktree's `node_modules`: HEAD 251/252, HEAD~1 250/251. Only R5 currency fails in both, so this commit adds no failure. The other three worktree failures do not occur with LF files.
- `node scripts/build-legal.mjs`: no change in `git status`, so the generated pages match `legal.js`.
- `git grep` for the old and new support addresses, `mailto:`, `OWNER_EMAILS` and ImprovMX (outside review records).
- Read the account deletion procedure in `docs/sdlc/RUNBOOK.md` and the earlier `r22-legal-security.md`.

Not run: e2e and accessibility tests, rules tests, DNS lookups (MX, SPF, DKIM, DMARC), a test mail, and any check of the ImprovMX, GoDaddy or Gmail account settings. I did not check the CI result of PR #67 or what is deployed.

## Verified
- The change is static text, one test and one runbook line. No functions, rules, payments, auth, uploads, CSP, dependencies or workflows change.
- No new markup, link, script or third-party origin on the site. The browser sends nothing to ImprovMX.
- No secret or token added.
- The support address in the changed pages is now on the product's domain; the old personal mailbox no longer appears in the tracked files searched. It remains in git history, which is not a credential exposure.
- The privacy sentence names both new handlers of support mail, and the following sentence about their own terms and processing outside India covers them. Whether the forwarding is set up as described rests on the owner.
- Email deletion requests: the privacy text asks members to write from their account address, and a sender address can be forged. The RUNBOOK already requires a reply to the sign-in address and an answer from it before anything is deleted, so a forged request alone does not delete an account.

## Findings
High: none. Medium: none.

Low (owner or follow-up actions; none was verified either way):
- L1 `docs/sdlc/PRODUCTION.md` step 16 asks for 2-step verification on the receiving mailbox only. Anyone who controls the ImprovMX account or the GoDaddy DNS can redirect or read support mail. Fix: turn on 2-step verification for both, and say so in step 16.
- L2 `support@seriohire.com` should not be a sign-in for Firebase, Google Cloud, GitHub, Razorpay or GoDaddy, nor be listed in `OWNER_EMAILS`. The app signs people in by email link, so whoever can redirect that mail could sign in as that address. Fix: keep it as a contact address only and record that rule in step 16.
- L3 Step 16 mentions MX and SPF records but no DMARC. Without one, others can more easily send mail that appears to come from the support address. Fix: add a DMARC record (start with `p=none` to observe, then tighten). If replies are later sent "as" the support address, set up SPF and DKIM for that sending service first. Until then, replies from Gmail show the personal address (also QA note 1).
- L4 `public/js/legal.js` privacy "How long we keep it" says nothing about support emails, which can hold account email addresses and payment references. Fix: add one sentence on how long support mail is kept, then rebuild.
- L5 If ImprovMX has a catch-all alias, mail to any address at the domain reaches the inbox. Fix: keep only the aliases that are needed.

## Process
Add this record through a pull request of its own. For later `public/js` changes, wait for a green `pr-gate` before merging.

Verdict: PASS
