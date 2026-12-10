# ADR 0006: "New" counts and a daily update email (R28)

Date: 2026-12-09. Status: built; email switched off in every environment.

(0005 is the spend pause, R27.)

## Context
Members only learn of a new application, invitation or status change by opening the site and looking. The owner wants a small count on the site and an email, before launch, at no new cost.

## Decision

### Counts (always on)
- `notices/{uid}`: `jobs` (new applications on my jobs), `invites`, and `status` (a map of application id to true, so one application changed several times counts once).
- Written by Cloud Functions as a blind write inside the transaction that creates the application or invitation or changes the status. No extra read.
- The member may `get` their own document and set a count back to nothing; rules refuse every other write.
- The browser reads it at most once a minute, plus once when My jobs or My applications opens. No listener.
- Held applications and invitations (unclaimed imported posts, R26) record nothing: the id on the record is `unclaimed:<post>`, which no account has. The account that added the post is not told.

### Email (off by default)
- Switches: `UPDATE_EMAIL_ENABLED`, and `UPDATE_EMAIL_ANYONE` (false: only `OWNER_EMAILS` addresses).
- While on, the same transaction marks `emailQueue/{uid}` (which kinds, and when). While off, nothing is queued, so turning it on never sends old news.
- A daily run at 09:00 India time sends one grouped email per person. It runs inside `refundUnanswered` (paused, so otherwise idle): no new Cloud Scheduler job.
- Skipped and dropped: setting off; deleted or blocked account; no verified, enabled Auth email; an address in `emailSuppressions` (R26); the update already opened on the site; older than 3 days.
- The address is read from Firebase Auth at send time and never stored by this feature.
- Fixed subject and lines, following ADR 0004: no member text, names, job titles, resumes or counts. The only values are links built from `SITE_URL`.
- Stop link `/#/stop-email/<uid>.<HMAC(IMPORT_HASH_KEY, "updates-stop:" + uid)>`: no sign-in, no expiry, nothing stored, needs a button press, only turns email off. Signed-in members use `#/emails` (`users/{uid}.emailOff`, the one new field a member may write).
- The day is marked and the budget slot taken before the send. A certain refusal is tried again the next day; after a timeout or server error it is not repeated; a rate limit ends the run.

### One budget for all email
`mailBudget/shared` counts every Resend send per day, for R26 notices and R28 updates: at most 95 a day and 2,900 in any 31 days (free plan: 100 and 3,000). Updates may use at most 60 a day and 2,000, so R26 notices keep room. Slots are never given back. When it is full, updates wait and import publishing is refused.

## Consequences and limits
- An email can be up to a day late. That is the price of grouping with no new job.
- More than 60 people a day with news means some wait, and after 3 days their email is dropped (the count on the site stays). Watch the log line `update emails sent`; the next step is a paid plan, which needs the owner's approval.
- The budget is per Firebase project, but the Resend quota is per account. Staging stays on owner addresses only.
- An address that once chose "Stop emailing me" for an imported post gets no update email, although the account setting shows on.
- Rotating `IMPORT_HASH_KEY` breaks stop links already sent (ADR 0004 already says not to).
- Resend open and click tracking must stay off: click tracking would pass the stop link through the provider.

## Alternatives rejected
Realtime listeners (cost); counting by querying applications on each page load (reads grow with use); an email per event (breaks the free plan and annoys); a new scheduled job (about Rs 9 a month per environment for no gain); a callable to clear counts (a rule does it for less).

Spend pause (R27, ADR 0005): the digest and the stop link keep working while the site is paused, because email is not a paid Google action and R28 adds no paid action. Counts only change inside actions that the pause already refuses, so nothing new is counted while paused.
