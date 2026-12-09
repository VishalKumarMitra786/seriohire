# R27 monthly spend pause: security review

Branch feat/r27-spend-pause, commit bff5c23, against origin/main 19bf677. Design: `docs/sdlc/adr/0005-spend-pause.md`. Scope: `firebase/functions/spend.js`, `index.js`, env templates, `firestore.rules`, the web stores and screens, RUNBOOK and PRODUCTION deploy steps, unit, rules and e2e tests.

## What I ran
- `npm run scan`: 202 files clean. `npm run check`: pass.
- `npm test` on an LF export of bff5c23: 308 tests, 307 pass, 1 fail ("R5 detected currency is a known code", not touched here; it looks like this machine's locale). In the CRLF worktree, 4 more tests fail on line endings. CI must be green before merge.
- `tests/unit/spend.test.mjs` alone: 16 of 16 pass.
- Not run: rules tests (no Java here; rules and the new test were read), e2e and axe, any deploy or real budget message. No package files change, so no new dependency audit.

## Verified
- Server gate: `createJob`, `createTalent`, `applyToJob`, `inviteSeeker`, `createOrder`, `createImport`, `resendImportEmail` refuse before any write, charge, upload record, Razorpay call or email; owners included. Sign-in and owner checks still run first. A failed state read refuses (fails closed).
- AI: `searchJobs` returns before the usage row and the Gemini call and the browser falls back to keyword results; `embedJob` checks too.
- Money: `razorpayWebhook`, reversals and `deleteMyData` do not read the state. Tests show capture and refund while paused. An order made before the pause can still be paid and is credited. Credit logic is unchanged.
- Rules: `siteStatus/public` allows get only; no list or write; other ids denied. `spendState` denies all. The public document holds one boolean; cost, limit and override stay server and console only.
- Spoofing: neither new function is callable from the web. Publishing needs Pub/Sub rights in the project (the budget service account, project principals). Bad JSON, non-INR, bad numbers, old and future months change nothing and are logged.
- Stale and repeated messages: highest cost of the current Pacific month wins inside a transaction, so a late or duplicate message cannot un-pause. The mirror re-reads the state and writes only the public flag, so it cannot loop or restore an old value.
- Override: only a console or server write can set it; `pause` holds, `resume` is dropped by the next month's first message, other words are logged.
- No billing or IAM code. `maxInstances` 10 is now the default; lower per-function values still apply.
- Browser: the note is static text, the job title stays escaped, a failed flag read shows the normal page and the server still decides.
- Deploy: the pinned `firebase-tools` creates the topic when the function is first created and not on update, so Pub/Sub Editor is needed once. The deploy account can already deploy code, so the role adds no real escalation.

## Findings
High: none. Medium: none.

Low
- L1 `docs/sdlc/PRODUCTION.md` step 7 grants Pub/Sub Editor but step 14 does not remove it, and RUNBOOK says "may remove". While kept, the deploy key can publish a fake budget message. Fix: say remove it after the first successful deploy, and add it to step 14.
- L2 RUNBOOK "Connect the budget": only the `seriohire` topic is connected, so staging never pauses by itself, although its cost counts towards the limit. A runaway on staging (open callables, Gemini key) would pause production and keep spending. Fix: connect a second all-projects budget to the staging topic, or state this and the manual staging override.
- L3 `firebase/functions/spend.js` `parseBudget`: the message is not tied to a budget or billing account id, so any project principal with publish rights (a default service account with Editor, for example) can pause the site for the month. It cannot un-pause. Recovery: delete `spendState/current` (the next real message restores the figures) rather than `override=resume`, which also switches off the limit for the month. Add that line to RUNBOOK "Pause or resume by hand".
- L4 Enforcement depends on messages arriving; silence is only found by looking at `updatedAt` (documented). The limit is not a hard cap: billing lag, page views, direct Storage uploads and running actions continue (documented in ADR 0005). Budget figures may not include tax; confirm against the first invoice.

## Before release
Deploy functions, then rules and site. Run the staging publish test in the RUNBOOK, and after connecting the real budget confirm `spendState/current` appears with this month and `updatedAt` stays under a day old.

## Follow-up: 228dc53, 092139e and the merge (HEAD 4638312)
- Server side is unchanged since bff5c23: no change to functions, rules, workflows or package files. The merge only brings in the R25 staging passkey change, reviewed in `r25-passkeys-staging-security.md` (staging only; production still off).
- 228dc53 hides paid buttons (home, search results, empty list) while paused and adds `aria-describedby` on the result count. These are static strings; no user text is added unescaped. This only removes UI; the server gate is what enforces the pause, so hiding adds no risk.
- 092139e adds `go()` so sign in, sign out, link confirm, Post job and Apply draw the next page once. It sets `location.hash` only to fixed routes or the search address built with `encodeURIComponent`. No new input reaches HTML, no auth or credit logic changes, and a refused paused action still shows its message.
- Re-run: `npm run scan` 205 files clean; `spend.test.mjs` 16 of 16. The updated e2e specs (`spend-pause`, `render-once`) and axe were not run here; QA owns them.
- No new findings. L1 to L4 above stand.

Verdict: PASS
