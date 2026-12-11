# Design review: SEO pages (PR #89, feat/seo-pages), final check

Reviewer: designer (independent; did not build this). Method: pulled head, opened public/img/og-image.png and public/img/logo.png, sampled logo.png pixels, computed contrast, re-opened the refreshed post-a-job screenshots (desktop light, phone dark). No code changed.

## Share image (og-image.png, 1200x630): good
- One tile only, top right. No overlap with any text; the underline bar, tagline and price line sit clear of the tile.
- Tile rounded corners are intact (clean radius on all four corners, dark ground does not overpaint them).
- Layout is balanced: wordmark, accent underline, tagline and price line left-aligned, tile on the right. At about 600x315 the wordmark and tagline stay legible; the price line is small but secondary.
- Contrast on #0b1220: #f1f5f9 is 17.09:1 and #cbd5e1 is 12.61:1. Both pass AAA (7:1).

## Post-a-job wording: good
Both screenshots show "A post that fails our checks costs nothing." Layout is clean, no regressions.

## Logo (logo.png and logo.svg, used as the Organization logo in JSON-LD): defect
The same flaw I flagged earlier is still here. In logo.svg the horizon path (M0 27 Q20 19 40 27 V40 H0Z) is filled #0b1220 to the square corners at the bottom, so it overpaints the rounded corners of the tile. In logo.png the top corners are rounded (opaque white outside, pixels (0,0) and (511,0) are 255,255,255) while the bottom corners are square dark (pixel (0,511) is 11,18,32). The tile reads lopsided, and the white corners are not transparent. The horizon and sky are also the same colour, so the sun looks like a clipped dome with no horizon line.
Fix: clip the horizon path to the rounded rect (clipPath or rx path), or draw it with the tile's bottom radius; re-export logo.png with transparent corners (or a deliberate flat colour), and match the og-image tile styling.

Reviewed commit: 61f88a4bfa86955eaebd7add091868cf6a263d81

Verdict: FAIL
