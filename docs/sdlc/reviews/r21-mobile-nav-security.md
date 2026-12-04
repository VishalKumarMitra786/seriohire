# Security review: compact mobile header (R21, branch feat/r21-mobile-nav)

Scope: `git diff main...HEAD` for public/index.html, public/css/styles.css, public/js/app.js, public/js/home.js (R20, carried on this branch), tests, docs. No functions, rules, firebase.json or store changes.

Checks run: `node scripts/secret-scan.mjs --all` (109 files clean); `npm test` (140 pass, 0 fail).

## Findings
- HIGH: none.
- MEDIUM: none.
- LOW-1 public/js/app.js `renderHdrCredits` and the nav credit pill interpolate `u.credits` raw. The value is a server-owned number, so not exploitable, but coerce for defence in depth: `const n = Number(u.credits) || 0` (as home.js already does).
- LOW-2 (pre-existing) `j.id` is used unescaped in data-report and apply hrefs. Use `esc(j.id)`.
- LOW-3 (hygiene) Commit 61b1b16 added a `node_modules` symlink (target is a local absolute path, no secret) and d2660d3 removed it. HEAD does not track it (`git ls-files | grep node_modules` is empty; it is untracked only). Squash-merge drops it from main history. Confirm squash, and add `node_modules` to .gitignore if absent.

## Checks
- Escaping: the name goes through `esc()` in the title attribute and the avatar initial. Credits are numeric. Currency options come from the fixed `ALL_CURRENCIES` list. No new user text reaches innerHTML.
- No new URL building or redirects. Menu code only toggles aria-expanded. All hrefs are static hash routes.
- IDs: `hdr-credits`, `menu-btn` and `site-nav` each appear once in index.html. `vc` and `out` are still rendered once per renderNav, which replaces the list.
- CSP: the inline `style` on the select moved to the `.vc` class. This is compatible with the policy, and style-src already allows inline. No inline scripts added. The only inline style left is the pre-existing noscript one.
- Data and server behaviour: no new reads or endpoints. Sign-out (`store.signOut`) and currency change (client display setting) are unchanged server-wise. The currency change now refocuses the select after render.
- Secrets: none.

Verdict: PASS
