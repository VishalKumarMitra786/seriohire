# Security review: signed-in home (R20, branch feat/r20-signed-in-home)

Scope: `git diff main...HEAD` for public/js/app.js, public/js/home.js, CSS, tests, docs. No functions, rules, firebase.json, or store changes.

Checks run: `node scripts/secret-scan.mjs --all` (103 files clean); `npm test` (133 pass, 0 fail). Re-run after the home.js delta (aria-describedby="bal", id="bal", Number coercion).

## Findings
- HIGH: none.
- MEDIUM: none.
- LOW-1 (defence in depth) CLOSED: welcomeHtml now uses `n = Number(u.credits) || 0` for display and logic.
- LOW-2 (pre-existing, not introduced) public/js/app.js: `j.id` is used unescaped in data-report and apply hrefs. IDs are server-generated. Consider `esc(j.id)`.

## Checklist
- HTML interpolation: name goes through `esc(greeting(u.name))`. Email is not rendered. Job title, location, package and description go through `esc`. aria-labels use `esc(j.title)`. Search terms appear only in input values via `esc`. The "Clear search" link and empty-results copy are static strings with no user data.
- esc() escapes & < > " ', which is safe for attribute context.
- Injection and redirect: the hash is only read via URLSearchParams and then escaped. The filter submit sets `location.hash` to a same-origin `#/?q=...` value built with encodeURIComponent. No open redirect. `#open-jobs` is a handled in-page click with preventDefault, not a route.
- No new data reads, endpoints, or network calls. home.js is pure markup. The job list and session were already loaded.
- Balance: shown from `store.session()` (server profile). The client cannot raise it beyond what the server returns. The Firestore rules are not touched by this PR.
- Secrets: none.
- CSP (firebase.json, unchanged): script-src 'self'. home.js is a same-origin module. No inline scripts or handlers added. Styles are in styles.css, and the inline style attribute was removed from the search button.
- Credits, payments, auth behaviour: unchanged. Only copy changes ("Buy credits", "Sign in").

- Re-check of delta: `id="bal"` is unique in public/ (one occurrence, rendered once; the welcome panel shows only when signed in on the unfiltered home). `aria-describedby="bal"` is a static literal. No new interpolation; the balance is a coerced number and the name still goes through `esc`.

Verdict: PASS
