# Architecture

## Overview
Static accessible frontend on Firebase Hosting (CDN). Cloud Functions hold every rule that touches credits, money, SEO pages and search. Firestore stores data; Cloud Storage stores resumes and JD files; Razorpay takes payments; an embedding API powers semantic search.

Flow: user -> Hosting/CDN -> Functions -> Firestore + Storage. Payment: Razorpay -> webhook function -> credits added -> post/apply spends 1 credit -> record saved -> embedding stored for search. Crawlers reach server-rendered /jobs pages through the same CDN.

## Data model (Firestore)
- `users/{uid}`: name, role (poster|seeker), credits (server-only), currency
- `jobs/{id}`: owner, title, location, currency, current, expected, description, jdPath, open, created, expires, reporters[], embedding (vector, server-only)
- `applications/{jobId_uid}`: jobId, jobOwner, applicant, resumePath, note, status, created, updated
- `payments/{paymentId}`: uid, credits, amount, currency, at (idempotency record)
- `refunds/{id}`: server-only record per Razorpay refund/dispute id (idempotency); payments/{id} gains `reversedCredits`
- `ledger/{id}`: every credit change with reason, for audit and refunds
- `stats/public`: `jobsPosted`, `applicants`, `offersMade` (integers; `offersMade` is not shown), `updated` (ms). `users/{uid}.applicantCounted` (Functions only) makes each person count once. The only publicly readable stats document (`get` only, no list); written only by Functions with blind increments inside the createJob / applyToJob / setApplicationStatus transactions; counters only ever increase (R23, ADR-007)
- `statsMeta/{id}`: server-only; `backfill` marker `{done, cutoff, jobs, offers, applicants, at}` so the one-time backfill runs once
- `applications/{id}` also gains `offerCounted` (true after the first Offered) and `offeredAt`, written only by Functions; the browser cannot write an application at all (status changes use the `setApplicationStatus` callable)
- `notices/{uid}` (R28): `jobs`, `invites`, `status{applicationId: true}`; Functions add, the member reads and clears their own. `emailQueue/{uid}` and `mailBudget/shared` are server only. `users/{uid}.emailOff` is the member's email setting
Indexes: jobs(open, expires), applications(applicant, created), applications(jobOwner, created), jobs(owner, created); vector index on jobs.embedding.

## ADRs
**ADR-001 Firebase serverless.** Scales per use, near zero cost at low traffic, no servers to patch. Trade-off: vendor lock-in; mitigated by keeping business rules in plain Node functions behind a small data-access layer.

**ADR-002 Credits ledger, server-only.** Credits change only in Functions inside transactions; payment webhook is signature-verified and idempotent by payment ID. Clients cannot write credits (Firestore rules).

**ADR-003 Server-rendered SEO pages.** The app is a client-side SPA, so job pages are rendered by Functions at /jobs/<id>-<slug> with JobPosting JSON-LD and cached at the CDN. Closed or expired jobs return 410.

**ADR-004 Semantic search (retrieval only).** Embed each job once at write time (title + location + description); embed the query at search time; use Firestore vector search (nearest neighbours) combined with metadata filters (open, not expired, location). Techniques used: embeddings, hybrid keyword + vector retrieval, metadata filtering, query-embedding cache, keyword fallback if the embedding service is down, and a small golden query set to measure result quality. Generation (full RAG answers) is out of scope until a help assistant is approved. Cost: about $0.15 per million input tokens for the embedding model, so a 150-token job costs a fraction of a paisa.

**ADR-005 Razorpay.** Domestic UPI/cards at 2% plus GST, international cards at 3% plus GST. Webhook is the source of truth for credits; the browser never grants credits.

**ADR-006 Production environment.** Separate Firebase project, custom domain seriohire.com (apex canonical, www redirects), per-environment CSP, gated manual deploy workflows. In code; the production project is not created yet. Full text: `docs/sdlc/adr/0001-production-environment.md`; launch checklist `docs/sdlc/PRODUCTION.md`; operations `docs/sdlc/RUNBOOK.md`; later ADRs go in that folder.

**ADR-007 Public counters.** One public `stats/public` document (jobsPosted, applicants, offersMade) incremented only by Cloud Functions inside the same transaction as the action; application status changes move to a `setApplicationStatus` callable; one cached read per session. Full text: `docs/sdlc/adr/0002-public-counters.md`.

**ADR-008 Passkey sign-in (built, off by default; not yet enabled in any environment).** Own WebAuthn relying party in Cloud Functions (`@simplewebauthn/server`); a verified passkey mints a custom token for the existing uid; discoverable credentials only, so no email enumeration; off by default behind `SIGNIN_METHODS` and a server flag. Full text: `docs/sdlc/adr/0003-passkey-sign-in.md`.

**ADR-009 Owner import (first slice built, switched off).** Owner publishes labelled posts with a consent record; the person is emailed (Resend, recommended) and takes ownership by signing in with that address and confirming "This is mine"; applications and invitations are held until then; after 10 days unclaimed, a job application's credit returns and its resume is deleted; optional Gemini filling with a separate billed key; no source resume storage. Full text: `docs/sdlc/adr/0004-owner-import.md`.
**ADR-010 Monthly spend pause.** Cloud Billing budget to Pub/Sub to a function that writes `spendState/current` (server only) and `siteStatus/public` (`paused` only); the functions refuse new paid actions and AI calls while paused; not a hard cap. Full text: `docs/sdlc/adr/0005-spend-pause.md`.

**ADR-011 Updates (R28; email switched off).** Per-member "new" counts written with the action; one grouped email a day inside an existing scheduled function; fixed text, stop link, one shared email budget. Full text: `docs/sdlc/adr/0006-updates.md`.

**ADR-012 Employer outreach sender (proposed, awaiting build).** Scheduled Cloud Function sends capped plain-text employer outreach by SMTP from the Google Workspace mailbox on hire.seriohire.com; off by default behind an env flag, a template-hash approval set only by the owner, a paused flag and a code cap; reuses the ADR 0004 hashed suppression list and the mailcap pattern. Full text: `docs/sdlc/adr/0007-outreach-sender.md`.

**ADR-013 Payment gateway switch (proposed; live switch awaits the owner).** Razorpay rejected the site, so payments become provider-agnostic: a small interface in `firebase/functions/gateways/` with Razorpay, Cashfree and PayU modules, selected by the `PAYMENT_PROVIDER` param (default `none` in production); one shared idempotent crediting core with provider-prefixed payment and ledger ids; sandbox keys in staging, live keys only after the owner approves; processor name from one config setting. Full text: `docs/sdlc/adr/0008-payment-gateway-switch.md`.

## Threat model (summary)
Fake credits (blocked by server-only writes + signed webhook); spam and scams (fees, caps, content screening, reports); resume leakage (private bucket, signed links, retention); XSS (escape all output, JSON-LD escaped); abuse of search (rate limit, cache); account takeover (verified email link, App Check planned).

## Cost model
See docs/sdlc/COST-MODEL.md.
