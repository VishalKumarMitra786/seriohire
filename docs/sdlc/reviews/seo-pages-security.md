# SEO pages and JobPosting (R22, PR 89): security review

Scope: full `git diff origin/main...HEAD` at 37ca3b1. `node scripts/secret-scan.mjs` (267 files clean) and `tests/unit/seo-pages.test.mjs` (11 of 11 pass) were run.

## Checked
- JSON-LD: `ldScript` is `JSON.stringify(...).replace(/</g, '\\u003c')`, so `</script>` and `<!--` in title, company, location or description cannot close the tag. The description is also HTML-escaped (`esc`) before it goes into the JSON string. U+2028/2029 stay raw, which is valid in JSON and inert in a `application/ld+json` block (never executed as JS).
- Meta tags, title, canonical, og and twitter tags: `esc` on every user-derived value; the path uses `j.id` and a `[a-z0-9-]` slug only.
- Host-header injection: canonical, og:url, og:image and sitemap URLs use `siteOf(SITE_URL param)`, which accepts only `https://host` and otherwise falls back to the fixed `https://seriohire.com`. No request header is read. Static pages use the constant `SITE`.
- `build-pages.mjs` / `page-shell.mjs` / `build-legal.mjs`: copy is fixed text; no user data, no env or secrets; output is static HTML. The only email in structured data is the public support address.
- Sitemap lists only public pages (`/`, `/jobs`, eight static pages, open job pages). No private route. `robots.txt` lost `Disallow: /#/`; a URL fragment is never sent to a crawler, so that line had no effect. There is no `noindex` on the SPA shell before or after this change (unchanged, see L1).
- Images: `logo.png` and `og-image.png` contain only IHDR, IDAT and IEND chunks (no tEXt, iTXt, eXIf, or other metadata). The SVGs hold shapes and the brand text only, with no scripts or external links.
- No third-party scripts, fonts, trackers or external requests added; only the existing local stylesheet. Hosting config, rules, auth, payments and credits are untouched (no `firebase.json`, rules or payment file in the diff). New pages are same-origin links only.

## Findings
High: none. Medium: none.
- L1 (Low, note, pre-existing): the SPA shell has no `noindex`; private screens are hash routes behind sign-in and render no data to a crawler, so nothing is exposed.
- L2 (Low, note): the JobPosting no longer carries `jobLocation` for remote jobs and uses `addressCountry: IN`; this is a data-quality choice, not a security matter.

Reviewed commit: 37ca3b1743cf1f2263eb394c8cc211245f46c988

Verdict: PASS
