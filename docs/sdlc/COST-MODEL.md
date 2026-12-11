# Cost model (estimates; recheck prices before launch)

Assumptions: ₹88 per $1; 1 paid action = 1 credit = ₹10; Razorpay domestic 2% plus 18% GST on the fee (about 2.36%).

| Scale (per month) | Paid actions | Revenue | Razorpay fee | Firebase + embeddings | Share of revenue kept |
|---|---|---|---|---|---|
| Launch: 200 jobs, 2,000 applications | 2,200 | ₹22,000 | ~₹520 (₹0 in the 90-day offer) | ~₹0 (inside free quotas) | ~97.6% |
| Growing: 5,000 jobs, 50,000 applications | 55,000 | ₹5.5 lakh | ~₹13,000 | ~₹500 to ₹1,000 | ~97.4% |
| Busy: 50,000 jobs, 500,000 applications | 550,000 | ₹55 lakh | ~₹1.3 lakh | ~₹7,000 to ₹10,000 | ~97.4% |

The payment gateway is by far the biggest cost; infrastructure is under 0.2% of revenue. AI cost per action is well under ₹0.01, far below the ₹0.5 ceiling.

Main cost drivers to watch: Firestore reads (listing pages), resume storage growth (retention policy R12), Hosting data transfer, embedding calls (cache queries).
Fixed costs: domain (about a year at a time) and the production items below. Budget alerts: ₹1,000, ₹3,000 and ₹5,000 per month (email; Google has no hard cap). At ₹5,000 the site also pauses new activity (R27 below).

## R27 monthly spend pause (ADR 0005)
The pause costs about Rs 0: a few dozen Pub/Sub messages and function calls a day (inside free tiers), one Firestore read per gated action or search (about Rs 0.00003) and at most one flag read a minute on affected screens. It is not a hard cap: billing data lags by hours or more, and page views, storage, scheduled jobs and secrets go on while paused, so a month can end above Rs 5,000. Every function now has at most 10 instances by default.

## R22 production environment, fixed monthly cost (ADR 0001; prices checked 2026-12-04, Rs 88 per $1)
| Item | About, per month |
|---|---|
| Cloud Scheduler: 3 scheduled functions in production (staging uses the 3 free jobs) | Rs 26 |
| Secret Manager: 5 more active secret versions | Rs 21 |
| One log-match alert policy (billing starts no sooner than 1 Sep 2027) | Rs 31 |
| One uptime check | Rs 0 (inside the free allowance) |
| Total | about Rs 50 now, about Rs 80 from Sept 2027 |

At the launch row this is about Rs 0.04 per paid action; fixed cost alone stays under Rs 0.5 from about 160 paid actions a month. Every run of a secrets workflow adds secret versions, so destroy old ones (RUNBOOK) or the Secret Manager line grows. Cloud Storage in Mumbai has no free tier (about $0.02 per GiB-month). Phone sign-in is off at launch; if turned on, each SMS code is about Rs 6.

## R23 public counters (ADR 0002; prices checked 2026-12-04, Rs 88 per $1, upper bounds)
| Item | Cost |
|---|---|
| Site totals read (home page only): one `getDoc` of `stats/public`, at most once per visitor per 10 minutes (sessionStorage) | about Rs 0.000026 per read; the first 50,000 reads a day are free, so Rs 0 at launch scale |
| Job post: one extra blind write to `stats/public` inside the existing transaction | about Rs 0.00008 |
| Offered: one `setApplicationStatus` call (replaces a free direct write; the application is read once for the owner check) plus one stats write on the first Offered | about Rs 0.00012 |
| A person's first application: one blind write to `stats/public` and the flag on their user record, inside the existing transaction | about Rs 0.00016, once per person |
| Backfill (once per environment) | a few thousand reads, under Rs 1 |
Added cost per paid action is under Rs 0.0002, below 0.05% of the Rs 0.5 guardrail. No new paid service. One document is enough far beyond the "Busy" row (about 1 write a second only at roughly 2.6 million paid actions a month); shard it by a new ADR if that ever changes.

## R26 owner import (ADR 0004; prices checked 2026-12-08, Rs 88 per $1, 18% GST assumed)
One AI-filled import: about Rs 0.15 typical, Rs 0.48 worst case allowed by the token limits; at most about Rs 730 a month if the 50 a day cap were hit daily with worst-case inputs. New processor for email: Resend free plan (3,000 a month, 100 a day), Rs 0; the next plan is $20 a month and needs the owner's approval. Three new secrets, about Rs 15 a month. The claim check on each signed-in app load is under Rs 0.001.

AI fill as built (part 2): one `countTokens` call (free) and one `generateContent` call per fill; input limited to 12,000 pasted characters or a 2 MB PDF or DOCX and refused above 7,000 tokens, output limited to 1,024 tokens, lowest thinking level. Caps: 25 fills a day per owner and 50 a day overall, failures counted, so the AI bill cannot pass about Rs 730 a month even if every call were the worst case. Firestore cost of a fill: 2 reads, 3 writes, under Rs 0.001. No Gemini call while the R27 spend pause is on. The job-post path only is expected at launch; the people path is off.

## R28 updates (ADR 0006; same unit prices as R23, upper bounds)
| Item | Cost |
|---|---|
| An application, invitation or status change: one blind write to the count (two while email is on) | about Rs 0.00016 |
| Counts: one read at most once a minute per open tab, one on opening My jobs or My applications, one write to clear | about Rs 0.000026 a read; Rs 0 inside the free daily quota at launch scale |
| One update email: about 4 reads and 3 writes; Resend free plan, shared with R26, capped at 95 a day and 2,900 in 31 days | Rs 0 |
| Scheduled job: none added | Rs 0 |

Why no new scheduled job: the daily send runs inside `refundUnanswered`, which is already billed and, while refunds are paused, does nothing else. A fourth job would cost about Rs 9 a month in each environment. No new secret. The next Resend plan ($20 a month) needs the owner's approval.

## R25 passkey sign-in (ADR 0003; prices checked 2026-12-07, Rs 88 per $1, upper bounds; off at launch)
| Item | Cost |
|---|---|
| One passkey sign-in: 2 calls, about 4 reads, 3 writes, 1 delete | about Rs 0.0004 |
| Adding a passkey (once each) | about Rs 0.0005 |
| Fixed: no new secret, scheduled job or paid service | Rs 0 |
Rs 0 at launch scale (inside daily free quotas). 500,000 sign-ins a month would add about Rs 200; compute is assumed to stay in the free tier (an estimate, to be measured on staging).

## R22 automated employer outreach (ADR 0007; prices checked 2026-12-12; off until the owner approves the templates)
| Item | Cost |
|---|---|
| One outreach email (SMTP via the owner's mailbox): about 5 reads and 5 writes, a function second or two | Rs 0 inside the free daily quotas |
| New scheduled job `sendOutreach` (the free 3 per billing account are used) | about Rs 9 a month per environment where it is deployed |
| Two new secrets (`OUTREACH_SMTP_USER`, `OUTREACH_SMTP_PASSWORD`) | at most about Rs 11 a month per environment (Secret Manager price not re-verified on the live page) |
| The mailbox itself | owner-approved, outside the per-action guardrail (ADR 0007) |
| Hard ceilings in code | 20 a day, 200 in 31 days |
New infrastructure is about Rs 20 a month per environment, far below the Rs 0.5 per paid action guardrail. nodemailer is free; `npm audit` (production dependencies) lists no issue for it (the 8 existing moderate findings are in firebase-admin's transitive dependencies).