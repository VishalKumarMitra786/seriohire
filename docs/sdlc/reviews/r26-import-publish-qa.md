# R26 owner import, first slice: QA review

Branch `feat/r26-import-publish`, commit `86124ed` against `origin/main` (33 files). Scope: publish by hand with consent, notice email, label, held rows, removal, housekeeping, all switches off. Checked against R26 in `REQUIREMENTS.md` and ADR 0004 ("Build status", "Required in the build").

This passes the slice **with the switches off**. It is not a sign-off to turn any switch on in production.

## What I ran
- `npm run scan`: clean (196 files). `npm run check`: pass. `node scripts/build-legal.mjs`: no diff in the generated pages.
- Unit tests (Node 20): 292 tests, 290 pass, 1 skipped (no usable bash), 1 fail: the known local "R5 detected currency".
- Full Playwright run, 390px and 1280px: 244 pass, 20 skipped, 8 fail. All 8 are `errors.spec` and `flow.spec` writing to the missing `C:\tmp`. A scratch copy of those two files with another folder passed 32 of 32.
- Own probes: server-rendered `/jobs` and job page with an added job, axe AAA, light and dark, 1280px, 390px and 320px with 200% text: no violations, no sideways scroll. Keyboard-only form entry reaches every field in order and "Review" works. Demo input and removal edge cases.
- Looked at a sample of the builder's screenshots (320px/200%, 390px light and dark).
- Not run: Firestore rules tests (no Java, CI only), a real deploy, real Resend delivery or DNS.

## Acceptance criteria
| R26 criterion | Result |
|---|---|
| Owner only | Met (unit, e2e) |
| Switches off by default, server refuses, no link | Met. See L4 for a cached link |
| Address, typo warning, full confirmation | Met |
| Publish hidden until accepted, free, counted once, limits | Met |
| Consent record, 12-month deletion | Met. No AI records yet |
| Honest label, no JobPosting data | Met |
| Emails: fixed text, own links, limits | Met for the live notice. "This is mine" and activity mail are not built (stated in the ADR) |
| Remove link and removal, refund once | Met. See M1 |
| Held until claimed, no invite from an added job | Met |
| Say so first, terms, privacy, refunds | Met for this slice: the text promises only what removal does |
| Owner account deletion | Met |
| Accessibility and mobile | Met: zero axe violations, focus and status messages, no sideways scroll |
| Demo parity and tests | Mostly met. See L1 |
| AI fill, claim, ten days, activity mail, go-live | Not built, not reviewed |

Required in the build: N1, N5 and N6 are built with tests. N3 is built and tested for removal (the claim half comes with claim). N2 and N4 belong to claim.

## Switches off and deploy
- Members see no new link, label or screen. What does change: the terms, privacy and refund text; one `ownerCheck` call per browser session from the signed-in home (cached for non-owners); small global CSS wrapping rules; job embedding now re-reads the job first. `deleteMyData` and the daily cleanup run one empty query. Existing flows pass.
- The default site deploy (`firestore,storage,hosting`) does not include functions and needs no new secret.
- Both secrets workflows store `unset-placeholder` for an empty `RESEND_API_KEY` or `IMPORT_HASH_KEY`, and the code treats it as unset. The first functions deploy must go through the secrets workflow: the "Deploy" workflows with `only=functions` would fail until the two secrets exist. The RUNBOOK says so.

## Findings
High: none.

### Medium (can wait because the switches are off; fix before turning them on)
- **M1.** `firebase/functions/imports.js` `list()` returns only the newest 100 imports, and `#/import` is the only way to "Remove" or "Mark bounced". With up to 60 imports a day, a take-down request or bounce for an older live post cannot be handled from the site. The person's remove link still works. Fix: page the list, or search by post or address.

### Release condition (already stated in the ADR and RUNBOOK, not enforced by code)
- Until claim and the 10-day pass exist, an applicant to an added job gets the credit back only if the post is removed. If it just expires or the owner account closes it, nothing returns it, and `purgeExpiredApplications` later deletes the record, so a late removal cannot refund it. Keep every switch off in production.

### Low
- **L1.** Demo parity (`public/js/store-import-demo.js`): a package of -5 is accepted and stored (confirmed in the browser; the server refuses it); stale pending posts are never removed after 7 days; no control-character check; removing a skills post frees its slot in the daily limit.
- **L2.** App JavaScript grows from 110.8 KB to 130.7 KB uncompressed (about 45 KB gzipped). About 11 KB is the demo import module, which Firebase users also download because `store-firebase.js` imports `store.js`. Load it only in demo mode.
- **L3.** At 320px with 200% text, words split mid-word on the apply screen ("assista/nt", "Submi/t") and the import selects are cut short. No sideways scroll, nothing lost for axe.
- **L4.** `store-firebase.js` `importAccess` caches "owner, on" for the tab session, so after switching off the link and form stay until a new session; the server still refuses.
- **L5.** A removed added job stays in the owner's "My jobs" as "Removed post, Closed, ₹0".
- **L6.** Test gaps: no browser test presses "Send again" or covers email switched off; server-rendered pages have no automated axe test. `TEST-PLAN.md` is otherwise updated.

Verdict: PASS
