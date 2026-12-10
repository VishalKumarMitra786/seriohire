# ADR 0004: Owner import of job posts and skills posts, with email notice and claim (R26)

Date: 2026-12-08. Status: scope accepted by the owner. The security design review of `145f13a` was BLOCK (`docs/sdlc/reviews/r26-design-security.md`); this revision answers its 16 findings (table at the end). The second review (`reviews/r26-design-2-security.md`) passed with fixes N1 to N6. See "Build status".

Note: ADR-001 to ADR-005 live in `docs/sdlc/ARCHITECTURE.md`; 0001 to 0003 are in this folder.

## Build status
**Built: publish by hand, notice email, removal, held rows, labels, housekeeping (part 1); claim ("This is mine" / "Not mine"), activity emails, the move of held rows (part 3); the 10-day credit return, immediate return on removal or closing, resume and note deletion (part 4). All switches off in every environment.** AI filling is built (branch `feat/r26-import-ai`, part 2), off by default behind `IMPORT_AI_ENABLED`; reading a resume has its own switch `IMPORT_AI_PEOPLE_ENABLED`, off until legal advice (owner decision 2026-12-09: launch is job posts only). Until the staging checks in the RUNBOOK pass and legal advice is in, keep every switch off in production. Differences from the text below:
- AI fill (part 2): `extractImport` (owner only) takes `aiConsent: true`, how and date, and either 12,000 characters of text or one PDF or DOCX (2 MB, sniffed by content; DOCX is recognised from its zip entry names and never unpacked). Order: switches, key (placeholder is missing), R27 pause, input checks, then one transaction counts the attempt (25 a day per owner, an addition to the ADR; 50 a day overall) and writes the content-free `importAiRecords` row; then token count (above 7,000 refused), then one `generateContent`. Output keeps only known keys, drops fields that fail the post screen or contain HTML, markdown links, contact details or injected phrases (they are named so the owner types them), bounds pay, drops `laidOff`. `createImport` accepts `aiRecordId` (same owner and kind, within 24 hours, used once) and sets `agreedAi` from it. A new `importUsage/<day>-ai` document holds the counters. Checked against Google's docs 2026-12-09: model id valid, `countTokens` with `generateContentRequest` valid, DOCX supported, `thinkingLevel` MINIMAL valid for this model (sent as `MINIMAL`), structured output sent as `responseJsonSchema`. Google's docs are moving to an Interactions API; `generateContent` is still listed. No real call made until staging (RUNBOOK). People path: `createImport` and `extractImport` both refuse a skills post unless `IMPORT_AI_PEOPLE_ENABLED` is true.
- A remove token is `HMAC(IMPORT_HASH_KEY, post id + random nonce)` rather than raw random bytes, so a retry after a timeout sends an identical body under the same Resend idempotency key (kept 24 hours; a different body under the same key is refused, per [Resend's page](https://resend.com/docs/dashboard/emails/idempotency-keys), checked 2026-12-08). Only the nonce and the token hash are stored. Activity mail mints its own token the same way (idempotency key `import/<id>/a/<nonce>`).
- A refused send (4xx) gives its limit slot back; after a timeout or 5xx the slot and key are kept.
- **The 10-day pass runs inside the existing daily import housekeeping (`cleanOrphanFiles`), not inside `refundUnanswered`.** Same schedule, no new Scheduler job, no new index (`where refundDueAt < now` is single-field). It sits there because R28 changes the `refundUnanswered` declaration and the two edits would collide; moving it is a one-line change. `AUTO_REFUND` and its pass are untouched.
- A pass row whose post was claimed is *moved* to the claimant (the move is the same function the claim uses), not left held; if the claimant's account is gone it is returned like any other. A row that is already expired is never moved (N3).
- The own-application refund uses the same ledger id (`unclaimed_<id>`) with reason `own-job-refund`, so only one return can ever happen per application.
- The hash split (part 1 review, finding 2): `emailHash` (suppression and email limits) drops `+tag` on every domain; a new `claimHash` (claim match only) keeps the strict Gmail-only form. Imports made before this change have no `claimHash` and cannot be claimed (staging test data only).
- Activity mail counts in `importUsage/a-<day>` (not in the live notice document, so the two cannot overwrite each other): at most 50 a day, and it stops when live plus activity reaches 90. Each also takes one slot from the shared budget `mailBudget/shared` (`mailcap.js`, identical to R28's copy). A refused send gives the post's slot back but not the shared one.
- Claiming is idempotent for the same person (a second press just finishes the move). The sign-in check is cached per page load; the claim note shows on every signed-in screen and never redirects.
- The Added posts list is paged, 50 at a time (part 1 review, M1). An unclaimed post is scrubbed before its records are deleted at 12 months (finding 4).
## Owner decisions (8 December 2026)
1. R26 ships before the production launch.
2. Direct publishing only, for job posts and skills posts. No draft links.
3. The owner gives the person's email (required), ticks a consent attestation, and posts free, labelled as added by SerioHire.
4. The person is emailed when the post goes live, with a way to remove it, and again when an applicant or invitation arrives, asking them to sign in. Signing in with that verified email moves the post and its applications or invitations to them. (The review adds one press of "This is mine" after sign-in.)
5. If the employer has not claimed the job within 10 days of an application, that applicant's 1 credit returns to their wallet automatically. Imported jobs only; `AUTO_REFUND` stays false.
6. AI filling stays, with a billed key; the form also works by hand.

## Context (checked in the code)
- `owner.js` `isOwner` matches only a verified sign-in email against `OWNER_EMAILS`; `index.js` wraps it as `ownerOf(req)`.
- Applications reach whoever is in `applications.jobOwner` (rules, `getFileUrl`, `setApplicationStatus`); invitations reach `invites.talentOwner`.
- `inviteSeeker` checks only `job.owner === uid`.
- `createTalent` has no owner exception to the 2 per 24 h cap.
- `seo.js` publishes `ownerName` as `hiringOrganization`.
- `identity.normEmail` drops `+tag` for every domain: right for the welcome gift, too loose for handing over ownership.
- `claimWelcomeCredits` is called only from `ensureUser`, for users not yet welcomed, on a fresh sign-in; passkey sign-in does not call `ensureUser`.
- An application's id is `<jobId>_<uid>`, and history derives "Applied" rows from application documents.
- `refundUnanswered` and `cleanOrphanFiles` are existing daily scheduled functions.
- A function that declares a secret needs the secret to exist at deploy; the secrets workflows store placeholders.
- The site sends no email of its own. Sign-in emails come from Firebase and are not affected.
- `privacy.html` says resumes and skills posts are not sent to Gemini.

## Decision

### 1. Publish
`#/import` (owner only): choose job or person; paste or upload; "Fill the form" or type; enter the person's email twice; record consent; "Publish now".

- **Address.** Exactly one ASCII address: no spaces, commas, angle brackets, quotes or control characters. `createImport` warns on common domain typos, and the screen shows the full address once for confirmation before publishing.
- **One canonical form** (`claimEmail`): trimmed, lower-cased; `googlemail.com` becomes `gmail.com`; dots and `+tag` removed for Gmail only. Claim, suppression and email limits all use it.
- **Consent.** The owner records how (`email`, `message`, `phone`, `in-person`) and the date (not in the future), with a separate tick for each purpose: publishing, being emailed at this address, and AI processing (if used). The record is written once (section 7).
- **Pending until the notice is accepted.** The post is created with `open: false` (invisible, nobody can apply or invite), under the owner account with `addedByOwner: true`, `unclaimed: true`, `ownerFree: true`, and `ownerName` set to the agreed name. The live email is sent. Only when the provider accepts it does one transaction set `open: true`, set `created` and `expires` from that moment, and count the job (R23). On failure the post stays pending with "Send again"; pending posts are removed after 7 days. A send retried after a timeout must not deliver twice (provider idempotency key; the developer confirms).
- Same screening and length limits as `createJob` and `createTalent` (shared helpers). A name or any field that fails the screen is rejected, never silently replaced with "Member". No credit spent. Jobs count in the owner's 50 a day; skills posts have their own limit of 10 a day.
- Refused when: either switch is off, the email or hash secret is missing or a placeholder, the address is suppressed or over its limit, the day's budget for live notices is used up, or (outside production's explicit setting) the address is not in `OWNER_EMAILS`.

### 2. Held until claimed
- A new application to an unclaimed job gets `jobOwner: 'unclaimed:<jobId>'` and `refundDueAt = created + 10 days`.
- A new invitation to an unclaimed skills post gets `talentOwner: 'unclaimed:<talentId>'`.
- `inviteSeeker` refuses, inside its transaction, to invite **from** a job with `unclaimed: true` (otherwise the owner account would act as the employer). The invite screen does not offer such jobs.

No account has a held id, so the existing rules and functions deny the owner account and everyone but the applicant. The owner account can only close or remove an unclaimed post.

### 3. Claim: explicit
- **Check.** `listMyImports` runs on every app load with a signed-in, verified email, whatever the sign-in method (email link, Google, passkey; not tied to `claimWelcomeCredits`), and when the claim page opens. It needs a user record that is not deleted or blocked, and costs one query by `emailHash`.
- **Ask.** Each match shows the post title and name with **"This is mine"** and **"Not mine"** (and nothing moves if neither is pressed). "This is mine" sits under the statement "I am this person, or I may act for this employer." No application, resume or invitation is shown before that.
- **This is mine** (`claimImport`): one transaction requires `status: 'unclaimed'` and a matching canonical verified email, then sets the post's `owner` to the caller, deletes `unclaimed` and `addedByOwner` (keeps `ownerFree`, so history shows "Free"), sets `status: 'claimed'`, `claimedBy`, `movePending: true`, deletes the stored email, and turns remove tokens into stop-email-only tokens.
- **Move.** Then, in batches, live held rows (not refunded) get the caller's uid and lose `refundDueAt`; `movePending` is cleared when none remain. An interrupted move is finished from `claimedBy` and `movePending` by the next check and by the daily task.
- **Own application.** If the claimant had applied to their own imported job, it is closed: credit returned if paid and not already refunded (same `refunded` flag), resume deleted, note cleared, marked "Closed: this is your own job".
- **Not mine** (`rejectImport`, with a confirm step): the removal in section 4, and the address is suppressed.
- `applyToJob` and `inviteSeeker` read the post inside their transaction, so no row is left held after a claim.

Claiming costs nothing. The name shown stays the agreed one.

### 4. Email, remove link and removal
Plain text over the provider's REST API (no SDK). **Subjects are fixed and no text from the post, an applicant or an inviter is inserted**, so a third-party document cannot put a link in a SerioHire email. The only values are dates and links built from `SITE_URL`.

| Message | When | Says |
|---|---|---|
| Live | Publish | A job post (or skills post) was added for this address with your agreement. See it and remove it: link. Sign in with this address and choose "This is mine" or "Not mine" |
| Application | A held application arrives | Someone applied. Sign in and choose "This is mine" to see it. By <date> it is deleted and their credit returned if you do not |
| Invitation | A held invitation arrives | An employer invited you. Sign in and choose "This is mine" to see it |

- Resend **open and click tracking off** (click tracking would pass the remove token through the provider).
- Never log the address, body, token or raw provider error; `lastEmailError` stores a short code.
- **Limits, all transactional:** 90 emails a day in total, of which activity mail may use at most 50, so live notices always have room; per address at most 1 live notice a day and 3 in 30 days; at most 3 resends per post; activity mail at most 1 a day and 5 in total per post.
- **Switches:** `OWNER_IMPORT_ENABLED` gates AI fill, publish and resend. `IMPORT_EMAIL_ENABLED` is a separate kill switch for all sending. `IMPORT_EMAIL_ANYONE` (default false) must be true, in production only, to send to addresses outside `OWNER_EMAILS`.
- Activity emails come from create triggers on `applications` and `invites` that exit without a read unless the row is held, so applying and inviting never depend on email. The send slot is taken in a transaction first (triggers can fire twice).

**Remove link:** `/#/remove/<postId>.<token>`. 32 random bytes; each token stored as a hash with its own 90-day expiry; the id and token shape are checked before any read; hashes compared in constant time; one generic error. The page shows the post (`previewImport`, no applications) and needs a button press.
- While pending or unclaimed: "Remove this post" or "Stop emailing me". Both suppress the address.
- After claim: only "Stop emailing me"; "sign in to manage your post".

**Removal** (`removeImport`, `rejectImport`, `revokeImport`, `markImportBounced`): each reads `imports/{postId}` in a transaction and **requires `pending` or `unclaimed`**; none can touch a claimed post. `resendImportEmail` has the same check. Removal is `removing` then `removed`, safe to run again, and finished by the daily task if interrupted.
- Skills post and its held invitations: deleted.
- Job: closed; title and the `jobTitle` on its applications become "Removed post"; location, `ownerName`, `description`, JD file and `embedding` cleared (public page 410; CDN copy up to 1 hour). Held applications are refunded at once, resumes deleted, notes cleared.
- "Address bounced" is the owner's action when the provider reports a bounce: removes and suppresses.
- `revokeImport` serves requests sent to the contact address.

### 5. Ten days: credit back, resume deleted
- `refundUnanswered` gains a second pass that always runs: applications `where refundDueAt < now`. The `AUTO_REFUND` pass stays off and unchanged. No new scheduled job or composite index.
- The transaction also reads the post: if claimed, it clears `refundDueAt` and refunds nothing. Otherwise, if paid and not already refunded: credit +1, `refunded: true`, ledger row written with `create` and the fixed id `unclaimed_<applicationId>`, reason `unclaimed-job-refund`, added to `history.js` as "Credit returned: the employer had not signed in".
- Then, for every held application past the date (free ones too): delete the resume file, clear the note and `resumePath`, mark it expired, and only then delete `refundDueAt`, so a failed file delete is retried the next day.
- **The application record itself stays**, with no resume or note. Deleting it would break the applicant's history and let them pay to apply to the same post again. An expired application is never moved to a later claimant.
- So a held resume lives 10 or 11 days at most, whether the job is open, expired or closed. Held invitations are deleted when the post's 90-day claim window ends.

Said before it can happen in production:
- Apply screen, before upload and payment: "SerioHire added this job for <name>. We have only an email address for this employer and have not checked who they are. We hold your application until they confirm. If they have not within 10 days, we delete your resume and your 1 credit goes back to your wallet."
- My applications: "Waiting for the employer" with the date, or "Credit returned, resume deleted".
- `terms.html` and `refunds.html`: this exception to "a used credit is not refunded". `privacy.html`: who receives a held resume (the person who confirms from that email address) and when it is deleted.

### 6. Posts under the owner account
- `deleteMyData` on an owner account first runs removal on every pending or unclaimed import it created, so nothing is stranded.
- While unclaimed: "Added by SerioHire for <name>, with their permission" on the list, job page, server-rendered page, apply page and Find people; no JobPosting structured data. After claim both revert. The owner never sets "recently lost my job".

### 7. Data model
All server only (`allow read, write: if false`, each with a rules test). No change to existing rules or Storage rules. No composite index.

| Collection | Fields | Kept |
|---|---|---|
| `imports/{postId}` | `kind`, `status` (`pending`, `unclaimed`, `claimed`, `removing`, `removed`), `email`, `emailHash`, `tokens[{hash, expires, scope}]`, `createdBy`, `claimedBy`, `movePending`, send counts and times, `stopEmails`, `lastEmailError` | `email` deleted on claim, removal or after 90 days (claim window ends); the record 12 months after the post ends |
| `importConsents/{postId}` | `ownerUid`, `kind`, `emailHash`, `fieldsHash` (of what was published), `agreedPublish`, `agreedEmail`, `agreedAi`, `how`, `agreedOn`, `statementVersion`, `recordedAt` (server). Written once; only `endedAt` added | 12 months after the post ends |
| `importAiRecords/{id}` | `ownerUid`, `kind`, `how`, `agreedOn`, `statementVersion`, server time. No content | 12 months |
| `emailSuppressions/{emailHash}` | `at`, `reason` | Until the person asks otherwise |
| `emailAddressUse/{emailHash}` | live-notice times | 30 days |
| `importUsage/{day}` | global counters: AI attempts, skills publishes, live and activity emails | Days |

- `emailHash` is an **HMAC** of the canonical address with a server secret `IMPORT_HASH_KEY`, so it cannot be reversed by guessing without the secret. It is still personal data in practice. A placeholder value counts as missing. Do not rotate the key without migrating suppressions.
- `jobs` and `talent` gain `addedByOwner` and `unclaimed`; `applications` gains `refundDueAt` and an expired mark. The email never goes on a post, application or invitation.
- **Housekeeping task** (named, inside `cleanOrphanFiles`, with tests): remove stale pending posts; finish interrupted moves and removals; delete emails after 90 days and held invitations; set `endedAt`; delete `imports`, `importConsents` and `importAiRecords` at 12 months.
- No source document given to the importer is written to Storage or Firestore, or logged.

### 8. Functions
| Function | Who | Does |
|---|---|---|
| `extractImport` | owner | Requires `aiConsent: true`, how and date; writes the AI record; returns fields and the record id |
| `createImport` | owner | Section 1. `aiUsed` is derived from a matching AI record id (same owner and kind, within 24 h, used once), never taken as a browser flag |
| `listImports`, `revokeImport`, `resendImportEmail`, `markImportBounced` | owner | Status (address masked), removal, resend |
| `listMyImports`, `claimImport`, `rejectImport` | signed in, verified email, active user | Section 3 |
| `previewImport`, `removeImport`, `stopImportEmail` | holder of the token | Section 4 |
| `notifyImportActivity` (two triggers) | system | Activity emails |
| `refundUnanswered`, `cleanOrphanFiles` (changed) | schedule | Sections 5 and 7 |

Claim, removal, stop-email and refunds work whatever the switches say. `maxInstances: 5`.

### 9. AI call and untrusted input
- `gemini-3.5-flash-lite` (no shutdown date announced on the [deprecations page](https://ai.google.dev/gemini-api/docs/deprecations), checked 2026-12-08), one REST `generateContent` call, key in a header, JSON response schema, no tools, URL context or search grounding, `maxOutputTokens` 1,024, lowest thinking level.
- Input: pasted text (12,000 characters), or one PDF or DOCX up to 2 MB, sent inline. The type is checked by content, not name or MIME claim. We do not unpack DOCX or parse its XML; if that ever changes, cap the unpacked size and disable XML entities. Count tokens first; refuse above 7,000. No `.doc`. The server fetches no URL.
- Hard transactional cap: **50 attempts a day, failures included**.
- Separate secret `GEMINI_IMPORT_API_KEY` from a Google Cloud project with active billing. Per [Google's terms](https://ai.google.dev/gemini-api/terms) (checked 2026-12-08), unpaid use may be used to improve products and read by reviewers; paid use is not used to improve products, though prompts are logged for a limited time for abuse detection and may be processed in any country. The code cannot detect the tier; the runbook makes the owner confirm it.
- No key, a placeholder, an error or a timeout: the form is filled by hand.
- Output is untrusted: keep only known keys (drop `laidOff` and anything else) with type and length limits; pay is a bounded number; run the post screen on every returned field including name and skills and reject what fails; escape everywhere; nothing is published without the owner pressing Publish. The model cannot set the email, consent, owner or any flag, and is told to return no contact details, sensitive personal attributes, current salary or guessed pay. Neither request nor response is logged.

## Email provider
Volume is small: a few messages per import. Checked 2026-12-08.

| | Resend | Brevo | Amazon SES |
|---|---|---|---|
| Free tier | 3,000 a month, 100 a day, 3 domains, 30 days of logs ([pricing](https://resend.com/pricing)) | 300 a day ([free SMTP](https://www.brevo.com/free-smtp-server/)); branding on free mail ([pricing](https://www.brevo.com/pricing/)) | No standing free quota listed; new AWS accounts get credits ([pricing](https://aws.amazon.com/ses/pricing/)) |
| Next price | $20 a month for 50,000 | Not confirmed from their page | $0.10 per 1,000 (a la carte), $0.16 (Essentials) |
| Data | Account data and logs in the US; send from Tokyo is nearest ([regions](https://resend.com/docs/dashboard/domains/regions)) | Not confirmed | Mumbai region exists (not rechecked), which could keep mail data in India |
| DNS | Records on a subdomain only | A root TXT code, two DKIM CNAMEs, DMARC ([help](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC)) | DKIM CNAMEs, plus a MAIL FROM subdomain |
| Setup | API key | API key | New AWS account, IAM keys, and a [sandbox exit request](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) (first reply within 96 hours) |

Zoho ZeptoMail (now Zoho CPaaS) has only a one-month free credit ([Zoho](https://www.zoho.com/zeptomail/subscription.html)).

**Recommendation: Resend, free plan.** Smallest setup, no change to the root DNS records, no branding. Revisit SES (Mumbai) if legal advice wants the data in India or volume passes the free plan. A paid plan needs the owner's approval. Sending sits behind one small function so the provider can be swapped.

### DNS (GoDaddy), for sending domain `notify.seriohire.com`
Records as reported to the security review as verified (not re-checked here); take the values from the Resend dashboard.

| Host | Type | Value |
|---|---|---|
| `resend._domainkey.notify` | TXT | the DKIM key Resend shows |
| `rsend.notify` | CNAME | the target Resend shows |
| `send.notify` | CNAME | the target Resend shows |

- Leave the root ImprovMX MX and SPF records and the DMARC record exactly as they are. We add no SPF record of our own.
- The root DMARC policy (`p=quarantine`) covers the subdomain unless the record says otherwise. Before enabling, send a test to Gmail and to Outlook and check the headers show SPF, DKIM and DMARC pass.
- **Runbook:** if Resend is ever dropped, delete both CNAMEs and the DKIM record; a dangling CNAME could let someone else send as the subdomain.
- From `SerioHire <posts@notify.seriohire.com>`; Reply-To the published support address. Secret `RESEND_API_KEY` with sending access only, one key per environment.

### Abuse and deliverability risks
- **Provider rules.** Resend's [acceptable use](https://resend.com/legal/acceptable-use) requires recipients to have explicitly opted in, bars cold and scraped addresses, and sets complaint below 0.08% and bounce below 4%, with shutdown possible without warning. At low volume one bounce or complaint can break those rates. Never import an address without the person's agreement.
- **Wrong address.** Nothing moves without "This is mine", but a stranger who presses it falsely gets the post and its held applications. Typing twice, the typo warning, the confirmation and "Not mine" reduce this; they do not remove it. Applicants are told the identity is unchecked.
- **Spam folder.** A new domain has no reputation; a real employer may miss the notice and applications expire.
- **Forwarded remove link.** Its holder can remove an unclaimed post (fails safe); never a claimed one.
- **Owner account takeover.** Could mail arbitrary addresses within the limits above; fixed text; kill switch.
- **No bounce or complaint webhook in this version.** The owner checks the Resend dashboard weekly and uses "Address bounced"; add a signature-verified webhook if volume grows.

## Privacy, terms and legal
Ships in the PR that first lets an environment handle a person's data:
- `privacy.html`: posts added by SerioHire; the address, consent and AI records, hashes and how long; how to remove; Resend as a processor (receives the address; stored in the US); the Gemini paragraph rewritten; held applications, who receives them and when they are deleted.
- `terms.html`: posts added by SerioHire, claiming, the refund. `refunds.html`: the refund.

**Needs legal advice (not asserted here):** whether an owner's record of consent is enough; what notice the person must get and when; processing outside India (Google, Resend); people under 18; retention of consent records and email hashes; holding applicants' resumes for an unconfirmed employer; LinkedIn's terms for copied posts or profiles. The Digital Personal Data Protection Rules were notified in November 2025 with a phased start; public summaries put most obligations around May 2027, with the 2011 SPDI Rules applying meanwhile ([AZB](https://www.azbpartners.com/bank/update-indias-digital-personal-data-protection-framework-comes-into-effect/), from a search summary, not checked against the gazette).

## Cost (checked 2026-12-08; Rs 88 per $1; 18% GST assumed)
Gemini `gemini-3.5-flash-lite` paid tier: $0.30 per million input tokens, $2.50 per million output ([pricing](https://ai.google.dev/gemini-api/docs/pricing)); about 560 tokens per PDF page ([documents](https://ai.google.dev/gemini-api/docs/document-processing)).

| Item | Cost |
|---|---|
| Typical AI fill (1,600 in, 400 out) | Rs 0.15 with GST |
| Worst allowed AI fill (7,000 in, 1,024 out) | Rs 0.48 with GST |
| 50 worst-case fills every day | about Rs 730 a month |
| Email | Rs 0 inside the free plan; next plan $20 (about Rs 1,760) a month |
| Three new secrets (AI, email, hash key) | about Rs 15 a month |
| Claim check per signed-in app load (one call, one query) | under Rs 0.001; Rs 0 inside free quotas at launch scale |
| Triggers, other reads and writes | under Rs 0.01 per import; about Rs 0.00005 per application |

Under Rs 0.5 per import. Imports earn nothing themselves, and unclaimed applications return their credit, so this is seeding spend. Spike before the AI PR: token counts for PDF and DOCX, DOCX accepted inline, token counting is free.

## Other risks
| Risk | Control, and what is left |
|---|---|
| Owner publishes without real consent | Records, email notice, remove link. The consent itself is the owner's word |
| Applicant pays and the employer never claims | Held, refunded, resume deleted; told before paying |
| Prompt injection or scam text | Section 9. The post screen itself lets some link forms through (finding 8); that is true of every member's post today and is a separate fix |
| Free-tier AI key used by mistake | Separate secret, runbook check |
| Added posts crowd out members (`listTalent` returns the newest 100) | Daily limits; watch the share |
| Launch delayed by this work | The flag can stay off at go-live |

## Alternatives rejected
Draft links (owner chose direct only); automatic transfer at sign-in (a wrong address would hand over resumes unasked); post name or title in emails; deleting expired application records outright; scraping LinkedIn; storing the source document; the owner reading and passing on applications; gmail as sender; Firebase sign-in emails as the notice.

## Review findings and where they are answered
All 16 accepted; none declined. Two are met in a slightly different way, marked below.

| # | Answer |
|---|---|
| 1 | Sections 1 and 3 (explicit claim, "Not mine", typo warning), 4 (email text), 5 (apply screen) |
| 2 | Section 4: pending or unclaimed only. Claim turns remove tokens into stop-only tokens instead of clearing them, so "Stop emailing me" can still work |
| 3 | Section 2 |
| 4 | Sections 3 and 5 |
| 5 | Section 3 "Check" |
| 6 | Section 1 "Pending"; section 4 "Address bounced" |
| 7 | Section 4 limits and switches; section 1 canonical address |
| 8 | Sections 1 and 4. Chosen option: insert no free text at all |
| 9 | Sections 8 and 9 |
| 10 | Section 7 |
| 11 | Section 5. Resume and note deleted at the 10-day return; the bare record is kept (history and no second charge) |
| 12 | Section 9 (no DOCX unpacking on our side) |
| 13 | Section 7 |
| 14 | Sections 1, 3 (`ownerFree` kept), 5 (history reason), 6 (`deleteMyData`) |
| 15 | Section 4 |
| 16 | DNS section |

## Still open for the owner (recommended default)
- Email provider: Resend free plan with data in the US, or SES in Mumbai with more setup? (Resend.)
- Legal advice: wait for it before turning the flag on in production? (Yes, at least for resumes and people looking for work; launch with the flag off if it is late.)
- One live notice per address per day means one new import per person or employer per day. Enough? (Yes.)
- Unchanged defaults: 10 direct skills posts a day; consent records 12 months after the post ends.

## Required in the build (second security review, `reviews/r26-design-2-security.md`)
These override anything above that differs. Each needs a test in the PR that builds it.
- N1: opening a post after the email is accepted requires status `pending` in the same transaction. A resend never reopens a removed or report-hidden post.
- N2: claiming is refused after the 90-day claim window.
- N3: an application is marked expired before its files are deleted, so a claim cannot receive it.
- N4: moving held rows checks the claimant account still exists and is not deleted.
- N5: resends count toward the per-address email limit.
- N6: the recipient address must match a strict allow pattern with exactly one `@`.
