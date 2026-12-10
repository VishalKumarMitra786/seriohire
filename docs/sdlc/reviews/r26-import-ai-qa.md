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

Verdict: PASS
