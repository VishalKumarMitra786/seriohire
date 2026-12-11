# Design review: SEO pages (PR #89, feat/seo-pages)

Reviewer: designer (independent; did not build this). Method: opened all 20 page screenshots (pricing, about, post-a-job, find-people, contact x desktop/phone x light/dark) and og-image.png, read DESIGN-SYSTEM.md, styles.css and the generated HTML. Home page look compared via index.html header markup and shared CSS (header.site, .brand, .btn, .row, .cards, .site-foot). No code changed.

Reviewed commit: 37ca3b1743cf1f2263eb394c8cc211245f46c988

## What is right
- Header: slim brand-only row, same markup and CSS as the app header and the legal pages. There is no Menu or account button, so nothing can be misplaced; footer carries all page links. Consistent across all five pages and both themes.
- Footer: same nine links on every page, on --surface, wraps cleanly to 3 rows at 390px, links 44px tall.
- Headings: one h1, then h2 (h3 only in the pricing cards); no skipped levels. Sentence case, 6 words or fewer.
- Line length: paragraphs stop near 68ch on desktop; no horizontal scroll at 390px.
- Tap targets: buttons 48px high, footer links 44px, brand 44px. Inline links in sentences are exempt.
- Contrast: body, muted, links and both button styles are legible in light and dark (tokens from the design system). Dark primary button uses dark ink on light blue, correct.
- Copy: INR only, "1 credit (Rs 10)" stated on pricing, about and post-a-job. Pack prices (Rs 10, 45, 160) match the INR PACKS in payments.js. 30 days, 2 free credits, 7-day refund match legal.js. No invented numbers.
- og-image: SerioHire mark, name, amber rule, "Serious jobs, serious applicants.", "1 credit (Rs 10) per post or application. seriohire.com". Only SerioHire branding, readable at thumbnail size.

## Findings

| # | Page | Viewport / theme | Problem | Exact fix |
|---|---|---|---|---|
| 1 | all five | all, both | Buttons sit about 8px under the last paragraph (the `.row` follows `p{margin:.5rem 0}`), while sections are about 32px apart. Reads as a stuck-on button. | In public/css/styles.css add `main>.row{margin-top:calc(var(--gap)*2)}` (2rem with --gap:1rem; matches section rhythm). No new token needed. |
| 2 | pricing | desktop (48rem and up), both | Three packs in a 2-column grid leave 20 credits alone on a second row with an empty slot; looks broken. | Give the packs wrapper a class (`<div class="cards packs">`) and add `@media(min-width:48rem){.cards.packs{grid-template-columns:repeat(3,minmax(0,1fr))}}`. Phone stays one column. |
| 3 | find-people | all, both | The primary button "Find people" and "Browse jobs" sit under the heading "Looking for work?". The primary action belongs to employers, so the CTA does not match the section above it. | Move the `.row` above the "Looking for work?" section (after Cost) and keep "Browse jobs" in the last section's sentence only; or make the last row "Post skills" (secondary) and "Browse jobs". One primary per view (Find people). |
| 4 | pricing, about, post-a-job, find-people | all | "New members get 2 free credits" is stated without limit. legal.js says there is a daily limit and the credits may arrive at a later sign-in. Small over-promise. | Append "once per person, while daily limits allow" on the pricing line (and shorten elsewhere to "New members get free credits, up to 2"). Keep wording identical on every page. |
| 5 | post-a-job | all | "A rejected post costs nothing." is vague: it can read as a promise of a refund after we remove a post (refunds.html says used credits are not refunded except our error). | Change to "A post that fails our checks before it is published costs nothing." only if the code charges after validation; otherwise delete the line. Builder to confirm in functions. |
| 6 | about | all | "Free job boards fill up with spam, fake posts and copy-paste applications." states a general claim as fact. | Soften: "Free job boards can fill up with spam and fake posts." |
| 7 | all | dark, both widths | The brand mark tile (#0b1220) is nearly the same as the dark header (--card #111b2e), so the tile edge disappears and only the amber half-circle shows. Same on the app home, so not new. | Not blocking. Optional follow-up: give `.brand svg` `outline:1px solid var(--rule)` in dark, with a design-system note. |
| 8 | og-image | social cards | Right half of the 1200x630 card is empty and the tile is faint on the background. Works, but plain. | Not blocking. Optional: tile fill #17233a (--surface) for edge contrast. |
| 9 | all | desktop 1280 | Brand sits at x=20 while content starts at x=164 (main is centred at 62rem), so the left edges differ. Same as the app and legal pages. | Not blocking; consistent with the rest of the site. Do not change on this PR. |

Findings 1, 2 and 3 are required before PASS. 4 to 6 are copy fixes to make in the same pass (honesty rule). 7 to 9 are notes.

## Consistency between the five pages
Same shell, same h1 plus muted line, same section pattern, same buttons (primary first, secondary second, 2 buttons). Contact keeps its legal-page form ("Last updated" line) and has no buttons, which is fine. Wording of the credit line is the same on pricing, about and post-a-job.

Verdict: FAIL
