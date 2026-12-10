# Account menu position (account button last in the desktop header): QA review

Branch `fix/account-menu-position`, commit 604a68c on origin/main 2aad51d. In scope: `public/css/styles.css`, `public/index.html`, `public/js/app.js` (`placeAcct()`), `tests/e2e/account-menu.spec.mjs`, `tests/unit/mobile-nav.test.mjs`, DESIGN-SYSTEM note, and the design record `account-menu-position-design.md`.

## What I ran
- Secret scan: 218 files clean. Unit tests on an LF copy: 336 tests, 335 pass; the single failure is the known local-environment `R5 detected currency is a known code`, in code this change does not touch.
- Full e2e on an LF copy (desktop and mobile projects, axe with the AAA contrast rule): 302 passed, 20 skipped, 0 failed, 0 flaky. This includes the account-menu, updates/news, spend-pause and mobile-nav specs, and the two new specs (desktop order and open list inside the viewport at 1280, 1024, 768; small-screen Menu then account button at 390 and 320).
- A separate measuring script on the same copy, signed in with the demo store (header height, item positions, sideways scroll, open list inside the viewport):

| Width | Header height | Result |
|---|---|---|
| 1280 light and dark | 61px | Order: brand, nav links, credits pill, account button last (right edge 1260 of 1280). Open list inside viewport. |
| 1024, 768 | 58px | One row: brand, credits, Menu, account button. List in viewport. |
| 390, 360, 320 | 58px | One row, no sideways scroll, list in viewport. Dark at 390 the same. |
| Verdana at 390 | 58px | One row. |
| Verdana at 360 | 110px | Wraps to two rows (account button drops under the brand). No sideways scroll; list in viewport. |
| Verdana at 320 | 58px | One row. |
| 200% text at 320 and 390 | 189 and 192px | Wraps to three short rows, nothing clipped, no sideways scroll, list in viewport. |

- Tab order: the new specs assert Tab goes from the last nav link to the account button at 1280 and from Menu to the account button at 390 and 320 (matching the visual order, since `placeAcct()` moves the node under 78rem). axe AAA clean on every screen the specs cover.

## Findings

### High / Medium
None.

### Low
1. Verdana at 360px wraps the header to two rows (110px). The same width and font already wrapped before this change (see the R28 follow-up record), the page does not scroll sideways, and nothing is hidden, so it is within the limit; noted for completeness.
2. 200% text wraps the header to about 190px (three rows) at 320 and 390. All controls stay visible and reachable, with no clipping or sideways scroll. Acceptable for a text-zoom case.
3. My own Tab-order probe (a script, not the shipped spec) stopped at the first Tab stop ("Buy credit", the page skip target), so the shipped specs are the evidence for the Tab order above, not my script.

Verdict: PASS
