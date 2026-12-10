# R26 part 2, AI fill for owner import: QA review

Branch `feat/r26-import-ai`, commit `72a40de`, on `origin/main` `585714e` (R27 in, R28 not merged). Against the R26 acceptance and ADR 0004 section 9 and "Required in the build". 9 December 2026. Windows, Node 20.12.2.

## What I ran
- `npm run scan`: clean (210 files). `npm run check`: no errors.
- `npm test` on an LF copy: 334 tests, 333 pass; the one failure is the known Node 20 `navigator` limit.
- Full e2e, mobile and desktop, from that copy with `/tmp` redirected: 286 passed, 20 skipped, 0 failed. This includes the new `import-ai` spec (light and dark, 320px at 200% text, keyboard) and the existing `import` spec.
- Read `import-ai.js`, the `imports.js`, `index.js` and screen changes, the demo store, the workflows, RUNBOOK, ADR and cost text.
- Not run: any real Gemini call (none exists in the tests; see below), rules tests (no Java; no rules changed in this branch).

## Acceptance
| Criterion | Result |
|---|---|
| Owner only | Met: `extractImport` uses `needOwner`; a non-owner gets nothing |
| Switches off means no change | Met: `OWNER_IMPORT_ENABLED`, `IMPORT_AI_ENABLED` and `IMPORT_AI_PEOPLE_ENABLED` all default false in all three env files; `ownerCheck` returns the same shape for non-owners and for owners with import off; with AI off no AI box shows and publishing by hand is unchanged. One deliberate change, see Low 2 |
| Paste, or one PDF or DOCX up to 2 MB, type by content | Met: type sniffed from the bytes (`%PDF-`, or a zip with the DOCX entry names); never unpacked; `.doc` and others refused; the server fetches no URL |
| Consent before the call | Met: the server refuses without the tick, how, and a real date not in the future, and with both or neither of text and file; the refusal happens before any call |
| Record without content, 50 a day, failures counted | Met, and stricter: attempt and record are written in one transaction before the call; 25 a day per owner and 50 overall (the 25 is an addition recorded in the ADR) |
| Only the post fields filled; nothing published | Met: only known keys, bounded lengths, pay a bounded integer; no email, contact detail or "laid off" mark; the form is filled for checking and publishing stays a separate press of "Publish now" |
| Untrusted input and output | Met: the document is wrapped and told it is data; injected text, HTML, links, markdown links, contact details and scam wording are screened. A field that fails is left empty and named to the owner, never silently replaced |
| AI use at publish | Met: `aiUsed` comes from the server record (same owner and post type, within 24 hours, used once), never from a browser flag |
| Manual fallback and plain failure messages | Met: no key or a placeholder, switched off, too long, daily limit, error, timeout, nothing usable and bad JSON each give a plain message ending "Fill the form by hand"; focus moves to the message |
| Spend pause (R27) | Met: the pause is checked before any call; the screen shows the paused note and no form |
| People path off by flag, server and screen | Met: the server refuses a skills fill and a skills publish unless `IMPORT_AI_PEOPLE_ENABLED` is true, whatever the client sends; the screen then shows only "Add a job post" |
| Demo store parity | Met: same switches, consent, caps, refusals and record rules; a fake "Key: value" extractor |
| No real Gemini in tests | Met: unit tests replace `fetch` and assert only the Gemini URL is called; e2e uses the demo extractor; the key is a placeholder |
| Accessibility | Met: axe AAA, light and dark, at 320px, after a fill, and at 200% text; no sideways scroll; focus to messages; Tab reaches "Fill the form" |

## Findings
High: none.

Medium: none.

Low
1. The consent tick text shows a question mark instead of an apostrophe: "sent to Google?s Gemini AI service" (`public/js/import-ui.js` line 30, a literal `?`). This is the owner-facing consent wording, so fix it (use "Google’s" like the other copy) and add the exact sentence to the e2e test.
2. With `OWNER_IMPORT_ENABLED` on but `IMPORT_AI_PEOPLE_ENABLED` off (the default), skills posts can no longer be published by hand either, which the first slice allowed. This follows the owner's job-posts-only decision and the RUNBOOK says so, and import is off in every environment today, so nothing live changes. `REQUIREMENTS.md` R26 still lists the person path and the 50-a-day limit without these two changes; update it.
3. AI records are deleted 365 days after they are made, not 12 months after the post ends as R26 says for the consent record. That is earlier, not later, so it errs on the safe side; align the wording.
4. First real call is untested by design: the Gemini request shapes (`responseJsonSchema`, `thinkingLevel: MINIMAL`, DOCX inline) are checked against Google's documents only. The RUNBOOK makes this the first staging check, and a failure shows "AI fill did not work this time" with the form still usable.


## Follow-up after merge with claim (c78d84a)

Branch `feat/r26-import-ai` at merge commit `c78d84a` (origin/main with R26 parts 3 and 4 and R28 merged in). Re-run by the QA engineer on 11 December 2026, Windows, Node 20.12.2, from an LF copy made with `git archive`.

### What I ran
- `node scripts/secret-scan.mjs --all` (in the worktree, which has git): 231 files clean.
- `npm run check`: no errors.
- `npm test` (LF copy): 392 tests, 391 pass. The one failure is the known Node 20 `navigator` limit (R5 detected currency). The R21 CSS, R25 env and R22 SITE_URL failures seen on CRLF checkouts do not occur on the LF copy.
- Full e2e, mobile and desktop, LF copy, static server on port 4173 (no python available; a small Node server was used and stopped afterwards): 354 tests, 326 passed, 20 skipped, 8 failed on the first run. All 8 failures were the same environment problem: four specs write test PDFs to `/tmp`, which on Windows is `C:\tmp`, and that folder does not exist here. After pointing `/tmp` at a scratch folder in the copy only (the tracked files were not touched), `errors.spec` and `flow.spec` passed in full (32 of 32, both projects). Net result: 0 real failures.
- Specs that exercise the merged features together all passed: `import-ai` (AI fill, caps, failure text, injection screening, 320px at 200% text, axe AAA light and dark), `import` (claim, apply, remove pages, owner removal), `updates` (R28 counts in quick links and menu, cleared on opening, desktop header within focus padding with both counts), `mobile-nav` (menu and account placement, tab order, header height), `stats`, `legal`, `spend-pause`, `passkey`, `inr-only`.

### Checks
- AI consent line now reads "Google's Gemini AI service" with a plain apostrophe (`public/js/import-ui.js` line 30). Low 1 from the first review is fixed.
- All three switches are `false` in `local.env`, `staging.env` and `production.env`: `OWNER_IMPORT_ENABLED`, `IMPORT_AI_ENABLED`, `IMPORT_AI_PEOPLE_ENABLED`. (`PASSKEY_ENABLED` is true in local and staging by the owner's earlier decision, false in production; unrelated to R26.)
- Legal text matches behaviour: privacy page and `legal.js` say the owner pastes or uploads text only with the person's agreement, the owner records it, Google processes it under paid terms and it may be processed outside India, we keep no text or file, and we keep a content-free record for 12 months. The code deletes records after 365 days, which agrees. The owner checks and publishes by hand, which matches the form flow.
- No merge damage found: no regressions in AI fill, claim screen, account menu position, news counts or legal pages.

### Findings
High: none. Medium: none.

Low (carried from the first review, not blocking): Low 2 (skills posts cannot be published by hand while `IMPORT_AI_PEOPLE_ENABLED` is off; update REQUIREMENTS.md R26) and Low 4 (first real Gemini call untested by design; first staging check in the RUNBOOK) still stand. Low 3 is resolved: the 365-day deletion matches the "12 months" wording on the privacy page.

Verdict: PASS
