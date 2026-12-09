# SerioHire design system ("Clean")

**Purpose.** A calm, trustworthy job board for people who need work now. The look is a clean modern product: white page, bold type, crisp cards, one blue, one amber highlight. Quiet everywhere except the hero headline.

## Standards (release gates)
- WCAG 2.2 AA is the legal floor; we build to AAA where practical: text contrast 7:1, targets 44px or more, line height 1.5 or more, lines of 80 characters or fewer, plain language, no timeouts, no motion that is not user-triggered.
- axe-core must report zero violations including the AAA colour rule on every screen (see tests/e2e).
- Keyboard: every action reachable and visible with the focus ring; no keyboard traps; skip link first.
- Works at 320px wide, at 200% zoom, with reduced motion, in forced-colors mode, light and dark.
- Sticky chrome must never cover a focused item (2.4.11): keep `scroll-padding-top` at least the sticky header height.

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

Type: one system sans stack for everything (no web fonts: speed, CSP). Headlines weight 800, tight tracking. h1 clamp(2.4rem, 8vw, 4.25rem), h2 clamp(1.5rem, 3.4vw, 2rem), body 1.0625rem. Radius 10-14px controls, 18px cards. Header is sticky from 78rem; under 78rem it is one slim row (brand, credits, Menu) and not sticky. The active nav link has a soft surface fill and a 3px primary underline. Footer sits on --surface.

## Patterns
- **Hero** (home): one headline for both audiences, one short lead, two buttons (Sign up, Browse jobs), one fine-print line, and one inline SVG illustration (`.hero-art`: two people linked to two job cards, one amber check node). It is decorative (aria-hidden), uses only tokens (no photos, fonts or requests), and never shows a sample post that could be mistaken for a real one.
- **Signed-in home** (`#/`, R20, see `docs/design/signed-in-home.md`): greeting h1 ("Hi, first name"), one balance block (`.card.balance`: credits as real text, "1 credit = 1 post or application.", Buy credits), h2 "What do you want to do?" with Post job, Post skills, Find people, a `nav.quick` (My jobs, My applications, Credits, and Security when passkeys are on), a `.facts` status note at 0 credits, then "Open jobs" search and list. The hero, How it works and Why a credit appear to signed-out visitors only. The hero art is hidden under 48rem.
- **Sign in** (`#/signin`, R18): h1 "Sign in or sign up" and one card showing only the methods enabled by `SIGNIN_METHODS` in `public/js/config.js`. The card is narrow (26rem) and centred, and its buttons are sized to their words, never full width. Default is the email form alone (Email, a closed "New here? Add your name" disclosure holding Name, Send link as the one primary button, plain helper text; no Google button, phone box, reCAPTCHA container or "or" dividers). With several methods, Use Google is the primary, the others are secondary and a divider sits between methods. R25: `passkey` in `SIGNIN_METHODS` shows Use passkey as the primary above the email form when the browser supports passkeys (hint "Uses your fingerprint, face or screen lock."; Send link and Use Google become secondary); the email link is always the recovery ("Lost your device? Send yourself a sign-in link."). Errors never differ by account. While the device prompt is open the button uses `aria-disabled` and `aria-busy`, not `disabled`, so keyboard focus stays on it.
- **Security** (`#/security`, R25, see `docs/design/passkey-sign-in.md`): h1 "Security", h2 "Add a passkey" (Name, Add passkey), h2 "Your passkeys" with one `.card.item` per passkey (h3 name, Added, Last used, Remove) and an inline Keep / Remove confirm row (no dialog). Reached from the signed-in home quick links only when `passkey` is enabled; the header and Menu panel do not change. A once-per-device `.facts` nudge ("Use fingerprint or face next time", Dismiss, Add passkey) shows on the signed-in home after an email-link sign-in, never at zero credits.
- **Mobile header** (R21, `docs/design/mobile-nav.md`): under 78rem, a Menu disclosure button with `aria-expanded` and `aria-controls` opens a panel of links in the page flow. Escape closes it and returns focus to Menu when focus was inside; choosing a link closes it. No focus trap, no overlay, no `role=menu`. The credit count stays in the header row. The panel has no Display currency row; the select returns only when `INTERNATIONAL_PAYMENTS` (R24) is true.
- **Site totals** (R23): two small calendar-page cards, "Jobs" and "Applicants", on the home page only: visitors get them in the hero under the credit line, members under the quick links. Each `.cal` is a `--card` page with a `--border` edge, 12px radius, a header band (Jobs: `--primary` with `--primary-ink`; Applicants: `--dawn` with `--dawn-ink`) and a large `--text` number (weight 800, tabular, smaller from 1,00,000 up). Under them, muted: "Totals since we opened." Semantics: `section.stats` named "Site totals" holding a `dl` (label `dt`, number `dd`), static text, no live region, nothing focusable. Each number shows from 1 (`STATS_MIN`), a zero is never shown; when both are 0 it reads "We have just opened. Be the first to post."; `en-IN` grouping. Every state is made invisible, never removed, once the box is on screen (grid-stacked), so nothing shifts; if the read already failed at render time nothing is rendered. Not on search results, forms, sign-in, wallet or legal pages. No count-up or animation.
- **Added by SerioHire** (R26, `docs/design/owner-import.md`): a `.added` line (surface fill, 4px `--dawn` edge, weight 600) on every post SerioHire added that the person has not taken over: "Added by SerioHire for <name>, with their permission". Consent forms use a `fieldset` with a short legend and `label.check` rows (tick beside its sentence, 44px).
- **New counts** (R28): a `.new-badge` tag (`--dawn` fill, `--dawn-ink` text, weight 800) reading "N new" ("99+ new" at most) after "My jobs" and "My applications" in the menu and quick links, and after the Invitations heading. Real text inside the link, so it is read with it; zero shows nothing; no live region or motion. The Menu button never changes.
- **Account menu** (R28, signed in only): a round button (44px or more) in the header row showing the member's initials (first and last name, or the first letter; no photo; `--primary` fill, `--primary-ink` text, weight 800), named "Account menu for <name>". A plain disclosure: `aria-expanded` and `aria-controls` on the button, a list of links and one button, no `role=menu`, no focus trap. Items: Security (only when passkeys are listed, as on the home page), Email notifications (`#/emails`), Credits, Sign out (`#out`). Enter or Space toggles; Escape closes and returns focus to the button; choosing an item, a click outside, Tab leaving it or a route change closes it; opening it closes the Menu panel and the other way round. Desktop: the list drops below the button, right-aligned. Under 78rem it opens in the flow (like the Menu panel) so it cannot run off a 320px screen or 200% text. Tab order follows the screen: brand, credits, Menu, account button, then the Menu links. The home quick links stay.
- **Email updates** (`#/emails`, R28): h1, one line, one card with a `label.check` ("Email me updates") and Save. The stop link page (`#/stop-email/<ref>`) has one button, "Stop emails"; opening it changes nothing.
- **Cards** are for items a person acts on (a job, a person, a wallet pack). Sections that explain use plain headings or one soft surface block.
- **Card anatomy** (`.card.item`): title (`.ct`, h3 under the list heading; h2 only where the list has no heading of its own, such as Find people) -> facts (`dl.info`, one icon + value per row; the name is in a sr-only `dt`) -> chips for skills (`ul.chips`) -> short text -> action bar (`.actions`, ruled above; secondary left, primary right). Radius 18px, soft `--shadow`; hover lifts 3px with `--shadow-up` in 180ms (off with reduced motion; never animate opacity on text).
- **Icons**: inline SVG, 20px, 24 viewBox, stroke 1.8 currentColor, round caps, `aria-hidden`, coloured `--primary`. Set: pin (location), coin (expected package), calendar (posted), user (name, applicants). Icons never carry meaning alone: the value text is always beside them. No icon fonts or external files.
- **Numbered steps** only for a real sequence; always side by side (3 columns), also on phones.
- **Forms**: visible labels above fields (never a label on a button), hints in the label, errors in a role=alert line above the button, the credit cost stated before the button. Filter forms align the submit button to the bottom of the fields (`align-items:flex-end`, full width under 40rem); no inline margin hacks. While INR-only (R24) there is no currency choice on any form; prices read ₹N, whole rupees, and the payment label is "Pay ₹N". Choices of two or more options use a select ("I am: Looking for a job / Hiring"), not long radio text.

## Buttons and links (strict)
- Labels are 1 or 2 words, 3 at most, and only when context needs it. Verb first. Sentence case. No articles, no explanations: "Sign up", "Sign in", "Browse jobs", "Post job", "Post skills", "Find people", "Buy credits", "My applications", "Apply", "Invite", "Search", "Use passkey", "Add passkey", "Remove", "Keep", "Dismiss", "Add post", "Review", "Publish now", "Send again", "Mark bounced", "Remove this post", "Stop emailing me". "Delete" is not used for passkeys, and "Sign in with a passkey" is not a button label. "Add credits" is retired: always "Buy credits".
- Context lives in aria-label or the nearby heading, never in a longer visible label.
- One primary per view, except one repeated per-card action (Apply, Invite) inside a card list. At zero credits on the signed-in home, Buy credits is the primary and Post job is secondary. Secondary is outlined; at most two buttons side by side in a hero.
- Disabled while a request runs, with aria-busy and a spoken status.
- "Menu" is the one allowed noun label (it names a control; same word wherever it appears, never changes to "Close menu").
- Same action, same word everywhere: Sign up (never "Get started", "Join now", "Create account").

## Voice
One short line per idea; no paragraphs on the page. Headings 6 words or fewer; leads 12 words or fewer; no sentence stacks. Plain, warm, specific. Sentence case. Verbs for actions; see Buttons and links. Say what a credit buys and when it comes back. Errors state the problem and the fix; they do not apologise. No jargon, no hype.

## Do not
- Use a hamburger icon without the word "Menu", or a drawer or modal for site navigation.
- Add photos or further illustrations, long button labels, or a second audience message on the hero; put amber text on light backgrounds, use colour alone to carry meaning, or add motion on load.
- Animate or count up the site totals, label them "hired", "placed" or "filled" (there is no such status), or put them back in a strip above the header.
- Use all-caps labels, decorative eyebrows, or gradient washes.
- Add a new colour, font or radius without updating this file.
