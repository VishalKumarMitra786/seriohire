# R27 monthly spend pause: QA review

Branch `feat/r27-spend-pause`, commit `bff5c23`, against `origin/main` (ADR 0005). 9 December 2026. Windows, Node 20.12.2.

## What I ran
- `npm run scan`: clean (202 files). `npm run check`: no errors.
- `npm test` on an LF copy of the commit: 308 tests, 307 pass, 1 fail ("R5 detected currency is a known code", `navigator` missing in Node 20). In the CRLF worktree 4 more fail; all 4 pass on the LF copy. All 16 R27 unit tests pass.
- Full e2e, mobile and desktop, from a copy of the specs with `/tmp` redirected: 264 passed, 20 skipped, 0 failed. This includes `spend-pause.spec.mjs` and the keyboard-only test.
- Extra browser checks of the paused home, search results, wallet, Post job and the mobile menu.
- Keyboard flake: repeated runs on this branch and on `origin/main`, serial, CPU-throttled and parallel.
- Not run: rules tests (no Java; CI must run the new one), a real budget message or Pub/Sub trigger, any deploy.

## Acceptance
| Criterion | Result |
|---|---|
| Pause, resume, robust messages, owner control | Met (unit tests, code read) |
| Enforced on the server | Met: the seven named callables refuse before any write; no Gemini call from search or job embedding; the web search falls back to keywords |
| Still works | Met: webhook, refunds, disputes, deletion, removal and closing are not gated |
| No effect when not paused | Met: unit and full e2e pass |
| Privacy | Rules read as correct; rules test not run here |
| Message and accessibility | **Not fully met**, see Medium 1. Axe AAA light and dark and 320px at 200% text pass on the tested screens |

## Findings
High: none.

Medium
1. Paid actions are still offered while paused (`public/js/app.js`, job cards in the `/` view, and `public/js/home.js` `welcomeHtml`).
   - State: signed in, site paused, one open job.
   - Home (`#/`) shows the note, but each job card still has "Apply", and the panel still has "Post job", "Post skills" and "Buy credits".
   - Search results (`#/?q=cook`) show "Apply" and no paused note at all.
   - Expected (R27 "Message and accessibility", and the DESIGN-SYSTEM line): the screen says "Paused for now" and shows no paid action. `#/my` already hides its Apply link.
   - Fix: when paused, leave out the card "Apply" links and show the note on filtered results too. Leave out the home action buttons that lead only to a paused screen, or write into the criterion and design system that these navigation buttons stay. Add the Apply link and `#/?q=` to `spend-pause.spec.mjs`; its `PAID` selector misses them today.

Low
1. Keyboard flake "not reachable by keyboard: #out": an older focus bug, **not introduced or made worse by this change**.
   - Reproduced once on `origin/main` with an event trace. The Post job submit handler sets `location.hash` and also calls `render()` (`app.js` line 406 here, 399 on main), so the page renders twice. The second render came about 50 ms after the first, after focus had reached Menu: it closed the menu and moved focus to the heading, so Enter landed on the heading and `#out` stayed hidden.
   - The branch has the same double render (seen in its trace). The change does not touch the menu, header, focus code or `#/myjobs`. `/post` is now async, which in the demo adds only a microtask.
   - It did not fail in my branch runs; it is rare on both, so run counts do not compare rates.
   - Fix, in its own small PR: call `render()` only when the hash does not change (same pattern at lines 100, 354, 380 and 453).
2. A failed or slow flag read is not cached, so each affected screen waits up to 2 seconds again on a bad connection (`store-firebase.js` `sitePaused`).
3. The budget is connected to the production topic only, so staging never pauses by itself (its cost still counts towards the limit). Say so in the RUNBOOK.

## Follow-up (same day): re-review of `228dc53` and `092139e`, with `origin/main` merged (head `4638312`)
Both fixes are in. This section replaces the earlier verdict.

### What I ran
- `npm run scan` (in the worktree): clean, 205 files. `npm run check`: no errors.
- `npm test` on an LF copy of `4638312`: 308 tests, 307 pass; the one failure is the Node 20 `navigator` limit as before.
- Full e2e, mobile and desktop, from the same LF copy with `/tmp` redirected: 268 passed, 20 skipped, 0 failed.
- Repeats under parallel load: the keyboard-only test 80 of 80 passed on mobile; `render-once` and `spend-pause` specs 3 times each, 48 of 48 passed. Not run: rules tests (no Java; CI must run them).

### Findings
- Medium 1, closed. While paused, the signed-in home and search results no longer show "Apply", "Post job", "Post skills" or "Buy credits". Search results now show the note, and the result count carries `aria-describedby`. The empty list does not suggest posting. "Find people" and the quick links stay, and the DESIGN-SYSTEM line says so. The e2e test now checks Apply links, the three buttons and `#/?q=`. Not-paused screens are checked unchanged. Axe AAA light and dark and 320px at 200% text still pass.
- Low 1 (double render), closed. `go()` draws once: a new address draws through `hashchange`, the same address draws directly. No `location.hash = ...; render()` pair remains in `public/js`. The new `render-once.spec.mjs` counts page draws for sign in, post, apply, sign out and sign out on the home address. The earlier trace failure no longer shows.
- Low 2 (a failed flag read is not cached) and Low 3 (staging not auto-paused, RUNBOOK) are unchanged. They do not block.
- No new problems found in the merge.

No High or Medium findings remain.

Verdict: PASS
