# SEO pages (R22): QA review

PR #89, branch `feat/seo-pages`, reviewed code at commit c25ef4b (re-reviewed after 70c5883 and 61f88a4; later commits on the branch change only review records), against `origin/main`. Reviewed the full `git diff origin/main...HEAD` (23 files).

## Acceptance (R22)
- Pricing, About, Post a job, Find people exist as generated static pages (`scripts/build-pages.mjs`, `scripts/page-shell.mjs`), each with a unique title (not truncated), unique description ending in a full stop (144 to 158 characters), canonical equal to its own URL, one h1, and a BreadcrumbList. Contact and the legal pages share the same shell and stay unique across all 8 pages.
- The footer lists all pages on the home page, every static page and server-rendered job pages (identical `FOOTER` string, tested).
- Sitemap lists the 8 static pages once each, plus `/`, `/jobs` and jobs. Every sitemap URL exists as a file.
- JobPosting: on-site jobs carry addressCountry IN; remote jobs are open to applicants in India (no "Worldwide"); imported unclaimed jobs still carry no JobPosting.
- Home page has Organization and WebSite JSON-LD with a 512x512 logo; og-image is 1200x630; all pages carry og and twitter large-card tags. The brand mark renders in the header of the home page and all 8 static pages (9 of 9 contain the inline mark).
- `robots.txt` blocks nothing public (the meaningless `Disallow: /#/` was removed).
- Copy checked against `public/js/legal.js` and code: 1 credit is Rs 10, packs equal `PACKS.INR` (test), 2 free credits with a daily limit, 30-day posts, invitations free, refund within 7 days for unused purchased credits only.

## What I ran
- Unit suite on c25ef4b: 435 tests, 430 pass, 4 fail. The 4 are the known local failures (R5 currency, R21 CSS, R25 per-environment settings, R22 SITE_URL). The R21 CSS failure is identical with `origin/main` styles.css swapped in, so the CSS change did not cause it. No new failures versus main. The static-pages sync test passes here.
- `tests/unit/seo-pages.test.mjs`: 11 of 11 pass.
- Node script over all 9 html files: titles and descriptions unique, one h1 on every static page, every JSON-LD block parses, every internal link and asset resolves, sitemap URLs all exist. No problems.
- E2E through a local static server on port 4191 (Playwright, mobile and desktop projects): `seo-pages`, `legal` and `account-menu` specs, 74 of 74 pass. This covers axe including AAA contrast, light and dark, 320px with no sideways scroll, 44px buttons, skip link first tab stop and keyboard navigation through the footer.
- Full e2e (382 tests, run partly while the branch moved): 354 pass, 20 skipped, 8 fail. The 8 are four tests (errors.spec double-click and keyboard flow, flow.spec poster and seeker flows) in both projects; rerun on the final code they fail again with ENOENT on `C:\tmp\*.pdf` (a missing local fixture folder on this Windows machine), unrelated to this change. They do not touch the changed pages.
- No existing test was deleted or weakened: the diff to `tests/` is two new files only.

## Mutation check
Changed the About title to duplicate the Pricing title (scratch edit, restored with `git checkout`, not committed). `seo-pages.test.mjs` failed on "about.html: duplicate title" and on the generator sync test. Caught.

## Not verified
- Rules tests (need the Java emulator) and the 4 `C:\tmp` e2e flows, which depend on local fixtures; CI must cover them.
- Real crawler behaviour (Search Console, rich results): needs production.

## Findings
High: none. Medium: none. Low: none.

Reviewed commit: c25ef4b
Verdict: PASS
