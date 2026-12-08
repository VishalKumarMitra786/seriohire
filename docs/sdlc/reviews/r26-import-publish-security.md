# R26 owner import, first slice (publish, notice, removal): security review

Reviewed: branch `feat/r26-import-publish` at `86124ed` against `origin/main`: `firebase/functions/` (`imports.js`, `index.js`, `history.js`, `seo.js`, `talent.js`, env files), `firebase/firestore.rules`, both secrets workflows, `public/js/`, the test stubs and rules tests, against ADR 0004 (including "Required in the build" and "Build status") and the two design reviews.

## What I ran
- `node scripts/secret-scan.mjs --all`: 196 files clean.
- `node --check` on every file in `firebase/functions/`: no errors.
- `node --test tests/unit/import.test.mjs`: 35 pass, 0 fail.
- My own probe against the in-memory stubs (no network, no email): owner-only refusals, apply with switches off, closed held job after 100 days, plus-tag after a removal, repeated removal.
- Not run: the full unit suite, rules emulator tests, e2e (QA and CI cover these). I did not check Resend, DNS or Secret Manager.

## What holds up
- **Owner only.** `createImport`, `resendImportEmail`, `listImports`, `revokeImport` and `markImportBounced` refused a member, an unverified owner address and an anonymous caller. `createImport` also refuses a blocked or deleted account.
- **Switches.** All three default to false, in code and in every env file, and a unit test enforces it. `create` and `resend` check them on the server. Placeholder or short secrets are refused, and the recipient is limited to `OWNER_EMAILS` unless `IMPORT_EMAIL_ANYONE` is true.
- **Rules.** The six new collections are server only. Clients still cannot set `unclaimed`, `addedByOwner` or `refundDueAt`, or reopen a post. Held rows are readable by the applicant (or inviter) only; `getFileUrl` and `setApplicationStatus` deny the owner account.
- **Remove endpoint.** Shape checked before any read, one generic error, constant-time compare, per-token expiry. It cannot touch a claimed post.
- **Token.** HMAC-SHA256 over post id and a 24-byte random nonce, domain separated from the address hash. Only the token hash is kept after an accepted send. Preview returns no applications.
- **Email.** Strict allow pattern, one recipient, fixed subject and body, no post text inserted. Limits (90 a day, 1 a day and 3 in 30 days per address, 3 resends) are taken in a transaction.
- **Refunds.** Credit return reads the application, user and ledger row `unclaimed_<id>` in one transaction and also sets `refunded`, so retries and parallel removals pay once. (Parallel calls double counted only in the stub, which has no transaction isolation. `tx.set` after the read is equivalent to the designed `create`.)
- N1, N3, N5 and N6 are met. N2 and N4 belong to claim, not built.
- Account deletion removes pending and unclaimed imports first and needs no new secret.
- All user text on the new screens and server pages is escaped. No new dependency.

## Findings

### High
None.

### Medium (can wait: switches are off everywhere and tested off; must be closed before production enable)

1. **A paid application to an added job can be neither delivered nor returned unless someone removes the post.** (`index.js` `applyToJob`, `imports.js` `dropHeldApplication`.) Claim and the 10-day return are not built. If the post expires, is closed from the owner account or is hidden by reports, the credit stays spent and the resume is held until the 90-day purge, for nobody. Probe: closed post, 100 days on, credit not returned and `refunded: false`. Turning the switches off does not stop applications to posts already live (probe: accepted and charged). The apply screen and terms say "until they confirm", and there is no way to confirm. Held invitations are likewise never delivered. The only production control is procedure (ADR "Build status", RUNBOOK) plus the env test.
   Fix before any production enable: build claim and the 10-day pass (as designed). If the switches must go on sooner, refuse `applyToJob` on `unclaimed` jobs in the server. On staging, remove test posts rather than closing them.

### Low

2. **A stop request is bypassed by a plus tag outside Gmail.** `claimEmail` strips `+tag` for Gmail only, so after "Remove this post" for `name@outlook.com`, `name+2@outlook.com` was emailed (probe). This also loosens the per-address limit. Only the owner can do it, within 90 a day. Fix: for suppression and limits (not claim), strip `+tag` for every domain. Change before the first real send, since stored hashes depend on it.
3. **The secrets workflows can overwrite a real `IMPORT_HASH_KEY` with the placeholder** when the GitHub secret is empty. It fails safe (publish refused), but a different value set afterwards would orphan every stop record. Fix: write the placeholder only if the Firebase secret does not exist yet. Keep a copy of the real value in a password manager.
4. **An unclaimed post outlives its records.** `tend` deletes `imports` and `importConsents` at 12 months but leaves the `jobs` or `talent` document with the person's name and details, after which the Added posts list cannot remove it. Fix: remove or scrub the unclaimed post before deleting the records.
5. **The Added posts list shows only the newest 100** (`list`). An older live post cannot be removed from the screen, which the RUNBOOK relies on for takedown requests and account deletion by hand. Fix: page the list, or list live and pending first.
6. **RUNBOOK step 3 conflicts with the env test.** Setting staging switches to true fails `R26 every switch is off by default`. Decide how staging is enabled without weakening the production assertion.

Known gaps unchanged: the 50 jobs a day count is read outside the transaction; the post screen lets some link forms through.

## Verdict scope
Safe to merge and deploy with all three switches false. This does not approve turning `OWNER_IMPORT_ENABLED` on in production: that needs finding 1 closed (and 2 decided) with a new security record.

Verdict: PASS
