# R28 notifications: security review

Branch feat/r28-notifications, commit c8495ab, against origin/main 585714e. Designs: ADR 0006 (`docs/sdlc/adr/0006-updates.md`) and ADR 0004. Scope: `firebase/functions/updates.js`, `mailcap.js`, `imports.js`, `index.js`, `stats.js`, env templates, `firestore.rules`, `public/js` (news, updates-ui, account menu, store, legal), legal pages, RUNBOOK, COST-MODEL, tests.

## What I ran
- `npm run scan`: 216 files clean. `npm run check`: pass.
- `tests/unit/updates.test.mjs`: 27 of 27 pass.
- `npm test`: 336 tests, 332 pass, 4 fail: R5 currency (locale, as in earlier reviews), and R21 CSS, R25 env hosts and R22 SITE_URL. The last three are the CRLF checkout in this worktree (same pattern as the R27 worktree) and I did not re-run them on an LF export. CI must be green.
- Not run: rules tests (no Java; rules and the new tests were read), e2e and axe, any real email, deploy or Resend call.

## Verified
- Email content: `digest()` has a fixed subject and fixed lines chosen by kind. No member text, name, job title, count or address. The only variable values are `SITE_URL` links and the stop reference. Logs hold counts and codes only.
- Recipients: sent only when the account exists in Auth with an email that is verified and not disabled, `users/{uid}` is not deleted, blocked or `emailOff`, the address is not in `emailSuppressions` (R26 "stop"), the news is still unseen, and it is under 3 days old. While `UPDATE_EMAIL_ANYONE` is false only `OWNER_EMAILS` addresses qualify. The address comes from Auth at send time and is not stored. Held (unclaimed) posts and the actor themselves are never counted or emailed.
- Stop token: HMAC-SHA256 of `updates-stop:<uid>` with `IMPORT_HASH_KEY`, checked with `timingSafeEqual` after a strict format check (43 base64url characters). Placeholder or short key (under 32) refuses everything. Forging needs the key; the prefix differs from the R26 remove token, so tokens are not interchangeable. Every failure returns the same "This link does not work." and bad references do no database read, so uids cannot be tested without a valid token. Replay or forwarding can only set `emailOff: true` (harmless, and documented as no expiry). The page changes nothing until a button is pressed, so mail scanners cannot stop emails.
- Shared mail budget: `mailBudget/shared` is read and written inside the transaction of every R26 create, every R26 re-send that takes a new slot, and every update, so the caps hold under parallel runs. Caps are 95 a day (UTC, as Resend counts) and 2,900 in 31 days; updates are limited to 60 a day and 2,000 so R26 keeps at least 35 a day. Slots are taken before sending and never given back. A retry with the same idempotency key takes no slot. Under the free plan limits for one project.
- Flags: `UPDATE_EMAIL_ENABLED` and `UPDATE_EMAIL_ANYONE` default false in code and in all three env templates. `run()` returns before any read when the switch is off or `RESEND_API_KEY` or `IMPORT_HASH_KEY` is the placeholder or too short. While off, nothing is queued. The secrets workflow stores `unset-placeholder` for both, so a deploy without keys stays inert.
- Rules: `notices/{uid}`: `get` for the owner only, no list, no create, no delete; update may only set `jobs`, `invites`, `status` to zero, empty or unchanged, so a member cannot raise a count, add a key or touch another member's document. `emailQueue` and `mailBudget` deny everything. `users` update adds `emailOff` and requires a boolean; the other keys stay as before, so credits and `blocked` cannot be written. The rules tests cover these cases.
- Counts: written by the functions in the same transaction as the action, as blind merges; a status change counts once per application and only when the status moved. Account deletion removes `notices` and `emailQueue`.
- Browser: no user text reaches HTML unescaped (settings page escapes the address; menu initials use `textContent`; badges are numbers). One read a minute, no listener.
- Cost: the digest runs inside `refundUnanswered` (no new Scheduler job). While off it does nothing. While on it is at most about 60 sends a day plus about 4 reads and 3 writes each; the queue query is a single-field index. The function now binds three secrets, which is negligible Secret Manager cost. No new paid service.
- Privacy text: `legal.js` and the built privacy page add "Updates and email", name Resend for update emails, add update counts to what deletion removes, and describe the stop link and the setting.

## Findings
High: none. Medium: none.

Low
- L1 Copy mismatch: the privacy text and settings say "Email updates", the account menu item says "Email notifications". Use one name.
- L2 The Resend free quota is per account, shared by staging and production, while the budget is per project (documented in ADR 0006 and RUNBOOK). Keep staging email on owner addresses only, as planned. Exceeding the plan is refused by Resend, not billed.
- L3 Invitations are free (20 a day per poster), so several sockpuppet posters could use up the update budget and delay real people's emails. It cannot exceed the plan or reach one person more than once a day. Same underlying gap as the known "paid actions need a verified email" item; no change needed now.
- L4 No `List-Unsubscribe` header. Not required at this volume; add if volume grows. Resend click tracking must stay off (RUNBOOK step 1), otherwise the stop link passes through the provider.
- L5 The `notices.status` map holds one key per changed application until opened; it is bounded by the member's own applications, so no size risk.

## Before turning email on
Staging only, owner addresses: run the RUNBOOK test (domain verified with tracking off, force run, stop link signed out, second run sends nothing). Add `UPDATE EMAIL FAILED` to the log alert.

Verdict: PASS
