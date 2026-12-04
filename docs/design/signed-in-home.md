# Signed-in home (R20)

Status: design proposal for the developer. Follows `docs/design/DESIGN-SYSTEM.md`. No production code changed. Where this file changes a pattern, the developer updates DESIGN-SYSTEM.md in the same PR (see "Design-system changes").

## 1. Who this is for

A member who is signed in. Often someone who has just lost their job: anxious, short of time. In the first 5 seconds they need three answers. Who am I signed in as and what do I have (name, credits)? What can I do now (post a job, post my skills, find people)? Where are the jobs? They must not meet a sales pitch they have already accepted.

One memorable element: the **balance block** (big credit number next to one clear Buy credits action). It is the only large element on the page. Everything else is quiet.

## 2. Plan in one paragraph

Route `#/` branches on `u = store.session()`.
- Signed out: unchanged hero, How it works, Why a credit, then job search and list.
- Signed in: greeting (h1), balance block, three actions, three quick links, optional zero-credit note, then the existing "Open jobs" search and list. No hero, no art, no How it works, no Why a credit.

## 3. Wireframes

### Mobile 390px (one column, 20px page padding from `main`)

```
+--------------------------------------+
| SerioHire            [nav, wraps]    |  header.site (sticky, existing)
+--------------------------------------+
| Hi, Vishal                           |  h1 (smaller size, see 6)
|                                      |
| +----------------------------------+ |
| | Your credits                     | |  .card.balance
| |  3                               | |  number: 2.5rem/800 --text
| | 1 credit = 1 post or application | |  .muted
| | [Buy credits]                    | |  .btn.secondary (primary at 0)
| +----------------------------------+ |
|                                      |
| What do you want to do?              |  h2
| [Post job                          ] |  .btn (primary)
| [Post skills                       ] |  .btn.secondary
| [Find people                       ] |  .btn.secondary
|                                      |
| My jobs   My applications   Credits  |  nav.quick, links, wrap
|                                      |
| +----------------------------------+ |  only at 0 credits (.facts)
| | You have 0 credits.              | |
| | Buy 1 to post or apply.          | |
| +----------------------------------+ |
|                                      |
| Open jobs                            |  h2 (id=open-jobs)
| +----------------------------------+ |
| | Keyword                          | |  form.card#filter
| | [................................] | |
| | Location                         | |
| | [................................] | |
| | [Search                          ] | |
| +----------------------------------+ |
| 12 jobs found                        |
| +----------------------------------+ |  .cards, one column
| | Job title (h3)                   | |
| | ...                              | |
| +----------------------------------+ |
+--------------------------------------+
```

### Desktop 1024px (main max 62rem)

```
+----------------------------------------------------------------------+
| SerioHire     Jobs  Find people  Post job ... [3 credits] [Sign out]  |
+----------------------------------------------------------------------+
| Hi, Vishal                                                           |
|                                                                      |
| +--------------------------+  What do you want to do?                |
| | Your credits             |  [Post job] [Post skills] [Find people] |
| |  3                       |                                          |
| | 1 credit = 1 post or     |  My jobs   My applications   Credits    |
| | application              |                                          |
| | [Buy credits]            |                                          |
| +--------------------------+                                          |
|                                                                      |
| (zero-credit note, full width, only at 0 credits)                    |
|                                                                      |
| Open jobs                                                            |
| +------------------------------------------------------------------+ |
| | Keyword [...........]  Location [...........]  [Search]         | |
| +------------------------------------------------------------------+ |
| 12 jobs found                                                        |
| +-------------------------------+ +-------------------------------+ |
| | Job card                      | | Job card                      | |
| +-------------------------------+ +-------------------------------+ |
+----------------------------------------------------------------------+
```

Two columns from 48rem (`.welcome` grid: balance left 1fr, actions right 1.4fr). One column below.

## 4. Components: reuse and new

| Part | Markup | Reuse | New |
|---|---|---|---|
| Wrapper | `<section class="welcome" aria-labelledby="h">` | `.grid` rules are close, but use one new class so the balance and actions columns are explicit | `.welcome` (3 lines) |
| Greeting | `<h1 id="h" tabindex="-1">Hi, ${esc(firstName)}</h1>` | h1 base, `[tabindex=-1]` focus rule | `.welcome h1` size override |
| Balance | `<div class="card balance"><p class="muted">Your credits</p><p class="big"><strong class="credit">3</strong></p><p class="muted">1 credit = 1 post or application.</p><a class="btn secondary" href="#/wallet">Buy credits</a></div>` | `.card`, `.muted`, `.credit`, `.btn`, `.btn.secondary` | `.big` number size (1 line) |
| Actions | `<h2>What do you want to do?</h2><div class="actions-home">` three links | `.btn`, `.btn.secondary` | `.stack` (flex column on phone, row on desktop). Reuse `.hero .actions` styles is NOT allowed outside hero; add one small rule |
| Quick links | `<nav class="quick" aria-label="Your pages"><ul>...</ul></nav>` | nav link look (44px, surface hover) | `.quick` (flex wrap list, reuse values from `nav ul`) |
| Zero note | `<div class="facts" role="status">` | `.facts` as is (surface, amber left rule, `--text`) | none |
| Search form | existing `form.card.row#filter` | `.card`, `.row`, `.grow` | fix alignment (section 9) |
| Job list | existing `.cards` | `.card.item`, `dl.info`, `.actions` | none |

Estimated new CSS, about 12 lines, tokens only, no new colour, font or radius:

```css
.welcome{display:grid;gap:1.5rem;margin:1rem 0 0}
@media(min-width:48rem){.welcome{grid-template-columns:1fr 1.4fr;align-items:start}}
.welcome h1{font-size:clamp(1.9rem,5vw,2.5rem);margin-bottom:.25rem;overflow-wrap:anywhere}
.balance{margin:0}
.balance .big{font-family:var(--serif);font-size:2.5rem;font-weight:800;line-height:1.1;margin:.1rem 0}
.stack{display:flex;flex-direction:column;gap:.75rem}
@media(min-width:48rem){.stack{flex-direction:row;flex-wrap:wrap}}
.quick ul{display:flex;flex-wrap:wrap;gap:.2rem 1rem;list-style:none;margin:.75rem 0 0;padding:0}
.quick a{display:inline-flex;align-items:center;min-height:44px}
```

On phones `.stack .btn` fills the width (min-height 48px, already). Forced colours: `.btn` already has a border; `.balance` is a `.card` (border rule exists). Reduced motion: nothing animates.

## 5. Heading hierarchy

- h1: "Hi, {first name}" (one per view). Fallback if no name: "Welcome back".
- h2: "What do you want to do?"
- h2: "Open jobs" (id `open-jobs`)
- h3: each job title (`.ct` class kept). Today job titles are h2, siblings of "Open jobs"; change to h3 so the list sits under its heading. The same applies on `#/talent` (title h3 under a results h2, or keep h2 there if there is no section heading).
- The balance card has no heading; its label "Your credits" is a `p`. Do not add an h2 for it.
- Zero-credit note has no heading.
- When a search is active the page keeps the same h1; the results heading stays "Open jobs".

## 6. Landmarks and focus order

- Skip link, then `header` (brand, `nav aria-label="Main"`), then `main`. Inside main: `section.welcome` (named by the h1), `nav.quick aria-label="Your pages"`, `section aria-labelledby="open-jobs"` wrapping the search form (`role=search`, label "Filter jobs") and the list. Footer last.
- Tab order inside main follows the visual order: Buy credits, Post job, Post skills, Find people, My jobs, My applications, Credits, (zero note has no controls; its Buy credits is the same button in the balance card), Keyword, Location, Search, then each card's controls.
- The desktop order matches the reading order because balance is first in the DOM and on screen.
- After navigation the router focuses the h1 (existing behaviour). After a search submit the page re-renders; move focus to the "N jobs found" line (give it `tabindex="-1"`) so the person hears the result, not the greeting again.
- The result count stays `aria-live="polite"`.

## 7. Copy (plain, sentence case)

| Place | Text |
|---|---|
| h1 | Hi, Vishal |
| Balance label | Your credits |
| Balance number | 3 (number sits in `<strong class="credit">`; the label is read before it, and add `<span class="sr-only"> credits</span>` after it: "3 credits") |
| Balance line | 1 credit = 1 post or application. |
| Balance button | Buy credits |
| h2 | What do you want to do? |
| Action 1 (primary) | Post job |
| Action 2 | Post skills |
| Action 3 | Find people |
| Quick links | My jobs, My applications, Credits |
| Zero note | You have 0 credits. Buy 1 to post or apply. |
| Zero note, 1 credit left (optional, no alarm) | Last credit. Posting or applying uses it. |
| h2 | Open jobs |
| No results | No jobs match. Try a shorter keyword or clear the location. |
| Search error | State what failed and the fix, as in the design system. |

Naming decisions for the product owner (one word per action across the product):
- The R20 draft says "Post a job", "Post my skills", "Look for people". The design system forbids articles and the nav already says "Post job", "Post skills", "Find people". Use those three everywhere.
- "Buy credits" is the action (wallet h2 says "Buy credits"). `fail()` in app.js says "Add credits"; change it to "Buy credits".
- Nav says "Applications"; quick link says "My applications". Make the nav "My applications" too (it matches "My jobs"). Check it still fits on phones (nav wraps).
- Quick link "Credits" goes to `#/wallet`; the nav pill already says "3 credits". Keep the wallet page h1 as "Credits" so the link name and page name match.

Reading level: all lines are short, with words of one or two syllables.

## 8. States

| State | Balance block | Buttons | Extra |
|---|---|---|---|
| 2 or more credits | number, Buy credits secondary | Post job primary | none |
| 1 credit | same, line unchanged | same | optional "Last credit" note |
| 0 credits | number 0, Buy credits becomes the **primary** | Post job, Post skills, Find people all secondary | `.facts` note below quick links. Post job and Apply stay clickable; the form states the cost and the error says what to do |
| No name in profile | h1 "Welcome back" | | |
| Credits still loading (refresh) | do not show 0; render after `store.refresh()` (the router already awaits it) | | avoids a false zero-credit scare |
| No jobs yet at all | list area: "No jobs yet. Check back soon, or post your skills." with link Post skills | | |
| Search with no match | "No jobs match. Try a shorter keyword or clear the location." plus link "Clear search" to `#/` | | |

Rule: one primary button on the whole view. Normally Post job. At zero credits it is Buy credits. This keeps "next step" unambiguous and does not hide the other options.

The zero-credit note must not use colour alone: it has words, an amber left rule is decoration only.

## 9. Contrast notes (AAA, light and dark)

All text uses existing token pairs, so no new ratios are introduced. Approximate ratios:

| Pair | Light | Dark |
|---|---|---|
| --text on --bg / --card | 18:1 | 16:1 |
| --muted on --card | 9:1 | 11:1 |
| --muted on --surface (zero note, chips) | 8:1 | 9.5:1 |
| --primary link on --card | 8.7:1 | 10:1 |
| --primary-ink on --primary (button) | 8.7:1 | 10:1 |
| .secondary button text --primary on --card | 8.7:1 | 10:1 |
| --text on --surface (nav hover, credit pill) | 16:1 | 13:1 |

Rules for this screen:
- Credit number and zero note use `--text`, never `--warn`, `--bad` or `--dawn` text. Zero credits is information, not an error.
- The `.facts` amber left rule is decorative (about 1.3:1 on light surface). Meaning is carried by the words.
- Do not put `.muted` text on `--dawn`. Keep balance numbers off `--dawn`.
- Dark focus ring is `--dawn` (#fde68a), high contrast on `--bg`, `--card` and `--surface`; inside `.card` the 3px ring with 3px offset is not clipped (`.card` has no `overflow:hidden`; keep it so).
- QA verifies measured values with axe (AAA colour rule) in both schemes; the table is a design estimate.

## 10. Review of the current screens

### 10.1 Signed-out home (works, with fixes)

1. Hero gives two audiences one message and one primary: good. Keep.
2. "Pick your side" in How it works is jargon-ish and the three steps have no detail. Change to "Sign up", "Post a job or your skills", "Connect and track" or, more plainly, "Sign up free", "Post a job or skills", "Get replies". Keep 3 columns. (Do not say "free": credits cost money. Use "Sign up".) Final: "Sign up", "Post a job or your skills", "Get replies".
3. Hero art stacks below the text on phones, pushing the job list down about 300px. Hide `.hero-art` under 48rem (`display:none`; it is `aria-hidden`, decorative). Lets visitors reach jobs sooner.
4. "Browse jobs" is a link to the same route that scrolls and focuses "Open jobs": good. Make the link `href="#open-jobs"`-safe so it still works without script (currently `#/`, which does nothing without JS).
5. "Why a credit?" has one line of copy and a refund link: good. Add the credit price? No, currency varies; leave.
6. `Sign in / Sign up` in the nav is 4 tokens. Change to "Sign in" (the page offers sign up). The hero button still says "Sign up". Same action, same word: the page the button leads to must show both; give the signin h1 "Sign in or sign up".
7. Per-card "Sign in to apply" is 4 words. Use "Sign in".

### 10.2 Job list and filter

1. **Search button hack.** `style="margin-top:1.9rem"` plus an sr-only `<label for="go">Search</label>` on a button. The label on a button is wrong (the button's own text is its name) and the margin only works at one font size and breaks at 200% zoom or when the row wraps (button floats off its fields). Fix: remove the label and the inline style; make the filter a flex row aligned to the bottom.
   ```css
   #filter{align-items:flex-end}
   #filter .btn{margin-bottom:0}
   @media(max-width:39.99rem){#filter .btn{width:100%}}
   ```
   Because inputs and button are both 48px, bottoms line up at any zoom. On wrapped rows the button goes to its own line, full width on phones. Apply the same to `#/talent`. Same fix works for any form that reuses it.
2. **Lone card.** `.cards>.card:only-child{grid-column:1/-1}` is right. Also consider `.cards>.card:last-child:nth-child(odd)` only if a last-odd card looks lonely; we say no: a left-aligned last card is normal in a grid. Do not add it.
3. **Card titles are h2** beside the "Open jobs" h2. Make them h3 (section 5). Keep `.ct` for looks.
4. **Inline styles** elsewhere: `style="width:auto;min-height:44px"` on the currency select, `style="width:auto"` on the invite select, `style="font-weight:400"` on a label, `style="margin:0"` on h3. Move to classes when the file is next touched; not part of R20. Do not add any new inline style.
5. **Count line** "12 jobs found" is good. With a filter, also say what was searched if no results (see states).
6. **Actions bar**: Report is secondary left, Apply primary right: good. "Report" is one word with an aria-label naming the job: good. But "Apply" is the primary on every card, so a page of 10 jobs shows 10 primary buttons. Design-system rule says one primary per view. Decision: allowed inside repeated cards (it is the card's one action); document this exception in DESIGN-SYSTEM.md.
7. **Dates and package** are in the info list with sr-only names: good.
8. The 2-column grid from 48rem: good at 62rem max; text lines stay under 80 characters.
9. `.card` has `margin:0 0 var(--gap)` and `.cards>.card{margin:0}`: fine. The filter card and count sit above the grid at normal spacing: fine.

## 11. Design-system changes (developer edits DESIGN-SYSTEM.md in the same PR)

- Patterns: add "Signed-in home" (greeting h1, balance block, three actions, quick links, zero-credit note, then the job list) and state that the hero, How it works and Why a credit appear to signed-out visitors only.
- Buttons: add Buy credits, Find people, Post skills, My applications to the list of fixed names; "Add credits" is retired.
- Buttons: one primary per view, except one repeated per-card action (Apply, Invite) inside a card list; at zero credits Buy credits is the primary.
- Heading rule: card titles in a list are h3 under the list heading.
- Forms: filter forms align the submit button to the bottom of the fields (`align-items:flex-end`); no inline margin hacks; no label on a button.

## 12. Acceptance checklist (QA)

Functional
- [ ] Signed out at `#/`: hero, How it works, Why a credit, then Open jobs. Unchanged except the copy fixes in 10.1.
- [ ] Signed in at `#/`: no hero art, no How it works, no Why a credit text anywhere on the page.
- [ ] Signed in: h1 reads "Hi, {first name}"; exactly one h1.
- [ ] Balance shows the same number as the nav pill, in every case (0, 1, many). After posting or buying, the number updates on the next render.
- [ ] Buy credits goes to `#/wallet`. Post job, Post skills, Find people go to `#/post`, `#/looking`, `#/talent`. My jobs, My applications, Credits go to `#/myjobs`, `#/my`, `#/wallet`.
- [ ] Credits 0: Buy credits is the only filled button on the page apart from card Apply buttons; the note "You have 0 credits. Buy 1 to post or apply." is shown and announced politely (`role=status`). Credits 1 or more: no note (or the optional last-credit note at 1).
- [ ] Search by keyword and location works for signed-in members; the count line is focused after search; no jobs gives the "No jobs match" text with a Clear search link.
- [ ] One job in the list fills the full width; two jobs sit side by side at 48rem and up.
- [ ] Signed out then signing in or out switches the layout without a manual reload.

Headings and landmarks
- [ ] Outline is h1, h2 "What do you want to do?", h2 "Open jobs", then h3 per job. No skipped levels.
- [ ] Landmarks: header, nav "Main", main, nav "Your pages", search "Filter jobs", footer. No duplicate unnamed navs.

Accessibility (axe, AAA rules on, zero violations) at `#/` signed in with 0, 1 and 5 credits, light and dark
- [ ] Text contrast 7:1 everywhere including the balance block and note.
- [ ] Every control at least 44px tall and wide (Search, quick links, Buy credits).
- [ ] Keyboard only: Tab order is as in section 6; focus ring visible on every control in both schemes; no trap; Enter submits the filter.
- [ ] Screen reader: the balance is read as "Your credits, 3 credits" (no bare number).
- [ ] 320px wide: no sideways scroll; filter fields stack and Search is full width; long names wrap (test a 40-character name).
- [ ] 200% and 400% zoom: Search button stays beside or below its fields, never floats; nothing is clipped.
- [ ] `prefers-reduced-motion`: no motion beyond the existing rules.
- [ ] `forced-colors: active`: balance card and buttons have visible borders; focus visible.
- [ ] No new inline `style=` added; no new colour, font or radius.

Copy
- [ ] Button labels are 1 to 3 words, verb first, sentence case. The same names appear in the nav, the home and the wallet (Buy credits, never Add credits).
- [ ] No jargon: no "dashboard", "wallet balance", "top up", "onboarding".
