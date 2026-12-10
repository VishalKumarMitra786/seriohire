# R26 part 2 (AI fill): security review

Branch feat/r26-import-ai, commit 72a40de, against origin/main 585714e. Design: ADR 0004 section 9 and the two R26 design reviews (findings 9 and 12). Scope: `firebase/functions/import-ai.js`, `imports.js`, `index.js`, env templates, both secrets workflows, `public/js/import-ui.js`, `store-firebase.js`, `store-import-demo.js`, `legal.js` and `privacy.html`, RUNBOOK, COST-MODEL, tests.

## What I ran
- `npm run scan`: 210 files clean. `npm run check`: pass.
- `import-ai.test.mjs` and `import.test.mjs`: 61 of 61 pass.
- `npm test`: 334 tests, 329 pass, 5 fail: R5 currency (locale, as in earlier reviews) and four that match the CRLF checkout of this worktree (static pages in sync with `legal.js`, R21 CSS, R25 env hosts, R22 SITE_URL). I did not re-run them on an LF export. CI must be green.
- Not run: any real Gemini call (none exists yet; ADR and RUNBOOK say the first real check is on staging), rules tests (no Java), e2e and axe.

## Verified
- Owner only: `extractImport` starts with `needOwner` (verified owner email). It also needs `OWNER_IMPORT_ENABLED`, `IMPORT_AI_ENABLED` and a real key. Blocked or deleted accounts are refused inside the transaction.
- Key: sent in the `x-goog-api-key` header, never in the URL. It is a separate secret (`GEMINI_IMPORT_API_KEY`) bound only to `extractImport`; `unset-placeholder` or under 8 characters counts as missing. Logs hold the record id and a short code (`timeout`, `http_<status>`); no key, request, response or provider body is logged or returned. The secrets workflows store a placeholder when the GitHub secret is empty, so a deploy without the key stays inert.
- Order: switches, key, R27 pause (`assertOpen`, so no call to Google while paused), input checks, people gate, then one transaction takes the attempt and writes the content-free record, then `countTokens` (above 7,000 refused), then one `generateContent`. A failed or refused call still counts.
- Caps: 25 a day per owner and 50 a day overall, read and incremented in one transaction on `importUsage/<day>-ai`, so parallel calls cannot pass them. `maxInstances: 3`, 25 second timeout per call (90 second function limit).
- Untrusted input: the document goes in the user turn inside `<document>` tags, the pasted text has any `<document` or `</document` opener neutralised, and the instruction says it is data. No tools, search, URL fetch or grounding. The server fetches nothing the owner names.
- Untrusted output: only schema keys are read; every string is NFKC-normalised, stripped of control and bidi characters, length-bounded, and rejected (left empty and named for the owner to type) if it has `<`, `>`, a markdown link, an injection phrase, or fails `screenPost` (links, emails, phones, scam wording). Skills go through `cleanSkills` and the same screen; `laidOff` and unknown keys are dropped; pay is a bounded positive integer or 0. Output over 20,000 characters, bad JSON or a non-`STOP` finish gives "fill it by hand". The model can fill only form fields. It cannot set the email, consent, owner, `open`, `unclaimed` or any flag: the browser form is the only input to `createImport`, which screens everything again, and nothing publishes without the owner pressing Publish.
- Files: base64 is shape-checked and length-capped before decoding (2 MB decoded). The type is sniffed from content (`%PDF-`, or a zip header with `[Content_Types].xml` and `word/document.xml` present), not from the name or claimed MIME. We never unpack or parse DOCX, so a zip bomb or XML entity attack has nothing to run on our side; the token limit (7,000) refuses anything that expands into a large document at Google.
- Consent and single use: `aiConsent`, a valid `how` and a real, not-future date are required on the server. `importAiRecords` holds owner, kind, how, date, statement version, time and `used`, no content. `createImport` takes only a record id of the same owner and kind, under 24 hours old and unused, reads it inside the publish transaction and marks it used there, so it cannot be reused or taken from another owner; `agreedAi` comes from that record, not the browser.
- People path: `extractImport` and `createImport` both refuse a skills post unless `IMPORT_AI_PEOPLE_ENABLED` is true (default false in all three env templates). Tests cover a changed client. Note this also stops hand-published skills posts while the flag is off, as the ADR states.
- Rules: the new collection is server only (`importAiRecords` already `read, write: if false`).
- Cost worst case: 50 fills a day, each at most 7,000 input and 1,024 output tokens (thinking at the minimum level), about 1,550 a month; COST-MODEL states about Rs 730 a month at the worst case. I could not verify the model's price. `countTokens` and the Firestore use (about 2 reads, 3 writes) are negligible.

## Findings
High: none.

Medium (can wait, because every switch is off in all environments and the people path is off at launch; must be closed before production enable)
- M1 Privacy promise depends on the key. The privacy text says Google handles the text "under its paid terms" (not used to improve products). The code cannot tell the billing tier. Fix: before `IMPORT_AI_ENABLED` goes true anywhere with real people's data, the owner confirms in the Google console that the key's project is on the paid tier (RUNBOOK step 1) and notes it in the release record. If it is not, keep the flag off.

Low
- L1 `sniff` looks for the two DOCX entry names anywhere in the file, so a non-DOCX zip that contains those names is sent to Google as DOCX. Nothing runs on our side and the token cap bounds it. Tighten by reading the first local header names if wanted.
- L2 `aiConsent` and the agreement date are the owner's statement; the server can only record it. `agreedAi` is set only when the browser passes the record id, so an owner who uses AI and then clears the form leaves `agreedAi: false` on that post; the AI record itself still shows the use.
- L3 A pre-filled description or name is only owner-checked text; the filter drops links, contact details, markup and obvious injection, but not misleading plain wording.
- L4 The secrets workflows can overwrite a real `GEMINI_IMPORT_API_KEY` with the placeholder if the GitHub secret is empty (same as the open R26 note for `IMPORT_HASH_KEY`); it fails safe. Keep a copy of the key.
- L5 The privacy text says the record is kept 12 months; unused records are deleted by the daily task after 12 months from the attempt, records of published posts follow the post's consent record. Close enough, but say "about 12 months" if exactness matters.

## Before turning it on
Staging: confirm the paid tier and a budget alert on the key's project, enable `IMPORT_AI_ENABLED` with owner addresses only, run the RUNBOOK checks (pasted job post, PDF, DOCX, an injection test document). Watch the first real response shape (`responseJsonSchema`, `thinkingLevel`), as the ADR says. Production: job posts only, people flag false.

## Follow-up after merge with claim (c78d84a)

Merge commit c78d84a joins origin/main ff31246 (R26 parts 3 and 4 claim and refund, R28) into the AI fill branch. Both sides were compared with git diff origin/main HEAD and git diff c78d84a^2 c78d84a, not only the three-dot form.

### What I compared
- git diff origin/main HEAD over irebase, public/js and 	ests/unit/claim.test.mjs shows only the AI additions. The main-side comparison lists the same 24 AI files and nothing else, so the merge added nothing beyond the two sides. No claim, refund, R28 or R27 line is removed.
- irebase/firestore.rules, public/js/claim-ui.js, public/js/import-rules.js: identical to origin/main (empty diff).

### Protections still present
- imports.js publish transaction: one Promise.all reads user, suppression, address use, day usage, the shared mail budget (udgetRef), the daily activity doc (-<day>) and the AI record (only when an id is sent). 	akeSlot, 	akeBudget and 	x.set(budgetRef(), ...) are intact in both create and esend. checkAiRecord still demands same owner, same kind, used !== true and under 24 hours, and the record is marked used with postId in the same transaction (single use). greedAi comes from the record. The people gate sits before any write.
- index.js: extractImport sits beside listMyImports, claimImport, ejectImport, the activity triggers, previewImport, emoveImport, stopImportEmail and efundUnanswered; none was lost. listImports still takes fter (paged, startAfter). ownerCheck returns the AI flags only to an owner with import on. AI housekeeping runs in its own try before the claim housekeeping.
- import-ai.js (unchanged by the merge): key only in the x-goog-api-key header; caps 25 per owner and 50 global, read and written in one transaction before any call; consent record holds no content; nothing from the document is stored or logged; output screened; 7,000 token limit.
- store-firebase.js and store-import-demo.js: only the AI additions. legal.js: the Gemini processor paragraph is present and the claim and refund wording from main is untouched.
- 	ests/unit/claim.test.mjs: the one change adds IMPORT_AI_PEOPLE_ENABLED: true to the params so its skills-post cases still run under the new people gate. No assertion is weakened; the gate itself is covered by import-ai.test.mjs.
- Env files (local, staging, production): IMPORT_AI_ENABLED=false and IMPORT_AI_PEOPLE_ENABLED=false in all three; existing import switches unchanged.

### What I ran
- 
ode scripts/secret-scan.mjs: 231 files clean.
- import-ai, import and claim unit files: 90 of 90 pass.
- All unit files with 
ode --test tests/unit/: 345 of 355 pass. Failures are the known local ones (R5 currency, R21 CSS, R25 env hosts, R22 SITE_URL) plus five files that import the Firebase web SDK from an https URL and cannot load under plain 
ode --test here (ERR_UNSUPPORTED_ESM_URL_SCHEME; passkey-client, qa-r16-r18, stats-client, store-firebase, R27 web store). None touch the merged server code. CI must be green. Not run: rules tests, e2e, any real Gemini call.

### New findings
None. M1 and L1 to L5 above stand unchanged. M1 must still be closed (paid tier confirmed) before the AI switch is turned on anywhere with real data.

Verdict: PASS