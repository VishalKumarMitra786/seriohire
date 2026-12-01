# Runbook (stub, grows with releases)
- Deploy: `firebase deploy` to staging, run smoke test, then production. Rollback: redeploy the previous git tag.
- Payment issue: check Razorpay dashboard and the `payments` collection; webhook is idempotent, safe to replay.
- Cost alert fired: check Firestore reads and Hosting transfer first; check for abuse of search.
- Budget alerts: ₹2,000 and ₹5,000 per month.
