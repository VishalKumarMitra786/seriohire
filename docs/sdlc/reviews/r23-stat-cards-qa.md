# R23 Jobs and Applicants cards: QA review

Branch `feat/r23-stat-cards`, commit `db0e2de`, reviewed as `git diff origin/main...HEAD` (functions, client, demo store, CSS, tests, docs). Reviewer did not build it.

## What I ran
Windows, Node 20.12.2.

- `npm run scan`: 184 files clean. `npm run check`: passed.
- `npm test`: 257 tests, 253 passed, 4 failed (R5 detected currency, R21 CSS collapse point, R25 env templates, R22 SITE_URL). These are the known Node 20 and CRLF failures; I confirmed the R21 one asserts on a literal `\n` in the CSS. All R23 tests passed.
- `npx playwright test` (mobile and desktop, Node static server on 4173): 224 passed, 18 skipped, 8 failed. The 8 are in `errors.spec.mjs` and `flow.spec.mjs`, which write to `/tmp` (absent here and not created). I reran both files from a scratch copy with only that path changed: 32 passed.
- Browser probes (demo store, slow read): section height and the position of the next block before and after the read at 320px (100% and 200% text), 390px and 1280px (200% text); failing and never-ending reads; leaving and returning during the read; axe AAA at 320px with 200% text in light and dark, 390px dark, 1280px light, and forced colours; accessibility tree; tab order; screenshots.
- Backfill probe on the in-memory fake: 200 people with two applications each, one already flagged, jobs marker present. Dry run 199, real run 199 (total 200), rerun 0, `jobsPosted` unchanged.

Not run: `npm run test:rules` (no Java here), so the new `applicantCounted` rules test relies on CI. No emulator or staging run, so real transaction contention and backfill paging over more than 500 records were not exercised (the fake database cannot page).

## Criteria check
| Criterion | Result |
|---|---|
| Counted once per account | Met. `applicantCounted` is read and set in the `applyToJob` transaction; second, duplicate, refused and post-purge applications add nothing. Account deletion merges, so the flag stays. |
| Same transaction | Met. Writes only, after all reads, in the transaction that creates the application. |
| Browser cannot write | Met by reading the rules (user create and update key lists exclude the flag); rules test not run here. |
| Backfill dry run and rerun | Met. Dry run is the default and writes nothing; each person is guarded by the flag; the existing marker stops jobs being added again. |
| Never show 0 | Met. A zero card is hidden visually and from the accessibility tree; both zero shows the invitation; bad or failed reads show nothing. |
| Placement, one read, silent failure | Met. Home only (hero, or under the quick links), read once and only from the home view, no console error. |
| No layout shift | Met for realistic numbers (see Low 1). |
| Accessibility | Met. No axe violations, region "Site totals" with term and definition pairs, nothing focusable, no sideways scroll or clipping at 320px or 200% text. |

## Findings
High: none. Medium: none.

Low:
1. `public/css/styles.css` (`.cal dd`): a very long number wraps to a second line and moves the content below when it arrives: 12,34,56,789 at 320px (+40px), or 1,23,45,678 at 320px with 200% text (+80px). Far beyond current scale. Fix later with a smaller size for longer numbers.
2. `public/js/stats-cards.js` / `.cal.none`: when Jobs is 0 and Applicants is not, the single card sits to the right of an empty slot (at 390px it looks off-centre against the left-aligned text). Cosmetic; designer's call. This can occur only if the jobs total is 0.
3. `public/css/styles.css` (`.hero h1`, `.welcome h1` caps): with text-only enlargement to 200% on narrow screens the home headline grows less than 200% (35.2px to 51.2px at 320px, to 62.4px at 390px). Nothing is lost or clipped.
4. `docs/sdlc/TEST-PLAN.md`: says 17 tests in `stats.spec.mjs`; 18 ran. `docs/sdlc/RUNBOOK.md` step 3: a comma is missing after "`statsMeta/backfill` marker".
5. Tests: no automated case for the long-number wrap or for backfill paging.

Note, not caused by this change: `public/js` source is about 111 KB (about 110 KB on `main`) against the 100 KB line in `code-review.md`; this change adds about 1.5 KB.

Verdict: PASS
