# Code review reference

Use this to review any SerioHire pull request, whether you are a person or an agent. It collects the rules; the linked files stay the source of truth. If this file and a source disagree, follow the source and fix this file in the same PR.

Order of authority: `CLAUDE.md`, then `REQUIREMENTS.md` and `PROCESS.md`, then ADRs and design notes, then this file.

## 1. The product in one minute

- A low-cost, accessible job board. One account type, "member" (R14).
- A job post, a skills post or an application costs 1 credit (Rs 10). New people get 2 free credits once (R16).
- Static frontend in `public/` (plain JS, no framework, no build step). Rules about money, credits, search and public job pages live in `firebase/functions/`. Data in Firestore, files in Cloud Storage, payments by Razorpay.
- The demo store (`public/js/store.js`) mirrors the Firebase store (`public/js/store-firebase.js`).

## 2. How to review

1. Find the requirement ID and read its acceptance criteria in `REQUIREMENTS.md`. No ID, no review.
2. Read the whole diff, then the code around each change and its callers.
3. Walk the checklists below that match the files changed.
4. Run the checks (section 9). Report only what you actually ran. A reviewer without a shell cannot pass QA.
5. Report findings by severity, then give one verdict.

The builder never writes the review record for their own change.

### Severity

| Level | Meaning | Effect |
|---|---|---|
| High | Money or credits can be wrong, private data can leak, auth can be bypassed, a secret is exposed, or a main flow is broken | `Verdict: BLOCK` |
| Medium | Wrong behaviour in a realistic case, an unmet acceptance criterion, an accessibility violation, a promise the code does not keep | Fix, or record why it can wait |
| Low | Edge cases, clarity, duplication, test gaps | Note it |

An axe violation always blocks. Each finding names the file and line, the input or state that fails, and a concrete fix.

## 3. Rules that never bend

- [ ] Credits and money change only in Cloud Functions, never from the browser.
- [ ] Every credit change is inside a transaction. Purchases, reversals and welcome credits also write a `ledger` row.
- [ ] The Razorpay webhook verifies the signature on the raw body and is idempotent by payment, refund or dispute ID.
- [ ] No secrets, keys, tokens, `.env` files, service account files or `public/js/config.local.js` in git, tests, docs or PR text. Secrets use `defineSecret`.
- [ ] Zero axe violations, including AAA contrast, on every changed screen. Everything works by keyboard.
- [ ] Infrastructure plus AI cost stays under about Rs 0.5 per paid action. A new paid service needs an ADR.
- [ ] No direct push to `main`. Owner permission to merge never skips a review.

## 4. Cloud Functions (`firebase/functions/`)

**Auth and ownership**
- [ ] Each callable checks sign-in (`need(req)`) before doing anything.
- [ ] Ownership comes from `req.auth.uid` and stored documents, never from fields the browser sends.
- [ ] Owner-only actions use `ownerOf(req)`, which accepts only a verified email.
- [ ] Blocked and deleted accounts cannot spend, claim or invite.

**Input**
- [ ] Every input is typed, trimmed and length-capped (`str(v, max)`). IDs used in a document path are validated.
- [ ] File paths must start with the caller's own folder (`jd/<uid>/`, `resumes/<uid>/`).
- [ ] User text is screened: `screenText` everywhere, `screenPost` for job and skills posts (R6, R19).
- [ ] The scam screen stays identical in `index.js` and `public/js/store.js` (parity test).
- [ ] Names copied onto public pages go through `safeName`.

**Money and state**
- [ ] Spending uses `spendCredit` inside the same transaction as the record it pays for.
- [ ] A retry or double click cannot charge, grant or count twice.
- [ ] A rejected request charges nothing.
- [ ] A best-effort step after payment (such as embedding) can fail without losing the paid action.
- [ ] The server chooses price and currency. While `INTERNATIONAL_PAYMENTS` is false, non-INR orders are rejected (R24).
- [ ] Public counters change only in the same transaction as the action, and only increase (R23).

**Limits and operations**
- [ ] Abusable actions have a daily cap. Paid-for API calls have a per-user cap and a cache.
- [ ] `maxInstances` is set. Region stays `asia-south1`.
- [ ] Scheduled jobs are batched and safe to run twice.
- [ ] Errors are `HttpsError` with plain messages. Logs hold IDs, not personal data.
- [ ] A new dependency is justified, pinned where it is security-relevant, and present in the lock file.

## 5. Rules, hosting and workflows

- [ ] Default is no access. A new collection gets an explicit rule and a rules test.
- [ ] No client write to `credits`, `blocked`, `deleted`, applications, payments, ledger, refunds, stats or passkey data.
- [ ] Client updates are limited with `affectedKeys().hasOnly([...])`.
- [ ] Resumes stay unreadable by clients; downloads use a short-lived signed link from `getFileUrl`.
- [ ] Uploads stay PDF or Word and under 2 MB.
- [ ] New queries have an index in `firestore.indexes.json`.
- [ ] CSP changes in `firebase.json` add the narrowest host possible. Do not allow hosts only to silence developer-tool source map requests.
- [ ] Workflows keep least-privilege permissions and never print secrets. Production deploys are manual, from `main`, after approval (R22).

## 6. Frontend (`public/`)

**Security**
- [ ] All user text is escaped before it reaches HTML; JSON-LD is escaped; IDs in `href` attributes are escaped.
- [ ] No inline script, `eval`, or new third-party origin.
- [ ] No credit or price logic that the server does not also enforce.

**Behaviour**
- [ ] The demo store and Firebase store offer the same methods and rules.
- [ ] Buttons are disabled while a request runs, with `aria-busy` and a spoken status.
- [ ] A failed or slow read leaves the page usable.
- [ ] A new feature flag is off by default and also refused by the server when off.
- [ ] No new collection scan or realtime listener without a cost line.
- [ ] App JavaScript stays under 100 KB.

**Accessibility** (details in `docs/design/DESIGN-SYSTEM.md`)
- [ ] One `h1`, logical heading order, labelled landmarks, skip link first.
- [ ] Visible labels above fields; errors in a `role="alert"` line.
- [ ] Targets at least 44px; visible focus; no keyboard trap; focus never hidden under sticky chrome.
- [ ] Text contrast 7:1. Meaning never by colour or icon alone.
- [ ] Works at 320px, 390px and desktop, at 200% zoom, light and dark, reduced motion and forced colours.

**Design and copy**
- [ ] Colours, radius and type use the tokens. A new one updates the design system first.
- [ ] Button labels are 1 to 3 words, verb first, sentence case. The same action uses the same word.
- [ ] One primary button per view (a repeated per-card action is the exception).
- [ ] Plain copy: headings of 6 words or fewer, no hype, errors state the problem and the fix.

**Legal pages**
- [ ] Edit `public/js/legal.js`, then run `node scripts/build-legal.mjs`. Never edit the generated HTML by hand.
- [ ] Privacy, terms and refund text match what the code does.

## 7. Tests

- [ ] Each acceptance criterion maps to a test named with its requirement ID.
- [ ] A bug fix has a test that fails without the fix.
- [ ] Abuse cases are covered: double submit, no credits, expired or closed job, wrong owner, replay.
- [ ] New screens have an e2e test with axe, including the `color-contrast-enhanced` rule.
- [ ] Tests do not depend on random values, wall-clock timing, line endings or one machine's paths.
- [ ] Tests use stubs; no real payment or AI calls.
- [ ] `TEST-PLAN.md` is updated.

## 8. Docs and scope

- [ ] The PR is small and does one thing. Unrelated changes are split out.
- [ ] A change to data, money or architecture has a design note or ADR and a cost line.
- [ ] `REQUIREMENTS.md`, `ARCHITECTURE.md`, `RUNBOOK.md` and `COST-MODEL.md` are updated where affected.
- [ ] Review records do not repeat personal details.

## 9. Checks to run

| Command | What it covers |
|---|---|
| `npm run scan` | secrets and forbidden files |
| `npm run check` | syntax of the functions |
| `npm test` | unit tests |
| `npm run test:rules` | Firestore rules (needs Java) |
| `npm run test:e2e` | browser and accessibility tests |

CI runs Node 22 on Linux. Install both sets of dependencies (`npm ci` and `npm ci --prefix firebase/functions`).

On Windows the npm scripts need a Unix shell (set `npm_config_script_shell` to Git's `bash.exe`), the e2e tests need a server on port 4173 (`python3` or any static server), and CRLF line endings can fail tests that pass in CI.

## 10. The merge gate

`test` and `pr-gate` must both be green. `scripts/pr-gate.mjs` runs from the base branch and checks:

- A requirement ID that exists in `REQUIREMENTS.md`, in the title or description.
- The PR template checklist, with all 8 boxes ticked. Tick only what is true.
- For anything outside docs: a **newly added** `docs/sdlc/reviews/<name>-qa.md`. The name must end in `-qa.md`.
- For anything sensitive (functions, rules, `firebase.json`, workflows, scripts, `public/js`, package files, `.claude/`, root dotfiles, `tests/rules`, `tests/stubs`, Playwright config, `PROCESS.md`): also a new `<name>-security.md`.
- Each passing record has exactly one line starting `Verdict:`, reading `Verdict: PASS`.

Reopen or edit the PR to run `pr-gate` again.

### Review record template

```
# <ID> <short title>: <QA or security> review

Branch, commit or state reviewed, and the files in scope.

## What I ran
Commands and results. Say what was not run.

## Findings
High / Medium / Low, each with file, failing case and fix.

Verdict: PASS
```

Use `Verdict: BLOCK` or `Verdict: PASS WITH FIXES` when that is the truth. Neither passes the gate; fix and add a new record.

## 11. Known gaps (as of 7 December 2026)

Do not report these as new. Do flag a PR that makes one worse, and remove a line when it is fixed.

- Privacy and terms text lags the product: roles, deletion limits, Gemini as a processor, skills posts, retention (see `reviews/r22-legal-security.md`, added with the R22 legal PR).
- Open job documents are publicly readable in full, including `owner` and `reporters`.
- Daily caps are counted outside the write transaction, so parallel requests could pass a cap.
- R7 says paid actions need a verified email; `createJob`, `createTalent` and `applyToJob` check sign-in only.
- `ARCHITECTURE.md` says the ledger records every credit change, but `spendCredit` writes no ledger row.
- Legal page e2e tests do not run the AAA contrast rule.
- A passkey unit test can fail at random when a generated ID contains `u1`.
- Some copy and docs are out of date: README "Not yet done", ARCHITECTURE ADR-008 status.
