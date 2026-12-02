# SerioHire design system ("Daybreak")

**Purpose.** A calm, trustworthy job board for people who need work now. The visual idea is a new morning: sunrise, a path, a lit door. Quiet everywhere except the hero.

## Standards (release gates)
- WCAG 2.2 AA is the legal floor; we build to AAA where practical: text contrast 7:1, targets 44px or more, line height 1.5 or more, lines of 80 characters or fewer, plain language, no timeouts, no motion that is not user-triggered.
- axe-core must report zero violations including the AAA colour rule on every screen (see tests/e2e).
- Keyboard: every action reachable and visible with the focus ring; no keyboard traps; skip link first.
- Works at 320px wide, at 200% zoom, with reduced motion, in forced-colors mode, light and dark.

## Tokens (public/css/styles.css, `:root`)
| Token | Light | Dark | Use |
|---|---|---|---|
| --bg | #f2f7fb | #0e1a26 | page |
| --card | #ffffff | #142536 | cards, header, inputs |
| --surface | #e3edf6 | #1b3248 | hover, notes |
| --text | #14263a | #eaf2fa | body and headings |
| --muted | #34495f | #bcd0e2 | secondary text (still 7:1) |
| --primary | #1b4670 | #9ccbf2 | buttons, links |
| --dawn | #ffd9a0 | #ffd9a0 | apricot, fills only (step numbers, current-page bar, sun). Never as text |
| --ok / --warn / --bad | #0d5c2e / #6b4500 / #8f1d1d | lighter | status text |
| --border | #5b7087 | #8ca6bd | form controls (3:1 or more) |

Type: headlines use a system serif stack (Iowan, Palatino, Georgia); body uses the system sans. No web fonts (speed, CSP). Scale: h1 clamp(1.9rem, 5.2vw, 3rem), h2 clamp(1.4rem, 3.2vw, 1.8rem), body 1.0625rem.

## Patterns
- **Hero** (home): headline, one-sentence lead, one primary action, one secondary, a fine-print line, sunrise illustration (decorative but with a text alternative).
- **Ruled bands** (`.band`) for explanatory sections; avoid grids of identical cards. Cards are for items a person acts on (a job, a person, a wallet pack).
- **Numbered steps** only when the content is a real sequence.
- **Buttons**: one primary per view; secondary is outlined; disabled while a request is running with aria-busy and a spoken status.
- **Forms**: visible labels above fields, hints in the label, errors in a role=alert line above the button, the credit cost stated before the button.

## Voice
One short line per idea; no paragraphs on the page. Plain, warm, specific. Sentence case. Verbs for actions ("Post your skills", not "Submit"). Say what a credit buys and when it comes back. Errors state the problem and the fix; they do not apologise. No jargon, no hype.

## Do not
- Put amber text on light backgrounds, use colour alone to carry meaning, or add motion on load.
- Use all-caps labels, decorative eyebrows, or gradient washes.
- Add a new colour, font or radius without updating this file.
