# R28 updates (counts, daily email, account menu): QA review

Branch `feat/r28-notifications`, commit `c8495ab` (`origin/main` with R27 merged), ADR 0006. 9 December 2026. Windows, Node 20.12.2.

## What I ran
- `npm run scan`: clean (216 files). `npm run check`: no errors.
- `npm test` on an LF copy of the commit: 336 tests, 335 pass; the one failure is the known Node 20 `navigator` limit (R5 currency).
- Full e2e, mobile and desktop, from that LF copy with `/tmp` redirected: 298 passed, 20 skipped, 0 failed. This includes the new `account-menu` and `updates` specs and every existing spec that signs out.
- Extra probe: the header at 390, 320, 320 with 200% text and 1280, with a very long name; screenshots of the open menu; the axe rule `label-content-name-mismatch` (not part of the default set).
- Read the functions, rules, stores and UI code, and the RUNBOOK, ADR and cost text.
- Not run: rules tests (no Java; CI must run the new notices, `emailQueue`, `mailBudget` and `emailOff` cases), a real send, the real scheduler.

## Acceptance
| Criterion | Result |
|---|---|
| Counts: menu, quick links and Invitations heading; clears on opening; zero shows nothing; one application changed twice counts once | Met (unit and e2e) |
| Cheap and safe: one document, at most once a minute, no listener, own document only | Met in code; rules test needs CI |
| Email off by default; owners only unless `UPDATE_EMAIL_ANYONE` | Met: false in all three env files and in code; a unit test checks it; with the switch off nothing is queued and the daily run reads nothing |
| One a day; opened or older than 3 days not sent | Met (unit) |
| Safe text: fixed subject and lines; links from `SITE_URL` only | Met (unit checks no names, titles or notes) |
| Who: unverified, disabled, deleted, blocked, stopped or R26-suppressed gets nothing | Met (unit) |
| Stop link: opening changes nothing, button does; wrong link gets one message; works with switch off; signed in at `#/emails` | Met (unit and e2e, signed out) |
| Held posts: nobody counted or emailed, including the adder | Met (unit, demo store, server code) |
| Free plan: 95 a day and 2,900 in 31 days; updates 60 and 2,000 | Met: shared `mailBudget`, rolling 31 days, last slot goes to one person, R26 sends take from the same budget (unit) |
| No real mail in tests | Met: `fetch` is replaced and only the fake provider URL is accepted; the demo mailer writes to `db.outbox` |
| Account menu: initials button, items, Enter, Space and Escape, 320px at 200%, light and dark, zero axe | Met except the accessible name, see Medium 1 |
| Privacy text and generated pages | Updated; the legal sync test passes |

## Account menu and header
- Keyboard: Enter and Space toggle, Escape returns focus to the button when focus was inside, Tab away or an outside click closes it, Menu and account are exclusive, choosing an item closes it. All covered by passing tests.
- Axe AAA, light and dark, closed and open at 320, 390, 1280 and 320 at 200% text: zero violations, no sideways scroll, the list stays on screen.
- 390px: brand, credits, Menu and the 44px initials button fit one row (58px high, no overflow). At 320px the header wraps to two rows; at 200% text it wraps without overflow.
- Sign out is covered: the helper `signOut` now opens the account menu, and the keyboard-only test, the mobile-nav test, `flow`, `signin-extra`, `stats` and `account-menu` all sign out through it. The keyboard-only test passes.

## Findings
High: none.

Medium
1. The account button's accessible name does not contain its visible text (`public/js/app.js`, `renderAccount`). The button shows "BM" but is named "Account menu for <name>". WCAG 2.5.3 (Label in Name, Level A): a person using voice control who says "click BM" gets nothing. Axe's `label-content-name-mismatch` rule flags it; the default rule set does not, which is why the suite is green. Fix: start the name with the visible letters, for example `${initials}, account menu for ${name}`, and update the one unit test and the `account-menu` e2e assertion that pin the old text.

Low
1. On desktop (1280px) the round button sits left of the nav links, but its list opens at the far right edge, under "2 credits", so the list looks detached from its button. Anchor the list under the button, or move the button to the right end. Tab order puts the button before "Jobs".
2. Clearing a count is a plain write of 0 from the browser, so an application that arrives between the read and the clear is lost from the count (the application itself is untouched). Acceptable for a convenience count; note it in the ADR.
3. If the send call throws instead of returning a result, that person's queue entry is already cleared and the day marked, so the update is dropped. `resendSend` catches its own errors, so this needs an unexpected failure.
4. RUNBOOK step 3 for staging tells the operator to change a unit-test expectation in the same PR; fine, but add it to the checklist for production too.

## Follow-up (same day): fixes in `fc41554`
This section replaces the earlier verdict.

### What I ran
- `npm run scan`: clean (218 files). `npm run check`: no errors.
- `npm test` on an LF copy: 336 tests, 335 pass; the one failure is the known Node 20 limit.
- e2e on the specs the fix touches (`account-menu`, `updates`, `mobile-nav`, `errors` including the keyboard-only test, `home`), both projects: 103 passed, 1 failed (see Low 5). Not run again: the other specs, which the commit does not touch (the full suite passed 298 of 298 at `c8495ab`). Rules tests: still CI only.

### Findings
- Medium 1, closed. The button's name is now "BM, account menu for <name>", so it starts with the visible letters. The axe rule `label-content-name-mismatch` is switched on in the `account-menu` spec and passes at 320, 390, desktop and 320 at 200% text, light and dark.
- Low 1, closed. On desktop the list is anchored under its button (`.acct` is the positioning box, left edge aligned); a test checks the list sits within 4px of the button's left edge and just under it. The list stays on screen at every width tested.
- Low 4, closed. RUNBOOK now has the production checklist (keys set, test expectation changed in the same PR).
- Low 2 and Low 3 stay as noted; they do not block.
- Low 5, new, not a product defect: the `account-menu` test "Email notifications and Credits open their screens ... Sign out works by keyboard" failed in 2 of about 230 runs at `fc41554` (opened and failed to find Sign out; the button stayed visible), and 0 of about 220 runs at `c8495ab`. I could not reproduce it with tracing on or in 330 further runs, so I cannot tie it to the fix. Likely cause: the test presses keys as soon as the address shows `#/wallet`, and the page draw that follows redraws the header, which closes an open account menu (`renderAccount` resets it on every draw). Fix in the test: wait for the `Credits` heading before opening the menu.

No High or Medium findings remain.

## Follow-up at 28ae8fb
Under 30rem the word "credits" is visually hidden in the header pill (text kept for screen readers) so the header stays on one row.

- Ran: unit tests 335 of 336 (the known Node 20 limit). e2e for `mobile-nav`, `account-menu`, `updates`, `home`, `flow`, `errors`, `stats` and `signin-extra`, both projects: 156 passed, 0 failed, 18 skipped. A probe measured the header at 390, 360 and 320px with the default font, Courier New and Verdana, with 1, 2 and 100 credits.
- Accessible name: unchanged, "2 credits" (or "1 credit", "100 credits"). The visible digits are inside the name, so label-in-name still holds. The desktop nav pill still shows the full words.
- Touch target: 44px high and 44 to 52px wide in every case.
- Header height: one row (58px) at 390 in every font and credit count, and at 360 in the default and Courier New fonts. At 360 with Verdana (a very wide font) and at 320 in every font the header wraps to two rows (110px) with no sideways scroll. Two rows at 320 is within the stated limit, not a defect.
- No regressions found.

Verdict: PASS
