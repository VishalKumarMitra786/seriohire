# ADR 0005: pause the site at a monthly cost limit (R27)

Status: accepted (owner decision, December 2026).

## Context
Google Cloud has no hard spending cap; budgets only notify. The owner wants spending held back when a month's cost reaches Rs 5,000, with the site still readable.

## Decision
Cloud Billing budget -> Pub/Sub topic `seriohire-budget` -> v2 function `spendBudgetAlert` -> Firestore.

- `spendState/current` (server and console only): `month`, `cost` (highest seen this month), `limit`, `auto`, `updatedAt`, and the owner's optional `override` (`pause` or `resume`).
- `siteStatus/public`: `{ paused }` and nothing else; anyone may get it.
- `spendPauseMirror` copies a hand edit of the state to the public flag.
- The limit is `SPEND_LIMIT_INR` in the functions env file (not a secret), default 5000. The budget's own amount is not used for the decision.
- Only the current budget month (US Pacific time) counts. Within it the highest cost wins, so duplicate and late messages cannot un-pause. A new month's message below the limit resumes by itself.
- A message that is not INR, not JSON or has bad fields changes nothing and logs `SPEND BUDGET IGNORED`.
- `override=pause` holds until removed. `override=resume` is dropped when the next month's first message arrives.
- The functions read the state (not the public flag) and refuse `createJob`, `createTalent`, `applyToJob`, `inviteSeeker`, `createImport`, `resendImportEmail` and `createOrder`. `searchJobs` and the job embedding make no Gemini call.
- Never gated: the Razorpay webhook (money already paid is credited, refunds and disputes run), account deletion, import removal and stop-email, closing posts, status changes, reporting, sign-in and every public page.
- The function does not disable billing and touches no IAM.
- Also: `maxInstances: 10` is now the default for every function (a lower value on a function still applies).

## Rejected
Disabling billing from the function: it takes the whole project down, can lose data, breaks the payment webhook and needs a powerful billing role.

## Consequences and limits
- **This is not a hard cap.** Billing data lags usage, often by hours and sometimes more than a day, and notifications come only a few times a day. The month can end above Rs 5,000.
- Costs go on while paused: public pages, Firestore reads, storage, scheduled jobs, secrets and sign-in. The pause removes AI calls and new data, not traffic. A flood of page views is not stopped by it (RUNBOOK "Hard stop").
- Storage rules do not check the pause. The app uploads nothing while paused; a modified client could still upload within the existing size and type limits, and the daily cleanup removes orphans.
- The check happens just before each action, so actions already running finish.
- If no messages arrive (budget deleted, disconnected or on another billing account) the state stays as it is and the limit is not enforced. The RUNBOOK has the check.
- Costs billed to a different billing account (for example a Gemini key in a project elsewhere) are not counted.
- If a later credit lowers the month's cost, the site stays paused until next month or a manual resume.

## Cost
Rs 0 at our scale: a few dozen Pub/Sub messages and function calls a day (inside free tiers), one extra Firestore read per gated action or search (about Rs 0.00003), and at most one read of the public flag a minute on screens with a paused action.
