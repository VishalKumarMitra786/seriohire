# R23 home page totals cards: security review

Branch `feat/r23-stat-cards`, commit db0e2de, `git diff origin/main...HEAD`. Scope: `firebase/functions/index.js` and `stats.js`, `firebase/firestore.rules` (unchanged, re-read), `public/js` (stats cards, stores, app, home), `public/index.html`, the rules and unit tests, and the R23 docs changes.

## What I ran
- `npm run scan`: 184 files clean.
- `npm run check`: passed.
- `npm test` in the worktree (Node 20.12.2, CRLF checkout): 253 of 257 passed, 4 failed.
- `npm test` on an LF export of the same commit: 256 of 257 passed. The one failure, `R5 detected currency is a known code` (`navigator is not defined`), is in a test of Node's globals under Node 20; CI uses Node 22. The other three failures did not recur with LF endings.
- Not run: `npm run test:rules` (no Java found on PATH), `npm run test:e2e`, anything against a live project. The new rules test was read, not executed; CI must show it green.

## Checked
- Counters and flag cannot be written by a browser: `stats/public` allows `get` only; `statsMeta` is closed; `users/{uid}` create is limited to `name, role, credits, currency`, update to `name, currency`, and there is no delete rule. So `applicantCounted` cannot be set, cleared or dropped by overwriting the record.
- The request cannot influence the count: `applyToJob` takes the flag from the user record read in the transaction, and the increment is a fixed 1. Request fields named `applicantCounted` or `applicants` are ignored.
- Credit logic is unchanged: the only change in `applyToJob` is one call after `spendCredit` and the application write. It does no read, runs in the same transaction, and a refused application (no credits, closed job, own job, duplicate, blocked or deleted account) aborts before it.
- Exactly once: flag read and set in one transaction for both the live path and the backfill, so retries, parallel applications and a backfill running during live use cannot count a person twice. `deleteMyData` writes the user record with `merge`, so the flag survives.
- Backfill: still signed-in plus verified owner email, dry run by default and writes nothing, `maxInstances: 1`. Safe to re-run; an interrupted run resumes. The applicant ID comes from server-written application records. Missing user records are skipped and not created. The log and response hold counts only.
- Public data: the one public document gains a total (`applicants`). No IDs, names or per-job figures. The flag is readable only by its own user.
- Browser output: card HTML is built from fixed strings and numbers validated as non-negative safe integers (also after the sessionStorage cache), so there is no injection path. No new origin, dependency or CSP change.

## Findings
High: none.
Medium: none.

Low (accepted, no change required for this release):
1. `firebase/functions/index.js` (`applyToJob`): the count is of accounts, so one person with several verified identities can add more than 1. Each needs a successful application, paid by a credit (or a free welcome or invited one). R23 describes the figure as accounts and the daily welcome cap limits farming.
2. `public/js/stats-cards.js`: with very small totals, a visitor watching the page can tell that someone has just applied for the first time. It does not identify who.
3. `public/js/legal.js`: the privacy text does not mention the public totals or the flag kept on a deleted account record. Neither holds personal content; a one-line mention at the next legal edit would be tidy.

Verdict: PASS
