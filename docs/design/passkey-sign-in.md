# Passkey sign-in (R25)

Status: design proposal for the developer. Follows `docs/design/DESIGN-SYSTEM.md`. No production code changed. Where this file changes a pattern, the developer updates DESIGN-SYSTEM.md in the same PR (section 12). Cost: none (no new service, no extra read on the sign-in page; the Security page reads the member's own passkey list once).

## 1. Who this is for

Someone who has just lost their job. They sign in on a phone, tired, often to reach one thing: a job or their applications. A password is not an option for us, and waiting for an email link costs them a minute and a mail app. A passkey means one touch. The page must never make them feel locked out: the email link is always there, always works, and every error says so.

One memorable element per screen:
- Sign in: the single **Use passkey** button above the email form.
- Security: the **passkey list** (name, added, last used) with the add form above it.

## 2. Plan in one paragraph

- `SIGNIN_METHODS` in `public/js/config.js` gains `'passkey'`. It is shown only when it is enabled **and** the browser can do passkeys (`window.PublicKeyCredential` exists). If not, the page is exactly today's page (no message, no gap). Launch default stays email only until the owner turns it on.
- Sign in (`#/signin`): Use passkey on top, a divider, then the email form. Send link becomes secondary while Use passkey is shown (same rule as Use Google today).
- Security (`#/security`, new, signed in only, only when `passkey` is enabled): add a passkey, see the list, remove one. Reached from a new quick link "Security" on the signed-in home. The R21 Menu panel and the header do not change.
- Nudge: one dismissible block on the signed-in home, shown at most once per device, never blocking.

Tokens used: `--text`, `--muted`, `--card`, `--surface`, `--rule`, `--border`, `--primary`, `--primary-ink`, `--bad`, `--dawn` (the existing `.facts` rule), `--focus`. No new colour, font, radius or icon.

## 3. Wording rules for this feature

- Say "passkey". Never "WebAuthn", "authenticator", "credential", "FIDO", "biometric", "public key", "assertion".
- Say "fingerprint, face or screen lock" (that order, always) when explaining what unlocks it.
- Buttons follow the 1-2 word rule. The owner's phrase "Sign in with a passkey" is 5 words, so the button is **Use passkey** (same shape as the existing Use Google). The owner's phrase "Use fingerprint or face next time" is kept as the nudge line, not a button.
- Same word for the same action across the flow:

| Action | Label | Where |
|---|---|---|
| Sign in with a passkey | Use passkey | Sign in |
| Send the email link | Send link | Sign in (unchanged) |
| Create a passkey | Add passkey | Security, nudge |
| Delete a passkey | Remove | Security |
| Back out of delete | Keep | Security confirm |
| Hide the nudge | Dismiss | Home |

"Delete" is never used; "Remove" only. Page and link name: "Security".

## 4. Sign in (`#/signin`)

### 4.1 Wireframes

Mobile 390px (one column, existing `.card.signin`):

```
+--------------------------------------+
| [logo] SerioHire   (3 credits) [Menu]|
+--------------------------------------+
| Sign in or sign up                   |  h1
|                                      |
| +----------------------------------+ |  .card.signin
| | (error line, role=alert)         | |  #err, empty = no space
| | (status line, role=status)       | |  #msg
| | [ Use passkey                  ] | |  .btn (primary), full width
| | Uses your fingerprint, face or   | |  .muted, aria-describedby of button
| | screen lock.                     | |
| |                                  | |
| | ------------- or -------------- | |  .or (aria-hidden)
| |                                  | |
| | Email                            | |
| | [............................  ] | |  autocomplete conditional (4.5)
| | Name (new accounts only)         | |
| | [............................  ] | |
| | [ Send link                    ] | |  .btn.secondary
| |                                  | |
| | No password needed. We never     | |  .muted (existing)
| | post anything.                   | |
| +----------------------------------+ |
+--------------------------------------+
```

Desktop 1024px: same single card, `main` width as today (no second column; a sign-in screen must not make people hunt).

Browser cannot do passkeys, or `passkey` not enabled: no button, no divider, no hint. Send link is primary again. Nothing else changes.

### 4.2 Heading outline

- h1 "Sign in or sign up" (unchanged, one per view).
- No h2 inside the card. The two methods are two groups of controls under one h1; adding headings would add noise to a four-control page.

### 4.3 Focus order and live regions

Tab order: Skip link, header (brand, credits, Menu), Use passkey, Email, Name, Send link, footer. DOM order is the visual order. The error and status lines come first in the card but hold no controls.

- `#err` stays `role="alert"` (errors, spoken at once). `#msg` stays `role="status"` (progress and success, spoken politely). Both exist in the DOM from first render (empty), so announcements work. Reuse the existing ids; the passkey code writes to the same two lines. Do not add a third live region.
- Route change: router focuses the h1 as today.

### 4.4 States and copy

| State | What the person sees | Live region | Focus |
|---|---|---|---|
| Idle | Use passkey button and hint | none | h1 on arrival |
| Waiting for the device prompt | Button stays (label unchanged), `aria-busy="true"`, `aria-disabled="true"`, dimmed like `.btn:disabled`. Status line: "Waiting for your device. Use your fingerprint, face or screen lock." Email form stays usable | `#msg` polite | Stays on Use passkey (see note below) |
| Cancelled or timed out | Button returns to normal. Error: "Passkey sign-in did not finish. Try again, or use the email link below." | `#err` alert | Stays on Use passkey |
| No passkey found | Error: "We could not find a passkey for this device. Use the email link below. After you sign in, you can add a passkey." | `#err` alert | Stays on Use passkey; Email is the next Tab stop |
| Not recognised by the server | Same text as "No passkey found". One message, so a response never differs by account | `#err` alert | Stays |
| Network or server error | "Something went wrong on our side. Try again, or use the email link below." | `#err` alert | Stays |
| Success | Router goes to `#/` | `say('Signed in.')` via the existing `$live` | h1 "Hi, name" (router) |

Rules behind the table:
- **Do not use the `disabled` attribute on Use passkey while waiting.** A disabled focused button drops keyboard focus to the page body in most browsers, and the device prompt then returns focus nowhere. Use `aria-disabled="true"` plus `aria-busy="true"`, ignore clicks while set, and keep focus on the button. This is a deliberate exception to "Disabled while a request runs" in the design system; the intent (no double submit, spoken status) is kept. CSS: add `.btn[aria-disabled="true"]` to the existing `.btn[disabled]` rule.
- **No account enumeration.** Use passkey asks for no email, so it cannot reveal whether an address has an account. The same text is shown whenever sign-in with a passkey fails for any account-related reason ("We could not find a passkey for this device"). Never say "no account", "wrong email" or "this email has no passkey". The email form keeps today's behaviour (it sends a link or creates an account; the reply is the same line for both).
- The browser's own prompt does not tell us "cancelled" apart from "no passkey on this device" (both come back as one refusal). Treat that refusal as **cancelled** wording. Use the "no passkey found" wording only when the server cannot match the passkey the device returned.
- Do not set a short timeout on the prompt (AAA 2.2.6: no timeouts). Leave it to the browser or set it long (several minutes).
- Do not remember the email or show "Welcome back, Name" before sign-in. That would reveal an account.
- Errors never apologise and never blame the person.

### 4.5 Autofill suggestion on the email field (optional, recommended)

If `PublicKeyCredential.isConditionalMediationAvailable()` is true, add `webauthn` to the Email field's `autocomplete` (for example `username webauthn`; use whichever token form passes axe `autocomplete-valid`) and start one conditional request with an `AbortController`. The browser then offers saved passkeys in its own autofill list when the person taps the field. It is a shortcut only: the visible Use passkey button is still the main path, because the autofill list is the browser's UI and some people never open it.

Rules:
- Abort the conditional request before starting the button's request, and when leaving the route (one pending request at a time).
- It must not move focus, show text or change layout. If the person picks a passkey, handle it as the Success row in 4.4.
- If it errors silently, do nothing. No message for a background request.
- The browser draws that list; we cannot style it. Check it is operable by keyboard (arrow keys and Enter are the browser's job) and do not rely on it for anything.
- If it makes the first release larger, drop it. The page is complete without it.

### 4.6 Forced colours, motion

Use passkey is a `.btn` (border exists; forced-colours rule already gives it `ButtonText`). Waiting state is also told in words, not only by dimming. No animation, no spinner. Reduced motion: nothing to add.

## 5. Security page (`#/security`)

### 5.1 Where it lives

- A fourth link in the signed-in home quick links: **My jobs, My applications, Credits, Security** (`nav.quick`, `aria-label="Your pages"`). No new item in the header, the R21 Menu panel or the footer. The Menu panel is already at 9 rows with the currency row; it must not grow.
- Also reached from the nudge (section 7) and from the passkey success message on Sign in is not needed.
- Route: signed out goes to `#/signin`. When `passkey` is not enabled in `SIGNIN_METHODS`, the link is not shown and `#/security` redirects to `#/`.
- The page title is "Security". The h1 matches the link name.
- Tap order on the quick links wraps on a phone (existing `.quick ul` flex wrap); four short words fit on one or two lines at 390px.

### 5.2 Wireframes

Mobile 390px, no passkeys yet (empty state):

```
+--------------------------------------+
| Security                             |  h1
| Sign in with your fingerprint, face  |  p (lead, 12 words or fewer)
| or screen lock.                      |
|                                      |
| Add a passkey                        |  h2
| +----------------------------------+ |  form.card
| | (error line, role=alert)         | |  #pk-err
| | Name (optional)                  | |  label, hint in label
| | [ My phone ...................  ] | |  maxlength 40, autocomplete off
| | Adding a passkey is free. It     | |  .muted (cost before button)
| | does not use credits.            | |
| | [ Add passkey                  ] | |  .btn (the one primary)
| +----------------------------------+ |
|                                      |
| Your passkeys                        |  h2 (id=pk-list, tabindex -1)
| (status line, role=status)           |  #pk-msg
| +----------------------------------+ |  .facts, empty state
| | You have no passkeys yet.        | |
| | You can always sign in with an   | |
| | email link.                      | |
| +----------------------------------+ |
+--------------------------------------+
```

Mobile 390px, two passkeys, one in confirm:

```
| Security                             |  h1
| Add a passkey                        |  h2 (form as above)
| Your passkeys                        |  h2
| +----------------------------------+ |  .cards > article.card.item
| | Work phone                       | |  h3.ct
| | [cal] Added 2 Dec 2026           | |  dl.info (sr-only dt "Added")
| | [cal] Last used 6 Dec 2026       | |  or "Not used yet"
| | ------------------------------   | |
| | [ Remove                       ] | |  .btn.secondary (aria-label
| +----------------------------------+ |   "Remove passkey Work phone")
| +----------------------------------+ |
| | Home laptop                      | |
| | [cal] Added 20 Nov 2026          | |
| | [cal] Last used Not used yet     | |
| | ------------------------------   | |
| | Remove Home laptop? You can add  | |  confirm replaces the .actions bar
| | it again later.                  | |  (same card, no dialog)
| | [ Keep ]            [ Remove ]   | |  both .btn.secondary
| +----------------------------------+ |
```

Desktop 1024px: h1 and lead on top, then a two-column area is not needed. Add form is a card at full `main` width (inputs stay at the 48px height; the name field is not stretched wider than 40rem: `max-width:40rem` is not needed if the card is `main`'s 62rem, but lines stay under 80 characters because the form has one short line). The passkey list uses the existing `.cards` grid: two cards side by side from 48rem, a lone card fills the width.

```
| Security                                                              |
| Sign in with your fingerprint, face or screen lock.                   |
| Add a passkey                                                         |
| +-------------------------------------------------------------------+ |
| | Name (optional)  [ My phone ..................... ]  [Add passkey] | |  .row, button aligned to bottom
| | Adding a passkey is free. It does not use credits.                 | |
| +-------------------------------------------------------------------+ |
| Your passkeys                                                         |
| +--------------------------------+ +--------------------------------+ |
| | Work phone    ...      Remove  | | Home laptop    ...     Remove  | |
| +--------------------------------+ +--------------------------------+ |
```

The add form uses `.row`/`.grow` as the filter form does (button aligns bottom, full width under 40rem). The cost line sits above the row inside the card; put it before the row so it is read before the button.

### 5.3 Heading outline

- h1 "Security"
- h2 "Add a passkey"
- h2 "Your passkeys" (count is not in the heading; a status line says "2 passkeys")
- h3 each passkey name (`.ct`)

No skipped levels. The page has no other headings.

### 5.4 Focus order and where focus goes

Tab order: Skip link, header, Name, Add passkey, then each card: Remove (or Keep, Remove when confirming), footer.

| Event | Result | Focus |
|---|---|---|
| Arrive | Router | h1 |
| Not supported (browser cannot do passkeys) | The add form is replaced by a `.facts` note (see copy). The list still shows (so members can remove old ones) | h1 |
| Choose Add passkey, device prompt open | Button `aria-disabled` + `aria-busy`; status "Waiting for your device. Use your fingerprint, face or screen lock." | stays on Add passkey |
| Added | List re-renders; name field cleared; status "Passkey added. Next time, choose Use passkey on the sign-in page." | the new card's h3 (`tabindex="-1"`) |
| Cancelled | Error above the button "Nothing was added. Choose Add passkey to try again." (`#pk-err`, alert) | stays on Add passkey |
| Already on this device | Error "This device already has a passkey for you. Remove it first, or add one on another device." | stays on Add passkey |
| Choose Remove | The card's action bar is replaced by the confirm row (text plus Keep, Remove). Not a dialog: no overlay, no trap | Keep (the safe choice) |
| Keep, or Escape | Confirm row closes, Remove returns | that card's Remove |
| Confirm Remove | Card removed; status "Passkey Work phone removed." If it was the last: status adds "You can still sign in with an email link." and the empty state shows | h2 "Your passkeys" |
| Remove fails | Error in `#pk-err`: "We could not remove it. Try again." The confirm row stays | Remove (the confirm one) |
| List fails to load | `.facts` note "We could not load your passkeys. Reload the page to try again." (role=alert once) | h1 |

Live regions on this page: `#pk-err` (role=alert, above the add button, empty until needed), and `#pk-msg` (role=status, under the "Your passkeys" heading, empty until needed). Both exist from first render. No toast.

While a Remove is running: the confirm Remove button gets the same `aria-disabled` + `aria-busy` treatment, with a status "Removing passkey." Do not use `disabled` (focus would be lost).

### 5.5 Copy

| Place | Text |
|---|---|
| h1 | Security |
| Lead | Sign in with your fingerprint, face or screen lock. |
| h2 | Add a passkey |
| Label | Name <span class="hint">(optional)</span> |
| Placeholder | My phone |
| Cost line | Adding a passkey is free. It does not use credits. |
| Button | Add passkey |
| h2 | Your passkeys |
| Empty state | You have no passkeys yet. You can always sign in with an email link. |
| Count status (after load, after change) | 2 passkeys (singular "1 passkey") |
| Card facts | Added 2 Dec 2026 ; Last used 6 Dec 2026, or Not used yet |
| Remove button aria-label | Remove passkey {name} |
| Confirm text | Remove {name}? You can add it again later. |
| Confirm, last passkey | Remove {name}? This is your last passkey. You can still sign in with an email link. |
| Unsupported browser | This browser cannot use passkeys. Try another browser or device. Email links still work. |
| Default name when blank | Passkey 1, Passkey 2 (next free number) |

Dates: day, short month, year ("2 Dec 2026"), `en-IN`. Never numeric-only dates (ambiguous). Names are user text: escape with `esc()`, wrap long words (`overflow-wrap:anywhere` on `.ct`; test a 40-character name at 320px).

Reading level: all lines are short, with words of one or two syllables.

## 6. Components: reuse and new

| Part | Reuse | New |
|---|---|---|
| Sign in layout | `.card.signin`, `.or`, `.btn`, `.btn.secondary`, `.muted`, `#err`, `#msg` | none |
| Add form | `form.card`, label and hint, `.row`, `.grow`, `.btn`, `.muted`, `.error` | none |
| List | `.cards`, `article.card.item`, `.ct`, `dl.info` (calendar icon), `.actions`, `.btn.secondary` | none |
| Confirm row | `.actions` inside the card, plain `<p>` before it | none |
| Empty state, unsupported and error notes | `.facts` | none |
| Nudge | `.facts`, `.btn.secondary`, `.actions` | none |
| Busy button | `.btn[disabled]` look | add selector `.btn[aria-disabled="true"]` to that one rule |

New CSS: one selector added to an existing rule. Optional: `.ct{overflow-wrap:anywhere}` if not already covered by `.welcome h1`-style rules. No new colour, font, radius, icon or inline `style=`.

The confirm row reuses the calendar icon rows; no new icon. A `key` icon is not added (icons never carry meaning alone and the set is fixed).

## 7. Nudge after sign-in

Where: the signed-in home (`#/`), directly below `nav.quick`, above "Open jobs". It never appears on the sign-in page, the wallet, a form or any page where the person is mid-task, and never as a modal, banner over content, toast or focus move.

```
+----------------------------------+
| Use fingerprint or face next     |  .facts, p > strong
| time                             |
| Add a passkey. It takes a few    |
| seconds.                         |
| [ Dismiss ]       [ Add passkey ]|  .actions (Add passkey last, secondary look; Dismiss secondary)
+----------------------------------+
```

Rules:
- Show only when: `passkey` enabled, the browser supports passkeys, the person signed in **with the email link** this session, and this device has no "nudge done" flag. Do not show after a passkey sign-in.
- "Shown once" is per device: set the flag (a `localStorage` key) when Dismiss or Add passkey is chosen. It never comes back on that device. Do not nag on later visits. Do not store the flag on the server (no extra write, no cost).
- Not a live region on load (a polite status that appears with the page would interrupt the greeting). It is plain content in the page flow, a `.facts` block, no `role`.
- The zero-credit note wins. At 0 credits the zero note shows and the nudge waits (one calm note at a time); it appears on a later visit.
- Both buttons are secondary (one primary per view: Post job, or Buy credits at zero credits).
- Dismiss: the block is removed, `#pk-msg`-style announcement is not needed; set focus to the **Security** quick link (the element just above, so focus does not jump to the top). Say "Reminder dismissed." through the existing `say()`.
- Add passkey in the nudge is a link styled as `.btn.secondary` to `#/security` (it goes to a page, so it is a link). The Security page does not auto-start the device prompt: the person chooses Add passkey there. The name field is focused after the h1 by Tab only (no autofocus).
- Aria: the block is named by its strong line. Use `<section aria-labelledby="pk-nudge-h">` with the strong line as `<p id="pk-nudge-h">` (not a heading, so the outline stays h1, h2, h2, h3).

## 8. Contrast (AAA, light and dark)

All pairs are existing tokens; none is new.

| Pair | Light | Dark |
|---|---|---|
| --text on --card (headings, names, status) | 18:1 | 16:1 |
| --muted on --card (hints, cost line, dates) | 9:1 | 11:1 |
| --muted / --text on --surface (`.facts`, nudge, empty state) | 8:1 / 16:1 | 9.5:1 / 13:1 |
| --primary-ink on --primary (Use passkey, Add passkey when primary) | 8.7:1 | 10:1 |
| --primary on --card (secondary buttons, links) | 8.7:1 | 10:1 |
| --bad on --card (`.error`) | 8.6:1 | 7.2:1 or better |
| --border on --card (input outline, needs 3:1) | 7.6:1 | 6.6:1 |
| --focus on --card / --surface | 18:1 / 16:1 | 13:1 (dawn) |

Notes:
- The waiting state dims the button to `opacity:.6` as `.btn:disabled` does today. Disabled controls are exempt from contrast, but the busy state is also told in words (status line), so it never relies on dimming. If QA measures the dimmed label under 7:1 while only `aria-disabled` is set (axe does not exempt `aria-disabled` as strictly), use `opacity:.75` for the aria-disabled selector, or leave the label undimmed and rely on the status line. Test in both schemes.
- The `.facts` amber rule is decoration; every note has words. Errors have a sentence, not only red.
- Dark focus ring is `--dawn` (existing). Keep `.card` free of `overflow:hidden` so rings inside cards are not clipped.
- Status and error text never use `--dawn` text or `--warn`.

## 9. Targets, zoom, small screens

- Every control 44px or more: buttons 48px, inputs 48px, quick links 44px, Keep and Remove 48px. Two buttons in the confirm row sit 0.75rem apart; at 320px they wrap one under the other (`.actions` is `flex-wrap`), each full width; the order stays Keep first (left or top).
- 320px: no sideways scroll; long passkey names wrap; dates wrap under their icon. 200% and 400% zoom: add form stacks, button full width, nothing clipped.
- Reduced motion: no animation anywhere in this feature (the card hover lift is already off with reduced motion). The confirm row appears instantly.
- Forced colours: buttons have `ButtonText` borders; `.facts` has no border in forced mode, so give the empty state and nudge words that stand alone (they do). Focus visible.

## 10. Keyboard summary

- Sign in: Tab to Use passkey, Enter or Space starts it. The device prompt takes over; when it closes, focus is still on Use passkey. Escape in the device prompt is a cancel (see table).
- Security: Tab to Name, Enter in Name submits (it is a form). Remove opens the confirm; Escape cancels it. No custom shortcuts. No focus trap anywhere.
- The Escape handler for the confirm row is on the card, not `window`, so it does not clash with the R21 Menu Escape.

## 11. Developer notes (decisions that must not be missed)

1. Use passkey is 2 words by design; do not lengthen it to match the owner's phrase.
2. Busy state uses `aria-disabled` and `aria-busy`, not `disabled`, so keyboard focus stays on the button across the device prompt.
3. One failure wording for every "passkey not accepted" case; never different by account. Passkey sign-in sends no email.
4. Passkey sign-in must work with an empty email field (the passkey identifies the account). If the architect chooses a flow that needs an email first, stop: it would reveal accounts, and the design does not cover it.
5. Email link remains the recovery in every state and the only way to sign up. The Name "(new accounts only)" label stays on the email form. Remove all three of these only with a new design.
6. The Security link appears only when `passkey` is enabled. The Menu panel, header and footer do not change.
7. The nudge flag is per device in `localStorage`; no server write. Zero-credit note beats the nudge.
8. Passkey names are user text: `esc()`, `maxlength="40"`, wrap. Default names "Passkey 1", "Passkey 2".
9. Dates are "2 Dec 2026"; "Not used yet" when there is no last-used date.
10. Removing the last passkey is allowed (the email link always works). The confirm text says so.
11. Do not set a short WebAuthn timeout (2.2.6).
12. Heading outline: sign in has only the h1; Security is h1, h2, h2, h3 per passkey; the nudge is a `p`, not a heading.
13. Use only existing classes; the one CSS change is the extra selector for `aria-disabled` buttons.

## 12. Design-system changes (developer edits DESIGN-SYSTEM.md in the same PR)

- Patterns, **Sign in**: add "`passkey` in `SIGNIN_METHODS` shows Use passkey as the primary above the email form when the browser supports passkeys; Send link becomes secondary; the email link is always the recovery. Errors never differ by account."
- Patterns: add **Security** (`#/security`, h1 "Security", Add passkey form, list of passkeys as `.card.item`, inline Keep/Remove confirm, reached from the signed-in home quick links; no header or Menu change).
- Patterns, **Signed-in home**: quick links become My jobs, My applications, Credits, Security; add the once-per-device passkey nudge (below quick links, `.facts`, hidden at zero credits).
- Buttons and links: add Use passkey, Add passkey, Remove, Keep, Dismiss to the fixed names; "Delete" and "Sign in with a passkey" as a button are not allowed.
- Buttons and links: "While a request runs, a button that holds keyboard focus across an operating-system prompt uses `aria-disabled` and `aria-busy` instead of `disabled`."
- Voice: say "passkey" and "fingerprint, face or screen lock"; no WebAuthn or authenticator words.

## 13. Acceptance checklist (QA)

Sign in, passkey enabled and supported (390px, 1024px)
- [ ] Use passkey is above the email form; Send link is secondary; one filled button on the page.
- [ ] Hint under Use passkey reads "Uses your fingerprint, face or screen lock." and is linked with `aria-describedby`.
- [ ] Browser without passkey support (stub `PublicKeyCredential` away): page identical to the email-only page; Send link is primary; no mention of passkeys.
- [ ] `passkey` not in `SIGNIN_METHODS`: same as above.
- [ ] Waiting: status line spoken once; button keeps keyboard focus; second click does nothing; email form still works.
- [ ] Cancelled: alert text exactly as section 4.4; focus on Use passkey; button usable again.
- [ ] No passkey found and server-rejected cases show the same text.
- [ ] No message anywhere says whether an email or account exists.
- [ ] Success: signed in, h1 "Hi, name" focused, "Signed in." announced.
- [ ] Sign in with a passkey works with the email field empty.
- [ ] If conditional autofill is built: no visible change, no focus move, one pending request, aborted on button click and on leaving the page.

Security page
- [ ] Signed out redirects to sign in; `passkey` disabled redirects home; link absent.
- [ ] Reached by the quick link "Security" on the signed-in home; header and Menu panel unchanged (Menu panel still 9 rows or fewer).
- [ ] Outline: h1, h2, h2, h3 per passkey; no skipped level.
- [ ] Empty state text and `.facts` note shown at no passkeys; add form shown above.
- [ ] Add: busy state, then new card with name, Added date, "Not used yet"; focus on the new h3; status "Passkey added..." announced once; name field cleared.
- [ ] Blank name gets "Passkey N"; 40-character name wraps at 320px.
- [ ] Cancelled add: alert above the button; nothing added; focus on Add passkey.
- [ ] Remove: confirm row appears in the card, focus on Keep; Escape or Keep restores Remove and focus; confirm removes, status announced, focus on "Your passkeys" heading; last-passkey text appears when it is the last.
- [ ] Remove button names are unique (`aria-label` "Remove passkey {name}").
- [ ] Unsupported browser: add form replaced by the note; existing passkeys still listed and removable.
- [ ] Dates read "2 Dec 2026"; a never-used passkey says "Not used yet".

Nudge
- [ ] Shows once per device after email-link sign-in when supported and enabled; never after passkey sign-in; never on other pages.
- [ ] Not shown at zero credits; shown on a later visit with credits.
- [ ] Dismiss and Add passkey both set the flag; it never reappears on that device; Dismiss moves focus to the Security link and says "Reminder dismissed."
- [ ] No `role=status` or `role=alert` on load; page still announces only the h1.
- [ ] Both nudge buttons are secondary; one primary on the page.

Accessibility (axe, AAA rules on, zero violations) for sign in and Security, each in idle, error and confirm states, light and dark
- [ ] Text contrast 7:1; input outline 3:1 or more; busy state checked in both schemes.
- [ ] All targets 44px or more, including Keep, Remove and Dismiss at 320px.
- [ ] Keyboard only: whole flow reachable, Enter submits the add form, no trap, focus ring visible on every control, focus never lost to `body` after any state change in sections 4.4 and 5.4.
- [ ] 320px wide: no sideways scroll; 200% and 400% zoom: no clipping, buttons stack.
- [ ] `prefers-reduced-motion`: no movement. `forced-colors: active`: buttons have borders, focus visible, notes readable.
- [ ] Screen reader: errors read once as alerts, statuses once as status; no double announcement on focus to a new card (status is short; the h3 names the item).
- [ ] No new inline `style=`; no new colour, font, radius or icon.

Copy
- [ ] Button labels exactly: Use passkey, Send link, Add passkey, Remove, Keep, Dismiss. 1-2 words, verb first.
- [ ] No "WebAuthn", "authenticator", "credential", "biometric", "delete". "fingerprint, face or screen lock" used in that order.
- [ ] Every error says what happened and what to do next; none apologise.
