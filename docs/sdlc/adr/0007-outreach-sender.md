# ADR 0007: Automated employer outreach sender

Status: Proposed (awaiting build). Date: 2026-12-12. Requirement: R22 growth loop (`docs/growth/LOOP.md`). Owner decision of 11 Dec 2026: automated outreach to employers from the Google Workspace mailbox `recruit@hire.seriohire.com` (subdomain `hire.seriohire.com`, SPF, DKIM and MX set; the subdomain keeps reputation off seriohire.com). The Sellbird tool is dropped; we build our own sender. This amends the earlier "no cold-email tool, outreach stays manual" decision (DECISIONS.md, 11 Dec 2026) and is the ADR that LOOP.md requires before any sending setup. File number: 0005 and 0006 were already taken (spend pause, updates), so this is 0007.
Reconciled with `docs/growth/LOOP.md`, `docs/sdlc/DECISIONS.md`, ADR 0004 and `firebase/functions/mailcap.js`.

## Context
- Standing approval in LOOP.md covers templates and limits, so there is no per-batch approval. Templates are NOT YET APPROVED. Only the owner's explicit yes in chat, with the date written into LOOP.md by the main coordinating assistant at that moment, approves templates. Agents never approve, never edit the Standing approval, Limits, Approved templates or Stop rule sections, and never widen a limit. The sender refuses to send until the approved hash is set by the owner (console), after that chat yes.
- LOOP.md bans cold email from seriohire.com and notify.seriohire.com; this design uses only `hire.seriohire.com`. LOOP.md also says sending stays manual until the owner chooses a sending setup; the owner has now chosen this one, and sending stays blocked until templates are approved.
- Limits (owner): max 20 companies per batch; start at 10 emails a day; public business addresses only; opt-out line in every message; never contact after a no; stop all sending on any complaint or bounce spike; no personal data; nothing paid beyond the mailbox.
- The repo is PUBLIC: addresses, suppression list and sent log must never enter git, docs, CI logs or PR text.
- Existing patterns (index.js): region `asia-south1`; `defineSecret`; `onSchedule` with `maxInstances: 1`; `ownerOf(req)` using verified-email `OWNER_EMAILS`; Admin SDK writes; Firestore default deny.

## Decision
Scheduled Cloud Function `sendOutreach` (asia-south1, nodemailer over SMTP), state in private Firestore, owner-only callables for input and outcomes.

### 1. Where it runs: Cloud Function vs GitHub Actions
| | Scheduled Cloud Function (chosen) | GitHub Actions cron |
|---|---|---|
| Secrets | Firebase secrets, same mechanism as Razorpay keys; never leave GCP | Needs the SMTP password AND a Firestore service-account key as GH secrets: a long-lived key outside GCP, on a public repo |
| Logs | Cloud Logging, private; we log hashes and counts only | Workflow logs of a public repo are world-readable; one stray address in a log leaks it |
| Retries/idempotency | Per-recipient transaction claim in Firestore; scheduler retry is safe | Same claim logic possible but cron is best-effort and can be delayed or skipped, and a rerun button invites double runs |
| Cost | One more Scheduler job (free tier is 3 per billing account; 3 already exist, so about $0.10 a month, per ADR 0002 pricing), function compute is inside free tier | Free minutes, but see secrets risk |
Reject Actions: it would put data-access credentials and recipient data next to a public repo.

### 2. Data model (all server-only; rules: `allow read, write: if false` for each)
- `outreachState/main`: `{ approvedTemplatesHash, approvedAt, paused, pausedReason, dailyCap, batchCap, lastBatchAt, bounces7d, lastRun }`. Written only by owner callables, the console by the owner, or the sender's own auto-pause (pause only, never unpause).
- `outreachContacts/{emailHash}`: `{ email, company, batchId, templateId, status: queued|sending|sent|bounced|optout|failed|unknown, attempts, claimedAt, sentAt, messageId }`. `emailHash` is the same HMAC as ADR 0004 (`IMPORT_HASH_KEY` over the canonical address from `claimEmail`; a plain sha256 of an email is guessable, so it is not used). The doc id lets logs and errors cite the id without the address. One doc per address ever: re-importing the same address is a no-op, which is also "never contact twice".
- Suppression reuses ADR 0004's `emailSuppressions/{emailHash}` (`{ at, reason }`, reasons extended with `optout|bounce|complaint`), so an opt-out here also stops import emails and the reverse. Checked immediately before every send, not only at import. No new suppression collection.
- Daily budget reuses the `mailcap.js` pattern in a new `outreachcap.js`: `reserve(doc, now)` over `outreachState/cap` `{ days: { 'YYYY-MM-DD': n } }`, a slot taken before the send and never given back, so a retry can only send fewer. Outreach goes by SMTP, not Resend, so it has its own caps (day 20 as the code ceiling, rolling 31-day window 200) and does not use or consume `mailBudget/shared`.
- `outreachBatches/{batchId}`: `{ created, size, status }`; size <= 20.
- Templates live in git as `firebase/functions/outreach-templates.js` (text only, no addresses, no recipient data). `templatesHash` = sha256 of the exact template text, sender name, subject and opt-out line. The owner approves a hash, so any edit to a template invalidates approval automatically.
- Indexes: none (queries are single-field `status == 'queued'` with limit). Not a collection group.

### 3. Write paths (owner-only callables, `ownerOf(req)` else `permission-denied`, `maxInstances: 1`)
- `importOutreachBatch({ rows: [{ email, company }] })`: max 20 rows; enforces batch rule (at most one batch per 7 days via `lastBatchAt`); validates syntax; rejects free-mail domains (gmail, yahoo, outlook, hotmail, etc.) and local-parts that are not role addresses (allow-list such as info, hr, careers, jobs, contact, hello, recruitment, admin, support, office); rejects anything in suppression or already in contacts; stores with `status: queued`. Returns counts only.
- `markOptOut({ email })`, `markBounce({ email })`, `markComplaint({ email })`: set contact status, write suppression, return counts. Complaint also sets `paused: true`.
- `setOutreachApproval({ templatesHash })` and `setOutreachPaused({ paused })`: owner only. Agents cannot call them: no agent has an owner sign-in. Approval is also settable directly in the console. The function never sets approval.
- Owner runs these from the existing owner UI or a console call; the developer adds a minimal owner-only page only if the designer agrees. No address is ever typed into git or PR text.

### 4. Sender algorithm (`onSchedule`, `'every day 10:00'`, timeZone `Asia/Kolkata`, `maxInstances: 1`, `timeoutSeconds: 540`)
Gates, in order; the first failure logs `outreach skipped: <reason>` (no data) and returns:
1. `OUTREACH_ENABLED` (`defineBoolean`, default false in every env file, including staging and production; the owner flips it deliberately).
2. `outreachState/main` exists, `paused !== true`.
3. `approvedTemplatesHash === hash(current templates)`; empty or mismatched means refuse.
4. Weekday in IST; secrets present.
5. Quota: `allowed = min(state.dailyCap, HARD_DAILY_MAX = 20) - today's count in outreachState/cap`; a code constant is the ceiling so a bad document cannot exceed it. Start `dailyCap = 10`; raising is a manual owner edit.
Then for up to `allowed` contacts with `status == 'queued'`: one Firestore transaction re-checks suppression, status `queued`, and `outreachcap.reserve` (the day and window caps), then sets `status: sending` and `claimedAt` (the slot is reserved before the send). Send with nodemailer (pooled false, one connection, 30 s timeout, 5 s pause between sends). On SMTP accept: `status: sent`, `messageId`, `sentAt`. On 5xx permanent reject: `bounced` plus suppression. On 4xx/timeout before accept: back to `queued` with `attempts + 1`; at 3 attempts `failed`. Delivery is at-most-once: a crash after SMTP accept leaves `sending`; the next run flips a stale `sending` (over 1 hour) to `unknown` and never resends it. A lost send is acceptable; a double send is not.

### 5. Message rules
Plain text. Every message carries the opt-out line (text from the approved template) and `List-Unsubscribe: <mailto:recruit@hire.seriohire.com?subject=unsubscribe>`. Addressed to the company, no personal names, no tracking pixels, no links other than the SeroHire URL. The From and Reply-To are the mailbox. No personal data is stored about a contact other than the public business address and the company name.

### 6. Replies, opt-outs, bounces
- Replies: the owner reads the inbox. A "no", "stop" or "unsubscribe" is entered by the owner with `markOptOut` the same day (runbook). Later option: an inbound parser (Gmail API) is a new ADR.
- Bounces: synchronous 5xx handled by the sender. Delayed bounces arrive as mail in the inbox; the owner calls `markBounce`.
- Spike rule: if hard bounces in the last 20 sends reach 3 (about 15 percent), or any complaint is recorded, or any 421/550 policy block from Google appears, the function sets `paused: true` with a reason and stops mid-run. Only the owner unpauses, after checking the mailbox.
- Opt-out wins every race: suppression is read inside the claim transaction.

### 7. Reporting (counts only)
After each run the function writes `outreachState/main.lastRun` (`{ at, sent, bounced, skipped, reason }`). The growth loop agent reads counts through an owner-run export into `docs/growth/reports/outreach-YYYY-MM-DD.md`: sent, queued, bounced, opt-outs, paused flag, template version. Never addresses, company names or message ids. Logs use contact-hash prefixes (first 8 chars) at most.

### 8. Secrets and environment
- Secrets (names only): `OUTREACH_SMTP_USER`, `OUTREACH_SMTP_PASSWORD`, plus the existing `IMPORT_HASH_KEY` (not rotated, per ADR 0004) (a Google app password for the mailbox). Host `smtp.gmail.com`, port 465 (implicit TLS) preferred, 587 STARTTLS fallback; reject if TLS fails. Host and port are plain params, not secrets.
- `OUTREACH_ENABLED` false in `.env`, `.env.staging`, `.env.production` and the example file. `npm run scan` must keep passing; add a test that no env file sets it true.
- Secret Manager: each secret is an active version; the source I could reach states about $0.06 per active version a month above 6 free, and 10,000 free accesses a month (not verified on the live page; developer re-checks). Two secrets are at most about $0.12 a month (about Rs 11), likely less.

### 9. Testing plan (no e2e)
Unit tests with a fake transport (`{ sendMail }`) and an in-memory Firestore stub like existing `tests/unit/*`: refuses when flag false, no state doc, paused, hash empty or mismatched; never sends above `min(dailyCap, 20)`; cap resets next day; a second run sends nothing already `sent` or `sending`; suppressed address skipped even if queued; import rejects 21 rows, free-mail, personal-looking local part, a second batch inside 7 days; 5xx suppresses; timeout requeues, three fail; stale `sending` becomes `unknown`, not resent; spike pauses; every message contains the opt-out line and List-Unsubscribe; logs contain no `@`. Rules tests: all four collections denied to anonymous, signed-in and owner client SDK. Add a scan that no file in git matches an email-address regex outside a short allow-list (`recruit@hire.seriohire.com`).

### 10. Security review points
Owner check on every callable (verified email); sender cannot write approval or unpause; hash-bound approval; no address in logs, errors, git, CI or reports; app password scoped to one mailbox and revocable; SMTP over TLS only; dedup and suppression checked inside the transaction; hard cap in code; no user-controlled input reaches headers (reject CR/LF in company); template text static, no interpolation except company name escaped for text; `maxInstances: 1`.

### 11. Rollout
1. Merge with `OUTREACH_ENABLED=false` everywhere; deploy to staging.
2. Staging: owner points the user secret at the same mailbox but imports ONE test recipient the owner controls; approval hash set for a test template only; verify send, opt-out, bounce marking, pause, cap.
3. Owner reviews real templates in the diff and approves the production hash in the console.
4. Production: flag on, dailyCap 10, first batch of at most 10 to 20 companies; the owner watches the inbox and the counts report for a week; raise the cap only by an owner edit.
Owner steps (names only): create the mailbox and verify DKIM, SPF and DMARC for the subdomain; create the app password (needs 2-step verification); `firebase functions:secrets:set OUTREACH_SMTP_USER` and `OUTREACH_SMTP_PASSWORD` per project; set `OUTREACH_ENABLED=true` in the environment file when ready; write `outreachState/main` with `approvedTemplatesHash`, `dailyCap: 10`, `paused: false`; import batches; read the inbox daily and call `markOptOut`/`markBounce`/`markComplaint`.

## Failure modes
| Failure | Effect | Handling |
|---|---|---|
| Templates edited after approval | Sending stops | Hash mismatch, log reason |
| App password revoked / Google blocks | SMTP auth error | Counts as run failure; 2 in a row pause; owner alerted by the report |
| Crash after SMTP accept | Possible lost record | `unknown`, never resent |
| Scheduler double fire | No double send | Per-contact transaction claim, `maxInstances: 1` |
| Owner forgets an opt-out | Repeat contact | Never repeats anyway: one contact doc per address, ever |
| Google daily limit hit | 4xx | Cap 20 is far below Workspace limits (the Google limit page was not reachable; developer verifies) |
| Firestore outage | Run aborts | Next day; nothing sent without a claim |

## Options considered
A scheduled function (chosen). B GitHub Actions (rejected: credentials and logs beside a public repo). C Trigger on queue document (rejected: at-least-once delivery, harder cap). D Owner runs a local script (works, but not automatic; remains the fallback). E Paid mail API (rejected: owner said nothing paid beyond the mailbox).

## Consequences and cost
- Good: refuses by default with four independent switches (env flag, approval hash, paused flag, code cap); no address ever outside Firestore and the mailbox; no new paid service.
- Cost: the mailbox is owner-approved and outside per-action cost. The owner's Google Workspace Base trial checkout showed Rs 60 a month for the first 3 months from 26 Dec 2026, then Rs 120 a month (monthly plan, excluding tax), cancel any time. Scheduler about $0.10 (Rs 9) a month; Secret Manager at most about Rs 11; Firestore: about 10 sends a day is roughly 5 reads and writes each, far inside the free 50,000 reads and 20,000 writes a day, so Rs 0. Functions inside the 2M free invocations. Net new infrastructure about Rs 20 a month, under the Rs 0.5 per paid action guardrail at any traffic. Prices checked 2026-12-12 (Workspace via search; Secret Manager unverified).
- Risks: mailbox reputation (mitigated by cap, opt-out, suppression, auto-pause); manual opt-out entry depends on the owner (a later inbound parser).
- Pointers: ARCHITECTURE.md entry (ADR-012) and the DECISIONS.md row are added with this ADR; a COST-MODEL.md row is added by the developer when building.

## Build notes (after security review of PR #87)
- A failure that may come after the message was handed over (dropped connection, no SMTP reply, timeout) is `unknown` and never retried; only login, DNS and refused-connection errors requeue (section 4 amended).
- Google's daily sending limit reply (for example 550 5.4.5) is deferred, not a bounce: no suppression, the contact stays queued, sending stops for that day.
- Retention: 90 days after import the plain address and company are blanked (the keyed-hash id and status stay so the "never contact twice" rule holds); runs in the scheduled function before the sender, even when the switch is off.