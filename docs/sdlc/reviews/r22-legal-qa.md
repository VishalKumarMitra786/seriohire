# QA review: R22 legal and business fields (branch feat/r22-legal, uncommitted)

Reviewer: qa-engineer. Date: 7 December 2026.

Verdict: BLOCK

Reason: not signed off because this session had no shell. `npm test`, `npm run test:e2e`, axe, git diff and browser checks were NOT run by QA. No defect in the field filling was found by reading the files. A new QA record with the final result is needed once the tests have been run.

## Checked by reading files

| R22 "Legal and business fields" | Test | Result |
|---|---|---|
| No `[TO CONFIRM]` marker left | `tests/unit/legal.test.mjs` "no unfilled legal fields" | Met: no match anywhere under `public/` |
| Owner values present (name, address, GST not registered, support email, 2 working days, Vadodara courts, no phone, refund wording) | refund wording is asserted; the other values have no assertion | Present as described in the task |
| Static pages match `legal.js` | `legal.test.mjs` "static pages are in sync" | Four pages match on reading |
| Pages accessible at 390px and desktop | `tests/e2e/legal.spec.mjs` (9 tests, 2 viewports) | Not run by QA. Builder reports 18/18 |
| Privacy and terms match the product | none | NOT met (below) |

No new controls or forms, so keyboard order is unchanged by reading, and the double submit, expired job and no credits cases do not apply.

## Still to run
1. `npm test`, and `npm run test:e2e` (at least `legal.spec.mjs`). CI on Node 22 is acceptable evidence.
2. Contact page at 320px and 200% zoom: no sideways scroll. The email address is one long unbroken word and paragraphs have no `overflow-wrap`; by estimate it only just fits.
3. Builder's unit failures. Mobile-nav CSS: explained by reading (the working copy of `styles.css` has CRLF and the test expects LF). Currency and passkey: cause not verified. None of these tests imports `legal.js`.

## Test gaps
- `legal.spec.mjs` runs axe with A and AA tags only, so the AAA contrast rule required by CLAUDE.md is not checked on these pages.
- No 320px reflow assertion.

## Text that does not match the product (follow-up, not a blocker for this PR)
It predates this change and the owner scoped it out. It does keep the R22 criterion open, and must be fixed before production launch. `PRODUCTION.md` planned it for this same PR, so the PR description should say it is deferred.

- Terms: describes Poster and Applicant roles (R14 has one member type).
- Terms and refunds: say every application costs 1 credit; invited applications can be free (R13). Welcome credits (R16), skills posts and invitations are not covered.
- Privacy: "your role" is listed as collected; automatic resume deletion is called "not yet live" although the code exists (confirm it is deployed before changing the text).
- Privacy: omits skills posts (including the lost-job flag shown to posters), passkey data (R25), and the Gemini processor for job text and search queries.
- Privacy: offers deletion of account and data, but a deleted-account marker, anonymised ledger and payment rows, and welcome-claim records are kept.
- Sign-in: text mentions email link only. This matches the launch default (R18); the criterion's "three sign-in methods" is itself out of date and the product owner should reword it.

## Wording to raise with the owner (not blocking)
- Terms say credits "have no cash value" while the refund page now allows a refund of unused purchased credits. Add "except as in the Refund Policy".
- There is one credit balance, so "unused purchased" is undefined when free and bought credits are mixed. State which are used first.
- Terms "Who we are" reads "run by SerioHire, operated by ...".
