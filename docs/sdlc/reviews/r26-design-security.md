# R26 owner import: security review of the design

Reviewed: branch `docs/r26-owner-import-design` at `145f13a`: `adr/0004-owner-import.md`, R26 in `REQUIREMENTS.md` and `ROADMAP.md`. No code exists yet. Checked against `firebase/functions/` (`index.js`, `owner.js`, `identity.js`, `lifecycle.js`, `talent.js`, `history.js`, `stats.js`, `seo.js`), both rules files, `firebase.json`, `public/js/store-firebase.js` and `privacy.html`.

## What I ran
Read the files above. Ran `screenText` from `index.js` against sample strings (finding 8). Did not run the test suites (documents only). Did not check DNS, Resend or Google terms myself.

## What holds up
- Owner check: `ownerOf(req)` accepts only a verified email and fails closed when the secret is missing.
- Held rows: no account has the uid `unclaimed:<id>`, so the current rules, `getFileUrl` and `setApplicationStatus` deny everyone but the applicant.
- Four new collections server only; the browser cannot create posts or set the new fields under current rules.
- Refund cannot mint credits: only a paid application, once, guarded by the same `refunded` flag as R10. Cycling a welcome credit through unclaimed jobs gains nothing.
- Remove token in the URL fragment, 32 random bytes, hashed, button press required.

## Findings

### High

1. **A wrong address silently hands a stranger the post and applicants' resumes.** Section 3 moves everything automatically at any sign-in, and section "Abuse" accepts the risk. Typing twice does not catch a pasted or consistently wrong address; shared inboxes and look-alike domains have the same result. An existing member at that address receives it without asking for it.
   Change: claim is explicit. After sign-in show the post title and name with "This is mine" and "Not mine"; nothing moves until "This is mine", with a statement that they are the named person or may act for that employer. "Not mine" removes the post, refunds and deletes held resumes. The live email says the same. `createImport` warns on common domain typos and shows the full address once before publishing. Tell the applicant on the apply screen that the employer's identity is only an email address the owner entered.

2. **Remove link and owner tools are not limited to unclaimed posts.** Nothing says a remove token stops working after claim, or that `revokeImport` and `resendImportEmail` refuse claimed posts. An old or forwarded email, or the wrong recipient, could delete a member's claimed post, refund and delete its resumes; the owner account could do the same to a member.
   Change: `removeImport`, `revokeImport` and `resendImportEmail` read `imports/{postId}` in a transaction and require `status: 'unclaimed'`. Claim clears `tokenHashes`. For a claimed post the link offers only "Stop emailing me".

### Medium

3. **The owner account can invite from an unclaimed job.** `inviteSeeker` only checks `job.owner === uid`, which is true for imported jobs. The owner would act as the employer, spend seekers' free applications, and the invites (`jobOwner` = owner uid) are not moved by claim.
   Change: `inviteSeeker` refuses a job with `unclaimed: true`, inside the transaction. Add a test.

4. **Interrupted claim strands rows, and the refund can hit a claimed job.** The post is marked claimed and the email deleted before rows move; no `claimedBy` is stored, so "the next sign-in finishes" has nothing to find. In that window the daily pass still sees `unclaimed:<id>` and refunds, against the acceptance criterion.
   Change: store `claimedBy` and `movePending` on the import and resume from them. The refund transaction also reads the post and skips (and clears `refundDueAt`) if it was claimed. Write the ledger row with `create`, not `set`. State what "closed" means for the claimant's own application and use the same `refunded` flag.

5. **The claim call as described misses existing members.** "As `claimWelcomeCredits` is" means from `ensureUser`, only for new or not yet welcomed users, and only on a fresh sign-in. Someone already signed in follows the email, sees nothing, and applicants are refunded.
   Change: check on every sign-in method and on app load with a signed-in verified email (a cheap read by `emailHash`). Require a user record that is neither deleted nor blocked.

6. **A post can stay live when the person was never told.** Preconditions are checked, but a failed send is only recorded. R26 and section 1 say publish must come with notice. Applicants then pay into a post nobody knows about.
   Change: create the post with `open: false`, send, and open it only when the provider accepts. On failure it stays unpublished with "send again". A later reported bounce needs an owner action "Address bounced" that removes and suppresses (also keeps Resend's bounce limit).

7. **Email abuse limits have gaps.** Limits are per post, not per address; resend has no total cap; the 90 a day budget is shared, so activity mail can block publishing; `OWNER_IMPORT_ENABLED` off does not stop resend.
   Change: transactional global daily counter (not `{uid}_{day}`, triggers have no uid) with part reserved for live notices; per address at most 1 live notice a day and 3 in 30 days; at most 3 resends per post; resend gated by the flag; a separate send kill switch. Suppression, caps and claim all use one canonical address function (including `googlemail.com` to `gmail.com`). Send is allowed to non-owner addresses only when an explicit production parameter says so (default: `OWNER_EMAILS` only).

8. **Email content and recipient injection.** Names and titles come from third-party documents. `screenText` passes `bit.ly/abc123`, `evil.ru/login`, `secure-seriohire.co/x` and `a.top/z` (tried), which mail apps turn into links inside a SerioHire email. The recipient format is not specified.
   Change: accept one ASCII address only (no spaces, commas, angle brackets, quotes or control characters; ASCII also avoids case-folding look-alikes), passed as a single-item list. Subjects are fixed. Strip control characters from any inserted value and either insert no free text or reject any `word.word/` and dotted domain pattern in imported name and title. Links are built from `SITE_URL` only. Turn Resend open and click tracking off (click tracking would route the remove token through the provider). Never log the address, body, token or raw provider error; `lastEmailError` stores a code.

9. **AI consent is not enforced or recorded on the server.** R26 says nothing is sent without the tick, but section 7 gives `extractImport` no consent input, and `aiUsed` comes from the browser. A document that is extracted and not published leaves no record.
   Change: `extractImport` requires `aiConsent: true` with how and date, writes a server record (time, kind, statement version, no content), and `createImport` derives `aiUsed` from it. Set a hard transactional cap (50 attempts a day, failures included), which the cost line assumes but the ADR does not state.

10. **Consent record is too thin to prove anything.** It has no address hash, no content, and no separate record of each thing agreed.
    Change: add `emailHash`, a hash of the published fields, one flag per purpose (publish, email, AI), and a server time; `agreedOn` not in the future; write once, only `endedAt` added later. Make the 12-month deletion of `imports` and `importConsents` a named task with a test.

11. **Held resumes are kept long after anyone can use them.** After the refund, an unclaimed resume stays until about 90 days after the job ends, readable by no member. R26's privacy text must also say who gets it on claim.
    Change: when an imported job ends unclaimed (expired or closed), or at the end of a short grace period such as 14 days, delete held resumes and notes and say so on the apply screen and in `privacy.html`. If late claim should still show them, say that period explicitly.

### Low

12. **Untrusted AI and document input.** Prompt injection is mostly contained (no tools, whitelist, owner review). Add: run the same screen on every returned field including name and skills, and reject, do not replace with "Member"; bound pay as a number; drop `laidOff` and any unknown key; check file type by content; if DOCX is unpacked on our side, cap unpacked size and disable XML entities; key in a header; treat the placeholder as "no key"; do not log request or response.
13. **Unsalted email hashes** can be reversed by guessing. Use HMAC with a server secret for `emailHash` and `emailSuppressions` (add it to both secrets workflows).
14. **Side effects of posting under the owner account.** Keep `ownerFree: true` after claim, or the claimant's history shows a spent credit; add the new ledger reason to `history.js`; `deleteMyData` on the owner account would delete unclaimed skills posts and strand their invites.
15. **Remove endpoint.** Validate the post id and token shape before any read, give one generic error, compare hashes in constant time, expire each token separately, and make removal safe to run again if it stops part way. Also say what happens to the job title, which is kept and copied onto applications.
16. **DNS section is out of date.** As reported for this review, the verified records are a DKIM TXT (`resend._domainkey.notify`) and CNAMEs `rsend.notify` and `send.notify`, not MX and SPF TXT. Replace the table and the SPF text. Add to the runbook: delete the CNAMEs if Resend is dropped (a dangling CNAME could let someone else send as the subdomain), and keep the Gmail and Outlook header check before enabling.

## To clear
Update the ADR and R26 for findings 1 and 2, and for 3 to 11 (or record why one can wait), then re-review. 12 to 16 can be handled in the build PRs, each with a test where code is involved. Legal questions listed in the ADR remain the owner's; this review does not answer them.

Verdict: BLOCK
