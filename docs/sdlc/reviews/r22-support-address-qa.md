# QA record: R22 support address (chore/r22-support-address, commit d3a943e)

Verdict: PASS

## Scope
`git diff origin/main...HEAD`: `public/js/legal.js`, `public/contact.html`, `public/privacy.html`, `tests/unit/legal.test.mjs`.

## What was run (Windows, Node 20.12.2)
- `git grep -i -E "kumarmitra|@gmail"` on tracked files: the old support address is gone. The remaining hits are the GitHub handle (CODEOWNERS, HANDOFF.md) and test fixtures or assertions; none is user-visible.
- `tests/unit/legal.test.mjs`: 13/13 pass, including the static-page sync test and the new support address test.
- `npm test`: 248/252 pass. The 4 failures (R5 currency, R21 CSS, R25 passkey env, R22 SITE_URL env) also fail on a `git archive` export of `origin/main`. That export had one more failure (static-page sync); its files had CRLF line endings, the worktree's do not.
- `tests/e2e/legal.spec.mjs`: 26/26 pass on mobile and desktop (axe A/AA, AAA contrast, no sideways scroll at 320px). Port 4173 was free first. `python3` is not installed here, so a temporary Node static server served `public/`.
- `npm run scan`: 183 files clean.

## Wording
- Contact shows `support@seriohire.com`; the reply-time promise is unchanged.
- The new privacy sentence names ImprovMX (forwarding) and Google Gmail (reading), under "Who processes it for us". The existing line about providers' own terms and processing outside India follows it and covers both.
- "Last updated 8 December 2026" matches today.

## Not verified
- Mail delivery: relies on the owner's confirmation. No test mail or DNS lookup was run.
- The full e2e suite was not run (legal spec only).

## Notes (not blocking)
1. Replies sent from Gmail will show the personal Gmail address unless "Send mail as" is set up for the support address. The privacy sentence only says mail is read in Gmail.
2. `docs/sdlc/PRODUCTION.md` step 16 is now out of date: it describes GoDaddy forwarding and says the legal pages publish a different address.
3. Turn on 2-step verification for the receiving mailbox, if not already on (PRODUCTION.md step 16, r22-legal-security L2).
