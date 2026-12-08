# R26 owner import: second security review of the design

Reviewed: branch `docs/r26-owner-import-design` at `17b38e8`: the revised `adr/0004-owner-import.md` and the R26, ROADMAP, ARCHITECTURE and COST-MODEL changes, against the first review (`r26-design-security.md`). No R26 code exists. Checked against `firebase/functions/` (`index.js`, `lifecycle.js`, `history.js`, `talent.js`, `identity.js`, `stats.js`), both rules files and the apply upload in `public/js/store-firebase.js`.

## What I ran
Read the files above. Documents only, so no test suites. Did not re-check DNS, Resend or Google terms.

## Earlier High and Medium findings

| # | State | Note |
|---|---|---|
| 1 High, wrong address | Closed | Nothing moves without "This is mine"; "Not mine"; typo warning and confirmation; applicant told the identity is unchecked. A stranger who claims falsely is a stated, accepted residual risk |
| 2 High, remove tools on claimed posts | Closed | Every removal path and resend requires pending or unclaimed in a transaction; claim downgrades tokens to stop-only. See N1 for the one write that still lacks a status check |
| 3 invite from unclaimed job | Closed | Refused inside the transaction, which already reads the job |
| 4 interrupted claim, refund after claim | Closed | `claimedBy`, `movePending`; refund reads the post; ledger `create`. See N3, N4 |
| 5 existing members missed | Closed | Check on every app load, any sign-in method |
| 6 live without notice | Closed | Hidden until the provider accepts. See N1 |
| 7 email limits | Closed | See N5 |
| 8 email injection | Closed | No free text, fixed subjects, tracking off. See N6 |
| 9 AI consent | Closed | Server-required, recorded, 50 a day, `aiUsed` derived |
| 10 consent record | Closed | |
| 11 held resumes | Closed | Deleted at 10 or 11 days; the client uploads a new file per application |

Findings 12 to 16 are also answered in the design.

## New findings
None is High. Fix N1 in the ADR and R26 before PR 1 starts, or in PR 1 with a test. N2 to N6 go into the named PR, each with a test.

**N1 (Medium, PR 1). Opening a post has no status check.** Section 1 says that when the provider accepts the email, one transaction sets `open: true`. It does not require the import to still be `pending`. The recipient or owner can remove the post between the send and that transaction, which would then reopen a removed job. A resend could likewise reopen an unclaimed job that reports had hidden.
Change: that transaction requires `status: 'pending'` and no suppression, and is the only place that sets `open: true`. A resend on an `unclaimed` post never touches `open`. Removal sets `open: false` in the same transaction that sets `removing`.

**N2 (Low, PR 3). The 90-day claim window is not enforced.** The stored address is deleted at 90 days, but `emailHash` and `status: 'unclaimed'` remain until the 12-month deletion, so `claimImport` would still work, including for a later holder of a reassigned address.
Change: `listMyImports` and `claimImport` refuse after 90 days (or housekeeping sets an ended status).

**N3 (Low, PR 4). An application is marked expired too late.** Section 5 marks it after the file delete. A claim in that gap, or after a failed delete of a free application, would move a row past its 10 days to the claimant.
Change: mark expired in the same transaction that checks the post (and refunds); delete the file after. The claim move skips expired rows.

**N4 (Low, PR 3). Claimant deletes the account while `movePending` is set.** The daily task would move held resumes to a deleted account.
Change: the move checks the claimant is still active; otherwise refund and delete the held rows as in removal.

**N5 (Low, PR 1). Do resends count in the per-address limit?** If not, one address can get up to 12 live notices in 30 days, back to back.
Change: count every live-notice send per address, or require a minimum gap between resends.

**N6 (Low, PR 1). Address rule is a deny list.** It lets through `;`, `:`, parentheses and a second `@`.
Change: use a strict allow pattern with exactly one `@`, and pass the recipient as a single-item list.

## Still outside this review
The legal questions in the ADR, and whether Resend honours the idempotency key (the ADR leaves that to the developer).

Verdict: PASS WITH FIXES
