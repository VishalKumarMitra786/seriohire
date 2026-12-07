# QA review 2: R22 legal and business fields (branch feat/r22-legal, uncommitted)

Reviewer: qa-engineer (did not build the change). Date: 7 December 2026.

Verdict: PASS

Scope: filling the `[TO CONFIRM]` fields with owner-supplied values. This does the verification listed as missing in `r22-legal-qa.md`. It does not close R22: the privacy and terms mismatches in that record are deferred follow-ups and are still needed before production launch.

Environment: Windows, Node 20.12.2 (CI uses 22), Playwright Chromium, a local static server in place of `python3 -m http.server`. CI was not run; green `test` and `pr-gate` are still required before merge.

## Diff
`git diff` and `git status`: modified `public/js/legal.js`, `public/contact.html`, `public/privacy.html`, `public/refunds.html`, `public/terms.html` and `tests/unit/legal.test.mjs`. Untracked: review records only. The changes are the filled fields, the updated date, one header comment and the matching tests. I did not check the values against an owner source.

## Results
| Check | Result |
|---|---|
| `npm test`, working tree | 208 tests, 205 pass, 3 fail (unrelated, below) |
| `npm run check`, `npm run scan` | pass |
| `legal.spec.mjs`, mobile and desktop | 18 of 18 pass |
| `npm run test:e2e`, full | 206 pass, 9 fail, 15 skipped |
| Re-run of `errors`, `flow`, `stats` specs with temp path redirected | 46 pass, 14 skipped, 0 fail |
| axe: 4 static pages and 4 hash routes at 320, 390 and 1280px, light and dark; A and AA tags plus `color-contrast-enhanced` | 48 runs, 0 violations; the AAA rule ran with passes in all 48 |
| `[TO CONFIRM]` in rendered text of those routes | none |
| Contact at 320px, static and hash route | no horizontal scroll (screenshot of static page checked) |
| Contact at 200% zoom of 1280px (640 CSS px) | no horizontal scroll |
| All 8 routes at 1280px with 200% root text size | no horizontal scroll |

Zoom was emulated with the equivalent CSS viewport, and text size with a root font-size override.

Keyboard: no new controls. Footer links are reachable by Tab on the static and hash Contact pages.

## Unit and e2e failures are not caused by this change
Compared with clean `git archive` copies of HEAD in the scratchpad.

- HEAD with CRLF (this machine's `core.autocrlf=true`): 207 tests, 4 fail: currency, static pages in sync, mobile-nav CSS, passkey env template.
- HEAD with LF: 207 tests, 1 fail: currency.
- This change laid over the LF copy: 208 tests, 207 pass, only currency fails.
- Currency fails with `navigator is not defined` on Node 20. With a `navigator` stub, all 208 pass.
- Mobile-nav and passkey fail only because of CRLF line endings.
- All 9 e2e failures were `ENOENT` writing to `C:\tmp`, which does not exist here. They pass with the path redirected (scratchpad copy only).

## Findings (not blocking)
1. Low. The support email is one unbroken word. At narrower than required widths it causes sideways scroll on Contact: 195 CSS px (a 390px phone at 200% zoom) by 94px; 320px with 200% text size by 258px. WCAG 2.2 reflow (320 CSS px) and the 200% checks above are met. Suggested fix: `overflow-wrap: anywhere` on page paragraphs.
2. Low, predates this change. At those same narrow settings some headings on Terms and Refunds also overflow.
3. Test gap, predates this change. `legal.spec.mjs` has no AAA contrast rule and no 320px reflow assertion; both were checked here by a one-off script.
4. Test gap. Only the refund wording and the absence of markers are asserted; the other filled values are not.
5. Predates this change. On a CRLF checkout the "static pages are in sync" test fails; a `.gitattributes` with LF would fix this and two of the other local failures.
