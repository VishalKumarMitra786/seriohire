# Outreach sender (R22, ADR 0007, PR 87): security review (re-review)

Scope: full `git diff origin/main...HEAD` at 0fdd26a, with the changes since e83df4e read line by line (outreach.js, index.js housekeeping call, tests, RUNBOOK, ADR). Unit and rules tests were read, not run (no Java here). Everything that passed in the first review (owner-only callables, hash-bound approval, switch off in every env file, transactional claim, shared suppression and HMAC ids, no addresses in logs, header injection controls, secrets and workflows, rules and rules tests, 20-a-batch / one-a-week / role-address limits, cost) is unchanged and still passes.

## Earlier findings: verified fixed
- M1 fixed: only EAUTH, EDNS and ECONNREFUSED are retried; ECONNECTION, ESOCKET and any error without an SMTP reply code fall to `unknown`, which is never resent. A test pins it, including "Connection closed unexpectedly".
- L1 fixed: the Gmail quota text (5.4.5 and similar) is checked before the 5xx rule and returns `deferred`: no suppression, no bounce count, the contact goes back to `queued`, and `deferredDay` stops the rest of the day. `deferredDay` is written only by the sender, can only stop sending (it is a skip, never a grant), and the hard 20-a-day / 200-in-31-days budget is untouched, so it cannot be used to send more.
- L2 fixed: `housekeeping()` blanks email and company after 90 days only; it skips `queued` and `sending` records, keeps the keyed-hash id and status (so re-import is still refused as a duplicate), and never touches `emailSuppressions`, so opt-outs and bounces still work. A snapshot status of sent, bounced, optout, failed or unknown cannot return to `queued`, so the non-transactional update cannot race a claim. It runs even while sending is off and logs a count only.

## New finding
- M2 (Medium): the message has no recipient. `buildMessage()` returns from, replyTo, subject, text and headers, and `run()` calls `transport.sendMail(buildMessage(contact.company, c.smtpUser))`; nothing sets `to` from `contact.email` anywhere in outreach.js, and no test asserts a recipient. As built, nodemailer would refuse every message (no recipients) and each contact would end as `unknown`; it fails safe, but it means the one control that decides who receives mail was never implemented or tested, and I cannot pass a path I have not seen. Fix: set `to` to the stored, `cleanAddress`-validated address as a single plain string (re-validate it with `cleanAddress` at send time and treat a failure as skip), no cc, bcc or envelope overrides; add tests that `to` equals the contact address exactly, that an address with a comma, space, quote or CR/LF is never sent, and that a scrubbed (empty) address is never sent. Then re-review.
- L3 (Low): the quota pattern also matches a recipient-side "552 ... quota exceeded" (mailbox full). That contact would be deferred without an attempt count, stop the day's run, and be retried first every day, which can stall the queue. It does not send more mail. Suggest limiting `quota exceeded` to responses that mention sending or 5.4.5, or counting attempts on a deferral.
- L4 (Low, note): opt-outs remain manual (accepted in the ADR).

Reviewed commit: 0fdd26a

Verdict: FAIL
