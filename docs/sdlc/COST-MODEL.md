# Cost model (estimates; recheck prices before launch)

Assumptions: ₹88 per $1; 1 paid action = 1 credit = ₹10; Razorpay domestic 2% plus 18% GST on the fee (about 2.36%).

| Scale (per month) | Paid actions | Revenue | Razorpay fee | Firebase + embeddings | Share of revenue kept |
|---|---|---|---|---|---|
| Launch: 200 jobs, 2,000 applications | 2,200 | ₹22,000 | ~₹520 (₹0 in the 90-day offer) | ~₹0 (inside free quotas) | ~97.6% |
| Growing: 5,000 jobs, 50,000 applications | 55,000 | ₹5.5 lakh | ~₹13,000 | ~₹500 to ₹1,000 | ~97.4% |
| Busy: 50,000 jobs, 500,000 applications | 550,000 | ₹55 lakh | ~₹1.3 lakh | ~₹7,000 to ₹10,000 | ~97.4% |

The payment gateway is by far the biggest cost; infrastructure is under 0.2% of revenue. AI cost per action is well under ₹0.01, far below the ₹0.5 ceiling.

Main cost drivers to watch: Firestore reads (listing pages), resume storage growth (retention policy R12), Hosting data transfer, embedding calls (cache queries).
Fixed costs: domain (about a year at a time). Set a Google Cloud budget alert at ₹2,000 and ₹5,000.

## R23 public counters (ADR 0002; prices checked 2026-12-04, Rs 88 per $1, upper bounds)
| Item | Cost |
|---|---|
| Site totals read: one `getDoc` of `stats/public`, at most once per visitor per 10 minutes (sessionStorage) | about Rs 0.000026 per read; the first 50,000 reads a day are free, so Rs 0 at launch scale |
| Job post: one extra blind write to `stats/public` inside the existing transaction | about Rs 0.00008 |
| Offered: one `setApplicationStatus` call (replaces a free direct write; the application is read once for the owner check) plus one stats write on the first Offered | about Rs 0.00012 |
| Backfill (once per environment) | a few thousand reads, under Rs 1 |
Added cost per paid action is under Rs 0.0002, below 0.05% of the Rs 0.5 guardrail. No new paid service. One document is enough far beyond the "Busy" row (about 1 write a second only at roughly 2.6 million paid actions a month); shard it by a new ADR if that ever changes.
