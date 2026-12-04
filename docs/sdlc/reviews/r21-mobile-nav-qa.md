# R21 compact mobile header: QA review

Branch feat/r21-mobile-nav. Reviewer: qa-engineer. Date: 2026-12-04.

## Runs
- `npm run check`: pass. `npm test`: 140/140 pass. `NO_PROXY=localhost,127.0.0.1 npm run test:e2e`: 108 pass, 2 fail (flaky test, see F1). After the test fix, mobile-nav.spec.mjs passed 96/96 (3 repeats, both projects).
- `git ls-files | grep node_modules`: nothing tracked (node_modules is untracked on disk; make sure .gitignore covers it before `git add -A`).

## Measured (Chromium, real layout)
Header height, signed in: 320=110px, 390=58, 768=58, 1024=58, 1247=58, 1248=62 (sticky), 1280=62. Signed out: 58 at 320/390/768/1024, 62 at 1280. Requirement limits (64 at 390, 120 at 320): met. No horizontal scroll at 320 or 390, menu open or closed. Panel open at 320 and the 640px/320px viewports used to emulate 200%/400% zoom: no sideways scroll.
Targets with menu open at 320: brand 44, Menu 44x79, links 48, currency select 45. All >= 44px.

## Deviation: 78rem instead of 48rem (accepted)
Claim verified. Forcing the signed-in nav inline (Menu hidden) gives 173px at 768 and 1024, 124px at 1200. That is about the developer's 160px and is far taller than any safe sticky header or scroll-padding. At 1248 and above the header is one row (62px) and `scroll-padding-top:7.5rem` (120px) exceeds it. Tablets and 1024px laptops get the Menu button: a reasonable trade, and every link stays reachable. Requirement text and design doc were updated to 78rem in the same diff. Note for design: `docs/design/mobile-nav.md` should say the 48rem value was superseded (not blocking).

## Behaviour checked
- Menu: aria-expanded false/true, aria-controls=site-nav, label constant; click, Enter, Space toggle. Escape closes, focus returns to Menu only if focus was inside (verified focus stays in main otherwise); no-op when closed.
- Link click or Sign out closes and focuses Menu (also for the current page). Hashchange closes. Resize to >=78rem closes (event is asynchronous, see F1) and the panel shows closed on return.
- One credit pill exposed at a time (nav copy display:none under 78rem, header copy hidden from 78rem); header pill links to the wallet and has aria-current on the wallet.
- Currency select in panel: changing keeps panel open and focus on the select. Sign out from panel works.
- Tab order narrow: skip link, brand, credits, Menu, then panel links only when open. Closed panel is display:none, so not reachable.
- Desktop (1280): no Menu button; tabbing a long page never leaves a focused item under the sticky header.
- Reduced motion and forced colors: Menu button has a 2px border, panel links are present, no overflow; global reduced-motion rule applies. Focus ring is the global `:focus-visible` outline (3px).
- axe with AAA, light and dark, signed in and out, at 320/390/1280, menu closed and open: zero violations on the home page. Existing suites cover the other pages; regressions (wallet, post, apply, talent, sign-in, legal, skip link) all pass in the full e2e run.

## Findings
- F1 (test only, fixed by QA): `hashchange closes; resize up resets...` read aria-expanded immediately after resize; matchMedia change fires a tick later (0ms still true, false by 100ms). Fixed with a polling assertion in tests/e2e/mobile-nav.spec.mjs. Not a product bug.
- F2 (non-blocking): new axe-at-320/390 runs only cover the home page. Other pages are checked at the default viewport by existing specs. Suggest adding a loop over pages at 320 in a follow-up; header markup is shared, so risk is low.
- F3 (non-blocking): from 78rem to about 80rem the one-row header has little spare width; a 5 digit credit count or long locale text could wrap and exceed the 120px scroll-padding only in an extreme case (two rows is about 124px). Watch, no action now.
- F4 (non-blocking): the diff also carries R20 copy and home changes ("Sign in", "My applications", "Buy credits"); tests were updated accordingly and pass.

## Blocking list
None.

Verdict: PASS
