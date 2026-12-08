# Site totals strip and INR-only payments (R23)

Part 1 (the strip) was replaced on 2026-12-08 by two home-page cards, "Jobs" and "Applicants": see "Site totals" in `DESIGN-SYSTEM.md` and R23. Part 1 below is history only.

Status: design proposal for the developer. Follows `docs/design/DESIGN-SYSTEM.md`. No production code changed. The developer updates DESIGN-SYSTEM.md and `mobile-nav.md` in the same PR (section 9). Cost: one small read per visit (section 1.7); no new service.

Who this is for first: someone who just lost their job and is checking whether this board is alive and honest. The strip must reassure, not shout. Employers get the same line.

Memorable element for part 1: the **strip itself**: two plain facts on one calm line, nothing else. For part 2 it is **one price sentence** on the Credits page: "1 credit costs ₹10."

Tokens used: `--surface`, `--rule`, `--muted`, `--text`. No new colour, font, radius or motion.

---

## Part 1. Site totals ("Jobs posted", "Offers made")

### 1.1 Decision: where it goes

A slim strip **above** `header.site`, as a sibling, **not inside the header and not sticky**.

Why:
- R21 made the header one slim row under 78rem and sticky only from 78rem. Putting the strip inside the header would make the sticky header taller on desktop and break the `scroll-padding-top:7.5rem` guarantee (2.4.11). Outside and unstuck, it adds nothing to sticky height, so `scroll-padding-top` stays as is.
- It is still "at the top of every page, for everyone": it is the first thing on screen at scroll 0. It scrolls away on purpose; a pinned counter would take space from people who are reading jobs.
- It lives outside `<main>`, so route changes (hash) never re-render it: no repeated announcement, no flicker, no new read per page.
- Cost to mobile: the first screen moves down by one line (about 36px). The header row itself stays about 60px.

### 1.2 Wireframes

Mobile 390px (one row; about 36px tall)

```
+--------------------------------------+
| Jobs posted 1,240   Offers made 310  |  .stats, --surface, 0.95rem, centred
+--------------------------------------+
| [logo] SerioHire   (3 credits) [Menu]|  header.site (unchanged, not sticky)
+--------------------------------------+
| Hi, Vishal                           |
```

Mobile 390px, low numbers

```
| We have just opened. Be the first to post. |
```

Mobile 320px and 200% zoom: the two items wrap onto two short lines. That is fine: the strip is not sticky.

Desktop 1280px (strip scrolls away; header sticks)

```
|              Jobs posted 1,240     Offers made 310                |  .stats (centred)
| [logo] SerioHire  Jobs  Find people  Post job ... (3 credits) [Sign out] |  sticky header
```

Label is `--muted` regular weight; number is `--text` weight 800. The label comes first in both reading order and visual order (no CSS reordering).

### 1.3 Markup (`public/index.html`)

Directly after the skip link, before `header.site`:

```html
<section class="stats" id="stats" data-state="load" aria-label="Site totals">
  <dl id="stats-body">
    <div><dt>Jobs posted</dt><dd id="st-jobs"></dd></div>
    <div><dt>Offers made</dt><dd id="st-offers"></dd></div>
  </dl>
  <p id="stats-new" hidden>We have just opened. Be the first to post.</p>
</section>
```

- `section` with `aria-label` is a named region landmark. This keeps the content inside a landmark (axe `region` rule) without a visible heading (a heading before the page h1 would break heading order). Do not use `role=banner`; the real banner stays `header.site`.
- `dl` with `div` groups of `dt`/`dd` is valid and reads as "Jobs posted, 1,240".
- **Static text, not a live region.** No `aria-live`, no `role=status`. The values are written once at start-up, before most people reach them. A live region on every full page load would interrupt the page title announcement. The existing `#live` region is not used.
- **Reading order and skip link.** DOM order: skip link, totals, header, main. The skip link stays first and still targets `#main`; it skips the totals along with the nav (they are not essential repeated content). The strip has no focusable element, so Tab order is unchanged and nothing can sit under the sticky header.
- No `tabindex`, no link, no button, no tooltip. It is not interactive.

### 1.4 States and copy (honest numbers)

One threshold constant: `STATS_MIN = 1`, applied to each number on its own.

| Data | Shows |
|---|---|
| Jobs 1,240 and offers 310 | `Jobs posted 1,240`   `Offers made 310` |
| Jobs 42, offers 3 | `Jobs posted 42` only (the offers item is `hidden`; a small number is not shown) |
| Jobs 0 and offers 0 | `We have just opened. Be the first to post.` (the `dl` is `hidden`) |
| Offers 12, jobs 6 | `Offers made 12` only |
| Load fails, bad data (not a whole number 0 or more) | Strip is removed (`data-state="off"`, `display:none`). No error text: totals are a nicety, not a task. |

Rules:
- Labels are exactly "Jobs posted" and "Offers made". There is no "hired" status, so we never write hired, placed or success. Do not write "jobs filled".
- Numbers are totals ever, not "right now". "Jobs posted" counts real, paid posts that were not removed. "Offers made" counts applications that reached the Offered status, once each. PO confirms these definitions in REQUIREMENTS.md; the architect confirms how the counts are kept (section 1.7).
- Sentence case. The low-state line is 8 words (voice rule: 12 or fewer). It is a statement, not a button; no new button label.
- Never show 0. Never show a number with a plus sign, "k" or "m" (1,240, not 1.2k).

Number format: `new Intl.NumberFormat('en-IN').format(n)`. That gives 1,240 and 1,23,456 (lakh grouping). Fixed `en-IN` for everyone while we are INR-only (part 2); it does not follow the browser locale, so the text matches the rupee prices.

### 1.5 No layout shift while loading

- The markup ships in the HTML with both labels and empty `dd`s. While `data-state="load"` the strip is `visibility:hidden` (hidden from sight and from assistive technology, but its box keeps its size). So the 36px (one line) is already reserved on first paint.
- `dd` has `min-width:3ch` so an empty slot already has a number's rough width: the wrap decision at 320px is almost the same before and after.
- When data arrives, JS writes the text and sets `data-state="ready"`. No height changes at 390px and wider for normal numbers. Reduced motion needs nothing extra: there is no fade, no count-up, no transition. The text simply appears.
- The only allowed shift: the strip collapses on load failure (`off`), or at 320px or 200% zoom when the real numbers wrap differently from the placeholder. Both are rare; QA records them but they do not fail the gate.
- Fetch once at start-up, not on `hashchange`. Cache in `sessionStorage` for 10 minutes so a refresh or back-forward does not read again.

### 1.6 CSS (about 9 lines; tokens only; reuses `.sr-only`-free, no new component)

```css
/* R23 site totals strip (docs/design/public-counter-and-inr.md) */
.stats{background:var(--surface);border-bottom:1px solid var(--rule);color:var(--muted);font-size:.95rem;line-height:1.5;min-height:2.25rem;padding:.35rem 1rem}
.stats dl,.stats p{display:flex;flex-wrap:wrap;justify-content:center;gap:0 1.5rem;margin:0;max-width:none}
.stats div{display:flex;gap:.4rem}
.stats dd{margin:0;min-width:3ch;color:var(--text);font-weight:800;font-variant-numeric:tabular-nums}
.stats [hidden]{display:none}
.stats[data-state="load"]{visibility:hidden}
.stats[data-state="off"]{display:none}
```

- `.stats p` and `.stats dl` share the flex rule so the low-state sentence is centred the same way. (Existing `p{max-width:68ch}` is reset by `max-width:none` so centring works.)
- No sticky, no z-index, no transition, no animation. Nothing to add to the reduced-motion block. Forced colours: the 1px bottom border becomes a system colour automatically; background is dropped; text uses system colours. QA verifies. Add nothing.
- Target size: not interactive, so 44px does not apply. Do not add a link to it.

### 1.7 JS and data (for developer and architect)

```js
const STATS_MIN = 1, nf = new Intl.NumberFormat('en-IN');
async function renderStats() {
  const el = $('stats');
  try {
    const s = await store.siteStats();                 // { jobsPosted, offersMade }, whole numbers 0 or more
    if (![s.jobsPosted, s.offersMade].every(Number.isInteger) || s.jobsPosted < 0 || s.offersMade < 0) throw 0;
    const j = s.jobsPosted >= STATS_MIN, o = s.offersMade >= STATS_MIN;
    $('st-jobs').textContent = nf.format(s.jobsPosted); $('st-jobs').parentElement.hidden = !j;
    $('st-offers').textContent = nf.format(s.offersMade); $('st-offers').parentElement.hidden = !o;
    $('stats-body').hidden = !(j || o); $('stats-new').hidden = j || o;
    el.dataset.state = 'ready';
  } catch { el.dataset.state = 'off'; }
}
renderStats();
```

- `store.siteStats()` reads one public document (suggested `stats/public`, two integers). Anyone, signed in or not, may read it. Counters are written only by Cloud Functions (triggers on job create and on application status change to Offered); the browser never writes them. The demo store counts its own local data. This design does not touch functions or rules; the architect and security-reviewer own that part.
- Cost: one document read per visitor per 10 minutes. Architect confirms against the cost guardrail.

---

## Part 2. INR-only payments

### 2.1 One config flag

In `public/js/currency.js`, one exported constant:

```js
// R23: while false, the site is INR only: no display-currency picker, no currency fields, payments in rupees.
export const MULTI_CURRENCY = false;
```

Everything below reads this one value. Flip it to `true` and the old behaviour returns, with no markup rewrite. Keep `RATES`, `ALL_CURRENCIES`, `convert`, `packsFor` and the USD packs; they are simply unreachable while false.

| Place | While `MULTI_CURRENCY` is false | When true |
|---|---|---|
| `viewerCurrency()` | returns `'INR'` | detects region / saved choice (today) |
| `money()` | formats with locale `en-IN` (₹, lakh grouping) | browser locale (today) |
| `renderNav()` | no `#vc` select and no `<li>` for it; no refocus code | select as today |
| Post job and Post skills forms | no Currency select; the code sends `currency: 'INR'` | select as today |
| `/wallet` | no "Pay in" select, no conversion note; `payCur = 'INR'` | as today |
| Home fine print | adds the price sentence (2.3) | unchanged |

### 2.2 Nav after removal

The select was the last item in the nav list, so removal is clean and shortens both layouts.

Mobile panel, signed in (7 rows, was 8): Jobs, Find people, Post job, Post skills, My jobs, My applications, Sign out.
Mobile panel, signed out (2 rows, was 3): Jobs, Sign in.

```
+--------------------------------------+
| [logo] SerioHire   (3 credits) [Menu]|
+--------------------------------------+
| Jobs                                 |
| Find people                          |
| Post job                             |
| Post skills                          |
| My jobs                              |
| My applications                      |
| (A) Sign out                         |
+--------------------------------------+
```

Desktop 78rem and up, signed in:

```
| [logo] SerioHire   Jobs  Find people  Post job  Post skills  My jobs  My applications | (3 credits) [A Sign out] |
```

- Nothing else moves. Sign out is now the last item, so keep its existing look. The credits pill keeps its left rule.
- Keep the R21 CSS for `select.vc` and `nav li:has(select)`: it is a few lines and returns with the flag. Do not delete it.
- The "Change currency keeps the panel open and focus on the select" behaviour in `mobile-nav.md` no longer applies while the flag is false.
- Dead rows the developer must remove from e2e tests: any test that reads `#vc` or "Display currency".

### 2.3 Credits (Wallet) page and prices

Rupee symbol ₹ everywhere (never "Rs", never "INR" as a label in prose). Whole rupees, no ".00".

Wireframe 390px:

```
Credits                                   h1
You have 3 credits.                       p
1 credit costs ₹10.                       p   (the one price sentence)
Each post or application uses 1 credit.   p.muted

Buy credits                               h2
+----------------------------------+
| 1 credit                         |  .card (existing grid two)
| ₹10                              |
| [Pay ₹10]                        |
+----------------------------------+
| 5 credits                        |
| ₹45  (₹9 each)                   |
| [Pay ₹45]                        |
+----------------------------------+
| 20 credits                       |
| ₹160  (₹8 each)                  |
| [Pay ₹160]                       |
+----------------------------------+
Pay with UPI, cards or netbanking.        p.muted
History ...
Payments use Razorpay.                    p.muted
```

Copy and rules:
- Replace the old line ("You have N credits. Each job post, application or "looking for work" post uses 1 credit.") with two short lines: "You have N credits." and "1 credit costs ₹10." plus the muted "Each post or application uses 1 credit." (Post skills is a post.)
- Remove the "Pay in" label and select, the "About ₹x for y credits in <cur>; your bank converts it." line, and "UPI works with INR only." Replace with one muted line: "Pay with UPI, cards or netbanking."
- Pack cards keep today's structure. Show "(₹9 each)" only for packs of 2 or more credits (today the 1-credit pack repeats "(₹10 each)"; drop that).
- Buttons stay "Pay ₹N" (verb first, 2 words, same everywhere). The visible text is the name, so no `aria-label` on it (2.5.3). The card `h3` ("5 credits") gives context.
- Home visitor fine print: "1 credit per post or application." becomes "1 credit per post or application. A credit costs ₹10." (still one fine-print line; check it fits at 320px without sideways scroll).
- The signed-in balance block keeps "1 credit = 1 post or application." No price there: the Buy credits action is next to it and the Credits page carries the price.
- Error for a failed payment keeps the existing pattern (what happened, what to do). Do not touch the payment code.

### 2.4 Forms: the "Currency" select

Post job (`#cur`, around line 236) and Post skills (around line 131): while INR-only, **remove the select** and fix the field label so the unit is plain:

- Label: "Expected package <span class="hint">(₹ per year, optional)</span>". The existing hint is "(per year, optional)"; add the rupee sign.
- Submit `currency: 'INR'` from a constant, not from a hidden input a person could edit.
- A one-option select is a useless extra stop for keyboard and screen-reader users, so do not keep it as a disabled select.

International posters see ₹ figures. That is the intended trade-off of INR-only; say nothing extra on the form.

### 2.5 "listed as" conversion text on job cards

`pkg(j)` today: if the viewer currency differs from the job's currency, it shows "≈ ₹X (listed as $Y)".

Recommendation: **leave `pkg()` code unchanged.** With the flag off, `viewerCurrency()` is always INR, so:
- New jobs (always INR) show a plain "₹X". The "listed as" text never appears for them.
- Older jobs saved in another currency still show "≈ ₹X (listed as $Y)". That is honest and keeps old posts understandable. The static `RATES` are approximate, and `tidy()` already rounds to 3 digits and marks the value with "≈".
- If the owner wants zero legacy text, the PO can migrate or retire non-INR posts later. That is data, not UI. Do not hide the original amount: dropping it would misstate what the poster wrote.

The Find people cards (`money(t.expected, t.currency)`) show the person's own currency without conversion; leave as is.

---

## 3. Contrast (AAA, light and dark)

All pairs are existing tokens. Approximate; QA confirms with axe (AAA colour rule) in both schemes.

| Pair | Light | Dark |
|---|---|---|
| `--muted` on `--surface` (labels, low-state line) | about 9:1 | about 10:1 |
| `--text` on `--surface` (numbers) | about 16:1 | about 13:1 |
| `--rule` border under the strip | decorative, not text | decorative |

## 4. Reduced motion

No count-up, no fade-in, no transition on the strip. The values are plain text written once. No change to the reduced-motion blocks.

## 5. Design-system changes (developer edits DESIGN-SYSTEM.md in the same PR)

- Patterns: add **Site totals** (`.stats` strip above the header, not sticky, outside `main`; static text with `aria-label="Site totals"`, not a live region; labels "Jobs posted" and "Offers made"; each number hidden at 0; low state "We have just opened. Be the first to post."; numbers formatted with `en-IN`; space reserved so nothing shifts).
- Patterns, Mobile header: remove "Display currency" from the panel lists; note the select returns only when `MULTI_CURRENCY` is true.
- Patterns, Forms: add "While INR-only there is no currency choice; prices read ₹N."
- Voice or Buttons: "Pay ₹N" is the payment label; prices use ₹ and whole rupees.
- Do not: no count-up or animated numbers; no "hired", "placed" or "filled" labels while we have no such status; no counter pinned inside the sticky header.
- `mobile-nav.md`: add one line at the top of section 3: "R23: the Display currency row is removed while `MULTI_CURRENCY` is false."

## 6. Acceptance checklist (QA)

Placement and structure
- [ ] The strip is the first thing after the skip link, above `header.site`, on every route, signed in and out.
- [ ] It is not sticky. At 1280px the sticky header height is unchanged from before this change; `scroll-padding-top` still clears it. No focused control is ever under the header.
- [ ] At 390px signed in: the strip is one line (about 36px) and the header is still one row of 64px or less.
- [ ] At 320px and 200% zoom: the strip wraps, nothing is clipped, no sideways scroll.
- [ ] It is a named region ("Site totals"), not `role=banner`, not `aria-live`, not `role=status`. The h1 is still the first heading.
- [ ] Tab order is unchanged (no focusable element in the strip). The skip link is still first and lands on the main content.
- [ ] Changing route (hash) does not re-render the strip or re-announce it.

Numbers and copy
- [ ] Labels read exactly "Jobs posted" and "Offers made"; a screen reader reads "Jobs posted, 1,240".
- [ ] 1,240 shows as 1,240; 123456 shows as 1,23,456.
- [ ] Jobs 0, 5, 9: low-state line shows; no number shows. Jobs 10: "Jobs posted 10" shows.
- [ ] Offers 3 with jobs 42: only "Jobs posted 42" shows (no "Offers made 0", no empty label).
- [ ] Bad data or a failed read: the strip disappears; the page still works; no error text; no console error.
- [ ] The word "hired" does not appear anywhere.

Loading
- [ ] With the data delayed 3 seconds: no layout shift at 390px and 1280px (layout shift score 0 for the strip); no placeholder text or "0" is ever visible or announced.
- [ ] Counts are read at most once per 10 minutes per visitor (check network).
- [ ] `prefers-reduced-motion`: no animation, no count-up. Normal motion: still none.

Accessibility (axe with AAA rules on, zero violations, light and dark, 320px, 390px, desktop)
- [ ] Contrast 7:1 for labels and numbers on `--surface`.
- [ ] `forced-colors: active`: text and bottom border visible in system colours.
- [ ] No new inline `style=`; no new colour, font or radius.

INR-only
- [ ] No "Display currency" label or select anywhere (header, mobile panel, desktop nav), signed in or out. The mobile panel has 7 rows signed in, 2 signed out.
- [ ] Desktop 1280px nav: Sign out is last; no gap or empty list item where the select was.
- [ ] Credits page: no "Pay in" select; shows "1 credit costs ₹10."; packs show ₹10, ₹45 (₹9 each), ₹160 (₹8 each); buttons read "Pay ₹10", "Pay ₹45", "Pay ₹160"; no mention of USD, "your bank converts" or "UPI works with INR only".
- [ ] Prices use the rupee symbol and whole numbers in every place a price appears.
- [ ] Post job and Post skills: no Currency select; label says "(₹ per year, optional)"; the saved record has currency INR.
- [ ] A job saved earlier in USD shows "≈ ₹X (listed as $Y)"; a new job shows only "₹X".
- [ ] Setting `MULTI_CURRENCY = true` brings back the select, the "Pay in" choice, and region detection with no other code change (unit test for `viewerCurrency()` both ways).
- [ ] Existing e2e tests that used `#vc` are updated, not skipped.

## 7. Decisions the developer must know

1. The strip is above the header and not sticky. Do not move it inside `header.site`.
2. Static text, not a live region. Fetch once at start-up, cached for 10 minutes.
3. Hide each number at 0 (owner decision: real small numbers show from 1) (`STATS_MIN = 1`). Never show 0.
4. `en-IN` grouping for the totals and, while INR-only, for all money.
5. One flag, `MULTI_CURRENCY` in `currency.js`, controls the nav select, form selects, the Wallet "Pay in" choice, `viewerCurrency()` and `money()`.
6. Leave `pkg()` as is; it shows "listed as" only for old non-INR jobs.
7. Open items for others (outside design): architect to approve the stats document and its Cloud Function writers; security-reviewer to review the public read; PO to confirm "Jobs posted" and "Offers made" definitions and to update CLAUDE.md and REQUIREMENTS.md, which still say international users see their local currency; owner to confirm Razorpay accepts international cards for INR payments, since international users now pay in rupees. We do not touch payments code.
