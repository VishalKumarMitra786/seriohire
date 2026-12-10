# Design review: account menu position (fix/account-menu-position, 604a68c)

Reviewer: designer (independent; did not build this). Method: looked at real screenshots, read DESIGN-SYSTEM.md header rules. No code run.

## Files viewed (scratchpad/acctfix/)
light-1280-open, band-1260, dark-1280-closed, dark-1024-open, light-320-open, light-390-verdana-closed, light-320-200-open, dark-390-200-closed.

## What I checked
- Placement: the round NV button is now the last item in the header at 1280, 1260 and 1024, after the credits pill and, at 1024, after Menu. This fixes the owner's complaint. Order reads brand, nav, credits, profile, which matches common account placement.
- Spacing and balance (desktop): even gap between pill and avatar. A thin divider sits before the pill and groups the account area. The avatar is about 1.5x the pill height, so it reads as the main account control without crowding. The right edge has the same margin as the brand's left edge.
- Open menu (light 1280): the panel is right-aligned to the avatar, fully inside the viewport, no clipping, and has clear border and shadow. Three items with comfortable row height. In dark 1024 it opens as a full-width row under the header, readable, not clipped.
- Dark vs light: both fine. The avatar fill inverts correctly and the initials stay legible.
- Phone 320 and 390: row is brand, credits count, Menu, avatar. Tight at 320 but nothing overlaps or scrolls sideways. Verdana (wider font) at 390 still fits on one row.
- 200% text: at 320 and 390 the header wraps to two rows (brand and credits, then Menu and avatar). Open panel stays inside the viewport and "Email notifications" wraps cleanly. No overlap, no clipping.

## Findings
- Low: at 320 the Menu button and the avatar sit very close together (about 4-6px). Both are at least 44px, so it is acceptable, but a mis-tap between two different controls is possible. Suggest 8px gap if cheap.
- Low (note): at 200% on narrow screens the credits pill ends up top right and the avatar bottom right, so the avatar is not on the first row. The wrap is acceptable for a text-scaling case: all controls remain visible, reachable and unclipped, and the avatar still ends the last row at the right.
- Low (note): at 1024 two controls with different meaning (Menu for site links, NV for account) sit side by side with similar outlined or filled weight. Distinguishable by shape (rectangle vs circle) and label; fine.

No high or medium findings.

## Design-system fit
Follows the slim-header rule, tokens only, 44px targets, visible focus ring on the avatar. DESIGN-SYSTEM.md should state "account button is the last item in the header" if the PR has not already added it.

Verdict: PASS
