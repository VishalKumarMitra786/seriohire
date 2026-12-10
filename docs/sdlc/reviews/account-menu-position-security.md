# Security review: account menu position (fix/account-menu-position)

Reviewer: security-reviewer. Commit reviewed: 604a68c against origin/main 2aad51d.

Verdict: PASS

## Scope
Six files: `public/js/app.js` (5 added lines), `public/css/styles.css`, `public/index.html` (whitespace only), two test files, `docs/design/DESIGN-SYSTEM.md`. No functions, rules, auth or payment code.

## Findings
- Injection: the new code is `placeAcct()`, which only calls `siteNav.after(acctBox)` or `menuBtn.after(acctBox)` on existing nodes. No `innerHTML`, no string built from user data. Initials and name rendering is untouched (`textContent` and `setAttribute`).
- Network and storage: none added (no fetch, localStorage, sessionStorage, cookie or new script or URL).
- Sign out: `#out` lives in the account menu, which is moved but not recreated. The `#out` click handler is still bound by `renderNav` as before, and the node keeps its id. The e2e account-menu tests cover it.
- Handler duplication: `wideHdr.addEventListener('change', placeAcct)` is registered once at module load. `placeAcct` adds no listeners and is idempotent (checks `previousElementSibling` first). Resizing across the breakpoint moves the node only.
- Accessibility side effect: DOM order now equals visual order, which is an improvement for keyboard users.

## Checks run
- `npm run scan`: 218 files clean.
- `npm run check`: no errors.
- `mobile-nav.test.mjs`: 7 of 8 pass. The one failure (R21 CSS) matches `\n` literally and fails on this CRLF checkout (`core.autocrlf=true`). That test and the CSS it checks are not changed by this branch. CI on LF is the authority.

## Residual risk
None of note.
