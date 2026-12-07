# QA review: R22 PR-1 per-environment hosting config (branch feat/r22-env-config-v2)

Reviewer: qa-engineer. Scope: the PR-1 commit `670e21c` (9 files) against R22 (per-environment CSP, domain/noindex), `docs/sdlc/PRODUCTION.md` PR order item 1 and ADR 0001 decisions 5 and 6. Note: local `main` (a0dcf41) is far behind, so `git diff main...HEAD` shows 97 files of already-merged work (R20 to R25, docs); only `670e21c` is PR-1 and only it was reviewed. The PR must be opened against the current remote `main` so the diff is the 9 files.

Verdict: PASS

## Runs
- `npm ci --prefix firebase/functions`: ok. `npm run check`: pass. `npm test`: 216 of 216 pass (the passkey tests pass once the functions deps are installed).
- `node scripts/render-firebase-config.mjs staging` and `production`: both succeed. Rendered files diffed against the template and inspected. Generated `firebase.<env>.json` are gitignored; `public/robots.txt` is rewritten by the script (see note 3).
- e2e not run: no product or browser code changed in this PR.

## Checks against the brief
- Staging keeps Google popup and reCAPTCHA: staging `frame-src` = `api.razorpay.com`, `www.google.com`, `recaptcha.google.com`, `accounts.google.com`, `seriohire-staging.firebaseapp.com`, `seriohire-staging.web.app`. Every other CSP directive is byte-identical to the template (unit test and my diff). The only template differences are host order in `frame-src` and the added header.
- Production CSP has no staging host: `frame-src` = Razorpay, the three Google hosts, `seriohire-prod.firebaseapp.com`, `seriohire-prod.web.app`, `seriohire.com`. The string `seriohire-staging` does not appear anywhere in `firebase.production.json` (unit test asserts it on the whole file).
- Only staging sends noindex: staging has `X-Robots-Tag: noindex, nofollow` on `**` (applies to function rewrites too, so staging `/jobs`, job pages and the sitemap are noindex); production has no such header.
- `seo.js`: `siteOf` accepts only `https://host` (trailing slashes stripped); empty, undefined, `javascript:`, `http://` and an injection string all fall back to `https://seriohire.com`. `renderJob`, `renderIndex`, `renderSitemap` take the site argument; omitted argument gives production. Canonical, `og:url` and sitemap `<loc>` are driven by it (unit test). `index.js` declares `SITE_URL` with default production and passes it to all three handlers; `staging.env` sets the staging URL, `production.env` the production URL, and a unit test ties both to the script's environment table.
- Staging deploy workflow: `--config firebase.staging.json` is correct. The render step runs before Deploy, the rendered file sits in the repo root so relative paths (functions source, rules, public) resolve as before. `.firebaserc` aliases match the project ids. `set-secrets-staging.yml` deploys functions only and is not affected. Extra changes in the workflows seen in the full diff (functions `npm ci` moved earlier, `SIGNIN_METHODS`, staging.env copy) are from earlier merged PRs, not this one.
- No behaviour change for members: the diff touches no `public/` code, rules or payment/credit code. The only runtime change is the canonical host on staging SEO pages; production output is unchanged (default site, same CSP content, no new header).

## Blocking
None.

## Non-blocking notes
1. R22 domain criterion says staging pages "never claim the production canonical URL". PR-1 fixes the server-rendered pages (jobs, index, sitemap) but the static `public/index.html` (canonical, `og:url`, JSON-LD `url`) and the four legal pages still hard-code `https://seriohire.com`, so staging serves those with a production canonical. Staging `noindex` limits the harm, and PR-1's scope in PRODUCTION.md covers only `seo.js`, so this is acceptable here. The criterion is not fully met until a follow-up (for example have the render step rewrite those tags for staging, or accept noindex as the control and amend the criterion). Please record the decision before the R22 sign-off.
2. Production `frame-src` also lists `https://seriohire.com`, which is not in ADR 0001 decision 5 or the R22 text ("that project's own auth hosts"). It is production's own origin, so it does not violate "no other project's host", but auth stays on `seriohire-prod.firebaseapp.com` at launch, so it is probably unneeded. Either justify it in the ADR or drop it; the test and the script comment need the same change.
3. `render-firebase-config.mjs` overwrites the committed `public/robots.txt`. After running it for staging locally, the working tree is dirty (production render restores the committed content). Fine in CI (workspace is discarded); a developer could commit a staging robots.txt by mistake. Suggest writing to a build path or documenting it in the header comment (the comment does say it rewrites the file).
4. `RUNBOOK.md` line 37 still says `frame-src` is pinned to the staging hosts and to add production hosts by hand; update in PR-4.
5. The template `firebase.json` still lists the staging hosts in `frame-src`. A bare `firebase deploy` (no `--config`) to production would trust staging and omit prod hosts. PR-2's production workflow must use `--config firebase.production.json`; worth a check in that review.
6. Not verified here (needs the real project): that staging still serves `X-Robots-Tag: noindex`, and that Google popup and phone reCAPTCHA still work after a staging deploy (PRODUCTION.md PR-1 "Check" line). Do this after the first staging deploy from the merged PR and note the result.
7. `npm run check` only syntax-checks `firebase/functions/*.js`; `scripts/*.mjs` is covered by the unit test import only.

## Tests added
None needed; `tests/unit/render-config.test.mjs` (8 tests) covers staging CSP, production CSP, noindex, template not mutated, unknown environment, robots host, env-file match and the seo site parameter with fallbacks.
