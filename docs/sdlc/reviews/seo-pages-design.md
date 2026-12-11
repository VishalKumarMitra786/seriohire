# Design review: SEO pages (PR #89, feat/seo-pages), re-check

Reviewer: designer (independent; did not build this). Method: pulled head 70c5883, opened the refreshed screenshots (file times 02:14:49 to 02:14:56, after the first review and the fix commit's parent) for pricing, about, post-a-job, find-people and contact at desktop and phone, light and dark, plus og-image.png, and read og-image.svg. No code changed.

Reviewed commit: 70c588396a940481b726dfebb69b7af0cb716686

## First-review findings, re-checked
| # | Finding | Result |
|---|---|---|
| 1 | Button spacing under last paragraph | Fixed. About, pricing, find-people (both rows) and post-a-job now have clear space (about 32px) above the buttons on desktop and phone, light and dark. |
| 2 | Pricing packs 3 columns from 48rem | Fixed. Desktop shows 1, 5 and 20 credits in one row; phone stacks to one column. Both themes. |
| 3 | Find-people CTA placement | Fixed in placement: "Find people" now sits under Cost, and "Looking for work?" has its own "Post skills" and "Browse jobs". Note: the page now has two primary buttons (Find people, Post skills). Acceptable because they serve two audiences in separate sections; not blocking. |
| 4 | Free-credit wording | Fixed. "once per person; a daily limit means yours may arrive at a later sign-in" on about and post-a-job; pricing has its own sentence. Matches the daily limit in the functions. |
| 5 | "A rejected post costs nothing" | True in code, see below. Advisory: reword to "A post that fails our checks costs nothing" so it cannot be read as a refund for a post we remove after it is live. |
| 6 | "can fill up" | Fixed on about. |
| 7, 9 | Notes | Unchanged, not blocking. |
| 8 | og-image | NOT fixed, now worse, see below. |

## Claim check: a rejected post costs nothing
firebase/functions/index.js:95 runs screenPost and throws HttpsError before anything else is written. The credit is only taken at line 101 (spendCredit inside the transaction), which is after the scam screen (95), the required-field check (94) and the daily-limit check (97). A rejected post therefore never reaches the credit step. The claim holds for posts rejected at submit time. It does not cover a post removed later (refunds.html rules apply), hence the rewording advice.

## New blocking finding
| # | Where | Problem | Exact fix |
|---|---|---|---|
| A | public/img/og-image.svg and og-image.png | The enlarged second brand tile (translate 760 130, scale 9) spans x 760 to 1120 and y 130 to 490 and overlaps the end of the tagline "Serious jobs, serious applicants." (text runs to about x 840 at baseline y 492), so the word "applicants." collides with the tile. The cover path (`M0 27 Q20 19 40 27 V40 H0Z`, filled #111b2e) is square-cornered and paints over the tile's rounded bottom corners, so both tiles show square bottom corners and the large one shows a visible square patch under the rounded outline. There are also now two logos (small at top-left, large at right), which is redundant. | Keep one tile only: either drop the small tile at top-left and keep the large one, or keep the small one. If the large tile stays, move it clear of the text (for example translate(800 110) scale(8), ending at x 1120, y 430, above the tagline baseline at 492 and away from "applicants." which ends near x 840 at y 440 to 492). Draw the base with a clipPath or a path that keeps the rounded corners (`<clipPath id="c"><rect width="40" height="40" rx="11"/></clipPath>` and apply to the group) so the bottom corners stay round. Regenerate the PNG and re-open it. |

Pages themselves are fine; only the share image blocks.

Verdict: FAIL
