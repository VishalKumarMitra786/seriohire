# ADR 0004: Owner import of job posts and skills posts, with email notice and claim (R26)

Date: 2026-12-08, revised the same day after the owner's decisions. Status: accepted by the owner for scope; design not yet seen by the security-reviewer; nothing built.

Note: ADR-001 to ADR-005 live in `docs/sdlc/ARCHITECTURE.md`; 0001 to 0003 are in this folder.

## Owner decisions (8 December 2026)
1. R26 ships before the production launch.
2. Direct publishing only, for job posts and skills posts. No draft links.
3. The owner gives the person's email (required), ticks a consent attestation, and posts free, labelled as added by SerioHire.
4. The person is emailed when the post goes live, with a way to remove it, and again when an applicant or invitation arrives, asking them to sign in. Signing in with that verified email moves the post and its applications or invitations to them.
5. If the employer has not claimed the job within 10 days of an application, that applicant's 1 credit returns to their wallet automatically. Imported jobs only; `AUTO_REFUND` stays false.
6. AI filling stays, with a billed key; the form also works by hand.

## Context (checked in the code)
- `owner.js` `isOwner` matches only a verified sign-in email against `OWNER_EMAILS`; `index.js` wraps it as `ownerOf(req)`.
- Applications reach whoever is in `applications.jobOwner` (rules, `getFileUrl`, `setApplicationStatus`); invitations reach `invites.talentOwner`.
- `createTalent` has no owner exception to the 2 per 24 h cap.
- `seo.js` publishes `ownerName` as `hiringOrganization`.
- `identity.normEmail` drops `+tag` for every domain. That is right for the welcome gift and too loose for handing over ownership.
- `refundUnanswered` is already a daily scheduled function; it does nothing while `AUTO_REFUND` is false.
- A function that declares a secret needs the secret to exist at deploy; the secrets workflows store placeholders for this.
- The site sends no email of its own. Sign-in emails come from Firebase and are not affected by this ADR.
- `privacy.html` says resumes and skills posts are not sent to Gemini.

## Decision

### 1. Publish
`#/import` (owner only): choose job or person; paste text or upload; "Fill the form" or type; enter the person's email twice; record consent; "Publish now".

The consent statement (versioned) says the person agreed to: their post being published on SerioHire, their text or document being processed by an AI service (if AI was used), and being emailed at this address about the post. The owner records how (`email`, `message`, `phone`, `in-person`) and the date.

The post is created under the owner account with `addedByOwner: true`, `unclaimed: true`, and `ownerName` set to the screened name the person agreed to (employer or person). Same screening and length limits as `createJob` and `createTalent` (shared helpers, not copies). No credit spent; jobs count towards the R23 counter and the owner's 50 a day; skills posts have their own limit of 10 a day.

The server refuses to publish if email is not configured, the address is on the suppression list, or the day's email budget is used up: a post must never go live without the person being told.

### 2. Held until claimed
While a post is unclaimed, nobody receives what arrives for it:
- A new application to an unclaimed job gets `jobOwner: 'unclaimed:<jobId>'` and `refundDueAt = created + 10 days`.
- A new invitation to an unclaimed skills post gets `talentOwner: 'unclaimed:<talentId>'`.

No account has that id, so the existing rules and functions already stop the owner account (or anyone) opening those resumes, changing status, or acting on invitations. The owner keeps only the ability to close or remove the post.

### 3. Claim
`claimImportedPosts`, called by the app after sign-in (as `claimWelcomeCredits` is). Needs `email_verified: true`. The match uses a new strict form of the address: trimmed and lower-cased, with dots and `+tag` removed only for `gmail.com` and `googlemail.com`.

- Per post, one transaction: still unclaimed, then set the post's `owner` to the caller, delete `unclaimed` and `addedByOwner`, mark the import claimed, delete the stored email.
- Then move held rows: applications `where jobOwner == 'unclaimed:<id>'` get the caller's uid and lose `refundDueAt`; invitations likewise. Batched and safe to run again; the next sign-in finishes anything left.
- `applyToJob` and `inviteSeeker` read the post inside their transaction, so a row cannot be left behind as held after a claim.
- If the claimant had applied to their own imported job, that application is refunded and closed.
- The app then says: "We moved your post to your account", with links to view and close it.

Claiming costs nothing. The name shown stays the one agreed at import.

### 4. Email
Three messages, plain text, sent from Cloud Functions over the provider's REST API (no SDK):

| Message | When | Contents |
|---|---|---|
| Live | On publish | What was added, that they agreed to it, view link, remove link, "sign in with this email to manage it" |
| Application | A held application arrives | "Someone applied. Sign in with this email to see it. If you do not by <date>, their credit is returned." Remove link |
| Invitation | A held invitation arrives | "An employer invited you. Sign in with this email to see it." Remove link |

- No applicant names, notes, resumes or inviter-written text in any message.
- At most one activity email per post in 24 h and 5 per post in total; none after claim, removal or "stop emails".
- Activity emails come from Firestore create triggers on `applications` and `invites`, which exit without a read unless the row is held. `applyToJob` and `inviteSeeker` therefore gain no email secret and cannot fail because of email. Triggers can fire twice: the send slot is taken in a transaction first.
- Failed sends are recorded on the import; the owner sees the status and can send again (once an hour).
- Code-side budget: 90 emails a day (the free plan allows 100).
- Staging sends only to addresses in `OWNER_EMAILS`.

**Remove link:** `/#/remove/<postId>.<token>` (32 random bytes; only hashes are stored; valid 90 days; no sign-in). The page needs a button press, so mail scanners that open links remove nothing. It offers "Remove this post" and "Stop emailing me". Either one adds the address hash to the suppression list.

**Removal:** a skills post and its held invitations are deleted. A job is closed; `ownerName`, `description`, the JD file and `embedding` are cleared (the public page returns 410; the CDN may serve a copy for up to 1 hour); every held application is refunded at once, its resume deleted and its note cleared. The owner can do the same with `revokeImport` for requests sent to the contact address.

### 5. Refund for unclaimed jobs
- `refundUnanswered` gains a second pass that always runs: applications `where refundDueAt < now`. The `AUTO_REFUND` pass stays off and unchanged. No new scheduled job and no composite index.
- Idempotent transaction: the application is still held, not already refunded, not free; then credit +1, `refunded: true`, delete `refundDueAt`, ledger row with the fixed id `unclaimed_<applicationId>`, reason `unclaimed-job-refund`. History shows "Credit returned: the employer had not signed in".
- It runs once a day, so the credit arrives on day 10 or 11.
- Closing or expiry of the job does not cancel the refund. If the employer claims after a refund, they still see that application.
- Free (invited) applications cost nothing, so nothing returns. After a claim, the normal rule applies: no refund for no reply.

Text that must say this before it can happen in production:
- Apply screen (before upload and payment): "SerioHire added this job for <name>, who has not signed in yet. We hold your application until they do. If they have not signed in 10 days after you apply, your 1 credit goes back to your wallet."
- My applications: "Waiting for the employer to sign in" with the date, or "Credit returned".
- `terms.html` (Applications, Free use) and `refunds.html` ("In short", "Posts and applications"): this exception to "a used credit is not refunded".

### 6. Data model
All four new collections are server only.

| Collection | Fields | Kept |
|---|---|---|
| `imports/{postId}` | `kind`, `status` (`unclaimed`, `claimed`, `removed`), `email`, `emailHash`, `tokenHashes[]`, `createdBy`, `created`, `lastNotifiedAt`, `notifyCount`, `stopEmails`, `lastEmailError` | `email` is deleted on claim, on removal, or after 90 days (when claiming by email ends); the rest 12 months |
| `importConsents/{postId}` | `ownerUid`, `kind`, `how`, `agreedOn`, `statementVersion`, `aiUsed`, `recordedAt`, `endedAt` | 12 months after the post ends |
| `emailSuppressions/{emailHash}` | `at`, `reason` | Until the person asks otherwise |
| `importUsage/{uid}_{day}` | counters (extractions, publishes, emails) | Days; cleared by the daily cleanup |

`jobs` and `talent` gain `addedByOwner` and `unclaimed`; `applications` gains `refundDueAt`. The raw email is never put on a publicly readable document. Hashes of email addresses are pseudonymous, not anonymous. Cleanup runs inside the existing daily `cleanOrphanFiles`.

Rules: explicit `allow read, write: if false` for the four collections, with rules tests. No change to existing rules or Storage rules. Indexes: none composite.

No resume or source file given to the importer is written to Storage or Firestore, or logged. An imported job has no JD file unless the owner attaches one through the normal upload.

### 7. Functions
| Function | Who | Does |
|---|---|---|
| `extractImport` | owner | Text or file in, suggested fields out |
| `createImport` | owner | Screen, publish, write import and consent records, send the live email |
| `listImports`, `revokeImport`, `resendImportEmail` | owner | Status list (email shown masked), removal, resend |
| `claimImportedPosts` | signed in, verified email | Section 3 |
| `removeImport` | holder of the token | Section 4 |
| `notifyImportActivity` (two triggers) | system | Activity emails |
| `refundUnanswered` (changed) | schedule | Section 5 |

`OWNER_IMPORT_ENABLED` (`defineBoolean`, default false) gates `extractImport` and `createImport`. Claim, removal and refunds always work. `maxInstances: 5`.

### 8. Labels and search engines
While unclaimed: "Added by SerioHire for <name>, with their permission" on the list, job page, server-rendered page, apply page and Find people (where it also says the person is told by email and sees invitations after signing in). No JobPosting structured data. After claim, the label goes and structured data returns. The owner never sets "recently lost my job".

### 9. AI call
- `gemini-3.5-flash-lite` (no shutdown date announced on the [deprecations page](https://ai.google.dev/gemini-api/docs/deprecations), checked 2026-12-08), one REST `generateContent` call, JSON response schema, no tools, URL context or search grounding, `maxOutputTokens` 1,024, lowest thinking level.
- Input: pasted text (12,000 characters), or one PDF or DOCX up to 2 MB, sent inline. Count tokens first; refuse above 7,000. No `.doc` ("save it as PDF"). The server fetches no URL; there is no scraping.
- Separate secret `GEMINI_IMPORT_API_KEY` from a Google Cloud project with active billing. Per [Google's terms](https://ai.google.dev/gemini-api/terms) (checked 2026-12-08), unpaid use may be used to improve products and read by reviewers; paid use is not used to improve products, though prompts are logged for a limited time for abuse detection and may be processed in any country. The code cannot detect the tier; the runbook makes the owner confirm it.
- No key, placeholder, error or timeout: `aiUsed: false` and the form is filled by hand.
- Output is untrusted: field whitelist with type and length limits, `screenPost` on publish, escaped everywhere, nothing published without the owner pressing Publish. The model cannot set the email address, consent, owner or any flag. It is told to return no contact details, sensitive personal attributes, current salary or guessed pay. The owner types the email.

## Email provider
Volume is small: one to six messages per import. Checked 2026-12-08.

| | Resend | Brevo | Amazon SES |
|---|---|---|---|
| Free tier | 3,000 a month, 100 a day, 3 domains, 30 days of logs ([pricing](https://resend.com/pricing)) | 300 a day ([free SMTP](https://www.brevo.com/free-smtp-server/)); branding on free mail ([pricing](https://www.brevo.com/pricing/)) | No standing free quota listed; new AWS accounts get credits ([pricing](https://aws.amazon.com/ses/pricing/)) |
| Next price | $20 a month for 50,000 | Not confirmed from their page | $0.10 per 1,000 (a la carte), $0.16 (Essentials) |
| Data | Account data and logs in the US; send from Tokyo is nearest ([regions](https://resend.com/docs/dashboard/domains/regions)) | Not confirmed | Mumbai region exists (not rechecked), which could keep mail data in India |
| DNS | Records on a subdomain only ([GoDaddy guide](https://resend.com/docs/knowledge-base/godaddy)) | A root TXT code, two DKIM CNAMEs, DMARC ([help](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC)) | DKIM CNAMEs, plus a MAIL FROM subdomain |
| Setup | API key | API key | New AWS account, IAM keys, and a [sandbox exit request](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) (first reply within 96 hours) |

Also looked at: Zoho ZeptoMail (now Zoho CPaaS), about $2.50 per 10,000 with only a one-month free credit ([Zoho](https://www.zoho.com/zeptomail/subscription.html)), so no lasting free tier.

**Recommendation: Resend, free plan.** Smallest setup, no change to the root DNS records, no branding, ample for this volume. Revisit SES (Mumbai) if legal advice wants the data in India or volume passes the free plan. Moving to a paid plan needs the owner's approval. Sending sits behind one small function so the provider can be swapped.

### DNS (GoDaddy), for sending domain `notify.seriohire.com`
| Host | Type | Value |
|---|---|---|
| `send.notify` | MX, priority 10 | `feedback-smtp.<region>.amazonses.com` (copy from the Resend dashboard) |
| `send.notify` | TXT | `v=spf1 include:amazonses.com ~all` |
| `resend._domainkey.notify` | TXT | the DKIM key Resend shows |

- Leave the root ImprovMX MX and SPF records and the DMARC record exactly as they are. There is no second SPF record on any one name.
- The root DMARC policy (`p=quarantine`) covers the subdomain unless the record says otherwise. DKIM signs as `notify.seriohire.com`, matching the From address, so DMARC should pass. Send a test to Gmail and Outlook and check the headers show SPF, DKIM and DMARC pass before enabling.
- From `SerioHire <posts@notify.seriohire.com>`; Reply-To the published support address, so replies arrive through the existing forwarding.
- Secret `RESEND_API_KEY` (sending access only, one key per environment), with a placeholder in both secrets workflows.

### Abuse and deliverability risks
- **Provider rules.** Resend's [acceptable use](https://resend.com/legal/acceptable-use) requires recipients to have explicitly opted in, bars cold and scraped addresses, and sets complaint below 0.08% and bounce below 4%, with shutdown possible without warning. Consent must be real. At low volume a single typo bounce or complaint can break those rates. Never import an address copied from a profile without the person's agreement.
- **Wrong address.** A stranger would get the notice and, by signing in, the post and its held applications. Controls: typed twice, no applicant data in mail, remove link, owner can remove and publish again. This risk remains.
- **Spam folder.** A new domain has no reputation; the notice may be missed, so the 10-day refund will sometimes fire for a real employer.
- **Forwarded remove link.** Its holder can remove the post (fails safe).
- **Owner account takeover.** Could send mail to arbitrary addresses: capped at 90 a day, fixed templates, suppression list.
- **No bounce or complaint webhook in this version.** The owner checks the Resend dashboard weekly while imports are in use; add a signature-verified webhook that fills the suppression list if volume grows.

## Privacy, terms and legal
Ships in the PR that first lets an environment handle a person's data:
- `privacy.html`: posts added by SerioHire; the email address and consent record, how long, how to remove; Resend as a processor (receives address, name and post title; stored in the US); Gemini paragraph rewritten; applications held until the employer signs in.
- `terms.html`: posts added by SerioHire, claim by signing in, the refund. `refunds.html`: the refund.

**Needs legal advice (not asserted here):** whether an owner's record of consent is enough; what notice the person must get and when; processing outside India (Google, Resend); people under 18; retention of consent and email hashes; holding applicants' resumes for an employer who has not yet signed in; and LinkedIn's terms for copied posts or profiles. The Digital Personal Data Protection Rules were notified in November 2025 with a phased start; public summaries put most obligations around May 2027, with the 2011 SPDI Rules applying meanwhile ([AZB](https://www.azbpartners.com/bank/update-indias-digital-personal-data-protection-framework-comes-into-effect/), from a search summary, not checked against the gazette).

## Cost (checked 2026-12-08; Rs 88 per $1; 18% GST assumed)
Gemini `gemini-3.5-flash-lite` paid tier: $0.30 per million input tokens, $2.50 per million output ([pricing](https://ai.google.dev/gemini-api/docs/pricing)); about 560 tokens per PDF page ([documents](https://ai.google.dev/gemini-api/docs/document-processing)).

| Item | Cost |
|---|---|
| Typical AI fill (1,600 in, 400 out) | Rs 0.15 with GST |
| Worst allowed AI fill (7,000 in, 1,024 out) | Rs 0.48 with GST |
| 50 worst-case fills every day | about Rs 730 a month |
| Email | Rs 0 inside the free plan; next plan $20 (about Rs 1,760) a month |
| Two new secrets | about Rs 10 a month |
| Triggers, reads, writes | under Rs 0.01 per import; about Rs 0.00005 per application |

Under Rs 0.5 per import. Imports earn nothing themselves, and unclaimed applications return their credit, so this is seeding spend. Spike before the AI PR: real token counts for PDF and DOCX, DOCX accepted inline, token counting is free.

## Other risks
| Risk | Control, and what is left |
|---|---|
| Owner publishes without real consent | Attestation, email notice, remove link. The consent itself is the owner's word |
| Applicant pays and the employer never claims | Held, then refunded; label before paying. The resume is stored until the job's normal retention ends |
| Prompt injection or scam text in a source | Section 9 |
| Free-tier AI key used by mistake | Separate secret, runbook check |
| Added posts crowd out members (`listTalent` returns the newest 100) | Daily limits; watch the share |
| Launch delayed by this work | Four small PRs; the flag can stay off at go-live if one slips |

## Alternatives rejected
Draft links (owner chose direct only); scraping LinkedIn; storing the source resume; the owner reading and passing on applications (holding them is safer and needs no manual work); gmail as sender (no domain alignment, poor deliverability); sign-in emails from Firebase as the notice (wrong content and purpose).

## Still open for the owner (recommended default)
- Held applications: may the owner account see them before a claim? (No. Section 2.)
- Email provider: Resend free plan, data in the US, or SES in Mumbai with more setup? (Resend.)
- Legal advice: R26 is now before launch. Wait for advice before turning the flag on in production? (Yes for people looking for work and resumes; if that would delay launch, launch with the flag off.)
- Removal of an unclaimed job refunds held applications at once, not after 10 days? (Yes.)
- Activity email limit? (One a day, five in total per post.)
- Unchanged defaults: 10 direct skills posts a day; consent records 12 months after the post ends.
