# QA record: R20 signed-in home (branch feat/r20-signed-in-home)

Reviewer: qa-engineer. Scope: `git diff main...HEAD` vs R20 and `docs/design/signed-in-home.md` section 12. Demo store, mobile 390px (also 320px) and desktop 1200px, light and dark.

## Gate results
- `npm run check`: pass.
- `npm test`: 133 of 133 pass (R20 unit tests in tests/unit/home.test.mjs).
- `NO_PROXY=localhost,127.0.0.1 npm run test:e2e`: 78 of 78 pass (re-run on HEAD d04c29f), both projects. Includes axe with wcag2aaa and best-practice at signed-out, signed-in 0/1/5 credits, filtered and empty results, light and dark (zero violations). Port 4173 was free, so the suite ran this branch's code.
- Extra manual run (port 4190): axe AAA zero violations on #/talent, #/wallet, #/post, #/my, #/myjobs, #/looking, signed in, at 390, 320 and 1200px.

## Criteria map
| R20 criterion | Evidence | Result |
|---|---|---|
| Greeting and balance, singular | home.spec "signed in" (h1 "Hi, Asha", balance equals nav pill), home.test singular/plural | Pass |
| Zero-credit nudge, Buy credits primary; none at 1+ | home.spec zero credits (0 then 1), home.test | Pass |
| Three actions, quick links, hrefs | home.spec links table | Pass |
| Job list stays | same query and Apply links; flow.spec | Pass |
| Marketing visitors only | home.spec signed out and signed in | Pass |
| Session change re-render, title | sign-out re-renders to hero (checked); title "Home" signed in. Sign-in lands on #/ with the new home (hash is `#/` after sign-in; checked) | Pass |
| Filtered view | h1 "Open jobs", sr-only h2 "Results", no panel; count line at y=675 of 800 on 390px, 721 of 700 at 320px (below fold only on the shortest phone, because of the header, see note 1) | Pass with note |
| Accessibility, 44px, no h-scroll | e2e layout test; manual 390/320/1200: scrollWidth equals clientWidth; long 47-char name wraps | Pass |
| Screen reader hears greeting and balance on load | h1 aria-describedby="bal"; new e2e asserts description "0 credits", "1 credit", "7 credits" | Pass (re-test) |

## Design checklist
Pass: signed-out copy fixes (steps, "Sign in" nav, "Sign in" per card with aria-label, Browse jobs href `#open-jobs`, signin h1 "Sign in or sign up"); hero art hidden under 48rem (visible at 1200); one h1; outline h1, h2 "What do you want to do?", h2 "Open jobs", h3 titles; landmarks (nav "Your pages", search "Filter jobs"); keyboard order Buy credits, Post job, Post skills, Find people, My jobs, My applications, Credits, q, loc, go; focus moves to the count after search (also when the same query is repeated) and after no-results; Clear search link; Search button bottom-aligned at 1200 on home and #/talent, full width under 40rem, no label or inline style on it; lone card fills row; one filled button at 0 credits; "Add credits" gone; no new colours or inline styles; 320px no sideways scroll (about 200% zoom of a 640px view, 400% of 1280px).
Not done (design marked optional): "Last credit" note at 1 credit.

## Developer judgement calls
1. Filtered signed-in view hides the greeting and shows h1 "Open jobs": acceptable. R20 says the panel "may" stay; hiding it keeps results nearest the top. Accepted.
2. Added sr-only h2 "Results" in the filtered view: acceptable; keeps h1 then h2 then h3 order and names the section. Accepted.
3. `role="status"` on the zero-credit note: acceptable; harmless backup (the h1 description is what carries the balance).

## BLOCKING
None. The earlier blocker (balance not heard on load) is fixed in d04c29f: the h1 is described by the balance paragraph. I added an e2e test for it (home.spec.mjs, both projects).

## Non-blocking notes
1. The sticky header is 253px tall at 390px (300px at 320px) signed in, a third of the screen, from nav items wrapping to four rows. Pre-existing and "My applications" adds little, but it eats space and can hide focused items (WCAG 2.2 focus not obscured). Suggest the designer review a compact mobile nav or non-sticky header. Not caused by R20.
2. Signed-in "Open jobs" starts at y=931 on a 390x800 screen (design accepts this).
3. (Closed) accessible-description test added.
4. Abuse cases (double submit, expired job, no credits) are unchanged by this diff and covered by existing errors.spec and flow.spec; the "Buy credits" wording in the NO_CREDITS error link is the only change.

Verdict: PASS
