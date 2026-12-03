# SerioHire design system ("Calm")

**Purpose.** A calm, trustworthy job board for people who need work now. The look is a calm modern product: soft blue-grey canvas, white cards with soft shadows, bold type, one deep blue, one amber highlight. Quiet everywhere except the hero headline and illustration.

## Standards (release gates)
- WCAG 2.2 AA is the legal floor; we build to AAA where practical: text contrast 7:1, targets 44px or more, line height 1.5 or more, lines of 80 characters or fewer, plain language, no timeouts, no motion that is not user-triggered.
- axe-core must report zero violations including the AAA colour rule on every screen (see tests/e2e).
- Keyboard: every action reachable and visible with the focus ring; no keyboard traps; skip link first.
- Works at 320px wide, at 200% zoom, with reduced motion, in forced-colors mode, light and dark.

## Tokens (public/css/styles.css, `:root`)
| Token | Light | Dark | Use |
|---|---|---|---|
| --bg / --card | #f6f8fc / #ffffff | #0a101d / #111b2e | page canvas, cards and inputs |
| --surface / --tint | #eaf0fa / #e3ebfd | #17233a / #1b2c4d | chips, notes, hover / icon tiles, current nav, first payment method |
| --text | #0b1220 | #f1f5f9 | body and headings |
| --muted | #334155 | #cbd5e1 | secondary text (still 7:1) |
| --primary | #1e40af | #93c5fd | buttons, links |
| --dawn | #fde68a | #fde68a | amber highlight fill (headline mark, tags, card shadow). Text on it is --dawn-ink #451a03 |
| --ok / --warn / --bad | #0d5c2e / #6b4500 / #8f1d1d | lighter | status text |
| --border | #475569 | #94a3b8 | form controls (3:1 or more) |
| --shadow-1 / --shadow-2 | soft | soft | cards at rest / lifted on hover or focus |
| --art-* | blues + #fbbf24 sun | lighter blues | hero illustration only (decorative) |

All text pairs are at least 7:1, except status text (--ok) is never placed on --tint.

Type: one system sans stack for everything (no web fonts: speed, CSP). Headlines weight 800, tight tracking. h1 clamp(2.4rem, 8vw, 4.25rem), h2 clamp(1.5rem, 3.4vw, 2rem), body 1.0625rem. Scale: body 1.0625rem, chips .95rem, tags .875rem, card title 1.25rem. Radii: 10px controls and nav, 14px buttons and tiles, 20px cards and panels, 999px chips and tags. Transitions .18s, off under prefers-reduced-motion. The header is sticky from 768px up only (on phones it would cover a third of the screen).

## Patterns
- **Hero** (home): one headline for both audiences, one short lead, two buttons (Sign up, Browse jobs), one fine-print line, one illustration. The illustration is original inline SVG (two people, a path, a rising sun), aria-hidden, no text, no external images. On phones it is shown under the buttons at 13rem tall at most. Never show a fake job or person card in the hero: people mistake it for a real post.
- **Cards** are for items a person acts on (a job, a person, a wallet pack). Sections that explain use plain headings or one soft surface block.
- **Post cards** (jobs and people), top to bottom: icon tile (briefcase or person) + title + tags (amber "Recently lost job", plain "Remote"); one row of chips, each an inline SVG icon plus text (pin = location, banknote = package, clock = posted date, code = skills); description clamped to 3 lines; actions at the bottom. Icons are aria-hidden; each chip carries a visually hidden label ("Location: ") so meaning is in the text. Soft shadow, lift 2px on hover and focus-within (none under reduced motion).
- **Wallet payment methods** (INR): a row "UPI (first, highlighted), Cards, Netbanking", each with an icon and text. Non-INR shows Cards only. INR pay buttons read "Pay ₹45 with UPI or card" (a deliberate exception to the 3-word button limit: the CEO wants UPI named on the button). Checkout lists UPI first via Razorpay display config; UPI must be enabled in the Razorpay dashboard.
- **Numbered steps** only for a real sequence; always side by side (3 columns), also on phones.
- **Forms**: visible labels above fields, hints in the label, errors in a role=alert line above the button, the credit cost stated before the button. Choices of two or more options use a select ("I am: Looking for a job / Hiring"), not long radio text.

## Buttons and links (strict)
- Labels are 1 or 2 words, 3 at most, and only when context needs it. Verb first. Sentence case. No articles, no explanations: "Sign up", "Sign in", "Browse jobs", "Post job", "Apply", "Invite", "Search".
- Context lives in aria-label or the nearby heading, never in a longer visible label.
- One primary per view; secondary is outlined; at most two buttons side by side in a hero.
- Disabled while a request runs, with aria-busy and a spoken status.
- Same action, same word everywhere: Sign up (never "Get started", "Join now", "Create account").

## Voice
One short line per idea; no paragraphs on the page. Headings 6 words or fewer; leads 12 words or fewer; no sentence stacks. Plain, warm, specific. Sentence case. Verbs for actions; see Buttons and links. Say what a credit buys and when it comes back. Errors state the problem and the fix; they do not apologise. No jargon, no hype.

## Do not
- Add a second illustration, a fake post or person card, long button labels (except the INR pay buttons), or a second audience message on the hero; put amber text on light backgrounds, use colour alone to carry meaning, or add motion on load.
- Use all-caps labels, decorative eyebrows, or gradient washes.
- Add a new colour, font or radius without updating this file.
