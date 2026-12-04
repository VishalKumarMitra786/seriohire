# QA review: lone card full width (R1), branch fix/lone-card-width @ b31014c

Diff: one line, `.cards>.card:only-child{grid-column:1/-1}` in public/css/styles.css. No production JS or HTML changed.

Run: `npm run check` OK; `npm test` 125/125; `NO_PROXY=localhost,127.0.0.1 npm run test:e2e` 58/58 (mobile 390 + desktop 1200, axe incl. AAA, includes my new test).

## Findings
- Desktop (>=48rem): one job card now equals the grid width. Before the fix (observed by accident when the shared checkout was switched to main mid-run) the card measured 468px in a 2x468px grid; with the fix it matches the grid.
- Mobile 390: grid is one column, so the card was already full width; unchanged (asserted).
- 2 or more cards: `:only-child` does not match; they stay in two equal columns on desktop (asserted card < 60% of grid).
- "No jobs" paragraph: `.cards>p` rule is unchanged and still spans 1/-1 (asserted on computed grid-column). Its text keeps its own max-width, which is pre-existing.
- Other `.cards` users: only the home job list and Find people (`/talent`) use `.cards`. A lone person card also goes full width, the same layout the user asked for, so I consider that intended. My jobs, My applications and Credits do not use `.cards` (they use `section.card`/`.grid.two`), so no lone narrow card is affected.
- axe: zero violations on the one-job screen (both viewports); the existing screens' axe checks all pass.
- Keyboard and abuse cases (double submit, expired job, no credits): not touched by a CSS-only change; existing tests pass.

## Tests added
tests/e2e/errors.spec.mjs: "layout: one open job spans the full grid on desktop, 2 jobs share a row, mobile is one column".

## Notes (non-blocking)
- The working tree is shared: the branch was switched to docs/r20-signed-in-home during my run, and uncommitted changes to docs/sdlc/REQUIREMENTS.md and ROADMAP.md are not mine. I switched back and reran everything on this branch. Only my test file and this record are mine to commit.

Verdict: PASS
