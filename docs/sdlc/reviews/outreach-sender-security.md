# Outreach sender (R22, ADR 0007, PR 87): security review (third pass)

Scope: full `git diff origin/main...HEAD` at f610451; the change since 0fdd26a read line by line (outreach.js, tests). Unit and rules tests were read, not run (no Java here); CI runs them. Everything that passed in the first two reviews is unchanged: owner-only callables, approval bound to the template hash, switch off in every env file, transactional claim and at-most-once (M1), shared suppression with HMAC ids, no addresses in logs, secrets and workflows, rules and rules tests, 20-a-batch / one-a-week / role-address limits, deferral that can only stop sending (L1), 90-day scrub that skips queued and sending and keeps ids and suppression (L2), cost.

## Fixes verified
- M2 fixed: `to` is now set. `recipientOf()` accepts only a string that `cleanAddress` returns unchanged, so the pattern (`[a-z0-9._%+-]` local part, plain domain) excludes comma, space, quote, angle brackets, semicolon, CR/LF, display names and lists. `buildMessage()` throws without a valid recipient, and `run()` re-checks at send time: an empty (scrubbed) or malformed address is marked `failed` and skipped, never sent. One recipient string only; no cc, bcc, envelope override or user-controlled header; From and Reply-To are the owner mailbox; subject, opt-out and body are static, the company is the only substitution (control characters rejected, body only). A test pins the exact set of message keys and the one recipient.
- L3 fixed: `QUOTA` (deferral) now matches only 5.4.5 or "daily (user) sending limit/quota". A recipient mailbox-full response is `retry` (attempts + 1, failed at three), never suppressed and never a deferral. This branch only runs for errors that carry an SMTP reply text (a dropped connection with no reply is still `unknown`), so a retry cannot follow an ambiguous delivery.

## Findings
High: none. Medium: none.
- L4 (Low, note, accepted in the ADR): opt-outs are entered by the owner by hand from the inbox, same day per the runbook.
- L5 (Low, note): `nodemailer` 10.6.6 is pinned and is the registry `latest`; I could not run `npm audit` here (the PR records it as clean). CI should keep running it.

Reviewed commit: f610451

Verdict: PASS
