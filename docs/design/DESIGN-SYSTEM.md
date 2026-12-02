# SerioHire design system ("Clean")

**Purpose.** A calm, trustworthy job board for people who need work now. The look is a clean modern product: white page, bold type, crisp cards, one blue, one amber highlight. Quiet everywhere except the hero headline.

## Standards (release gates)
- WCAG 2.2 AA is the legal floor; we build to AAA where practical: text contrast 7:1, targets 44px or more, line height 1.5 or more, lines of 80 characters or fewer, plain language, no timeouts, no motion that is not user-triggered.
- axe-core must report zero violations including the AAA colour rule on every screen (see tests/e2e).
- Keyboard: every action reachable and visible with the focus ring; no keyboard traps; skip link first.
- Works at 320px wide, at 200% zoom, with reduced motion, in forced-colors mode, light and dark.

## Tokens (public/css/styles.css, `:root`)
| Token | Light | Dark | Use |
|---|---|---|---|
| --bg / --card | #ffffff | #0b1220 / #111b2e | page, cards, inputs |
| --surface | #f1f5f9 | #17233a | notes, hover |
| --text | #0b1220 | #f1f5f9 | body and headings |
| --muted | #334155 | #cbd5e1 | secondary text (still 7:1) |
| --primary | #1e40af | #93c5fd | buttons, links |
| --dawn | #fde68a | #fde68a | amber highlight fill (headline mark, tags, card shadow). Text on it is --dawn-ink #451a03 |
| --ok / --warn / --bad | #0d5c2e / #6b4500 / #8f1d1d | lighter | status text |
| --border | #475569 | #94a3b8 | form controls (3:1 or more) |

Type: one system sans stack for everything (no web fonts: speed, CSP). Headlines weight 800, tight tracking. h1 clamp(2.4rem, 8vw, 4.25rem), h2 clamp(1.5rem, 3.4vw, 2rem), body 1.0625rem. Radius 14px controls, 16-20px cards.

## Patterns
- **Hero** (home): one headline for both audiences, one short lead, two buttons (Sign up, Browse jobs), one fine-print line, one sample card. No illustration art.
- **Cards** are for items a person acts on (a job, a person, a wallet pack). Sections that explain use plain headings or one soft surface block.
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
- Add illustrations, long button labels, or a second audience message on the hero; put amber text on light backgrounds, use colour alone to carry meaning, or add motion on load.
- Use all-caps labels, decorative eyebrows, or gradient washes.
- Add a new colour, font or radius without updating this file.
