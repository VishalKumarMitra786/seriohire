# Design review: Name optional (PR #90, fix/name-optional)

Reviewer: designer (not the builder). Method: viewed the 8 supplied screenshots (signin and confirm, desktop and phone, light and dark), plus my own phone 390px and 320px captures of the state after "Send link" (light and dark, mocked pending response in demo mode), with computed styles and tab order read from the page.

| # | Area | Finding | Result |
|---|---|---|---|
| 1 | Field order and spacing | Email, Name, Send link on signin and confirm; same 0.9-1.1rem label rhythm as the rest of the form; no collapsed summary left, so no dead gap | Pass |
| 2 | Label wording | "Name (optional, shown on your posts and applications)": "optional" is first in the hint, so it is unmistakable; plain Indian English, no jargon. Wraps to two lines at 390px, still tidy | Pass |
| 3 | Tap targets | Inputs 50px high, Send link 48px, all 44px or more | Pass |
| 4 | Contrast, hint | Hint uses --muted: #334155 on #fff (about 10:1) and #cbd5e1 on #111b2e (about 11:1); 15.2px size. AAA met | Pass |
| 5 | Contrast, message box | --text on --surface: #0b1220 on #f1f5f9 (about 17:1), #f1f5f9 on #17233a (about 14:1). 2px --border edge (3:1 or more); 6px --ok left edge is decoration only, not the sole signal | Pass |
| 6 | Message box placement | Sits at the top of the card above Email, in view after scrollIntoView at 390 and 320px; no overlap with the form (box bottom 353px, Email label starts below); role=status already present | Pass |
| 7 | Message wording | "We sent a sign-in link to X. Check your inbox and your spam folder. Open the link on this device to continue." Clear and actionable | Pass |
| 8 | Focus order | email, then name, then Send link (verified by Tab at both phone widths). Focus ring is visible on the button | Pass |
| 9 | Regressions | Google, passkey and phone sections not changed by the diff (only the phone-code Name hint text and the removal of .newname CSS); confirm screen matches signin; dark and light both consistent with tokens | Pass |
| 10 | Tokens | New rule uses only --surface, --text, --border, --ok; no hard-coded colours | Pass |
| 11 | Phone code form | Name hint text changed to the same wording. The form is behind the code step and is not in the supplied screenshots; the change is a text swap on an existing label, so I judged it by code only | Note |
| 12 | Message text alignment | The box inherits centred text from `.signin>p`; four centred lines are slightly harder to read than left-aligned. Advisory: add text-align:left to the box | Advisory |
| 13 | Fallback "Hi, Member" / "Member" | Blank name becomes the literal "Member" (store.js, store-firebase.js). On the home greeting this reads as "Hi, Member", which is a little odd and impersonal; on posts "Member" looks like a placeholder. Advisory: greeting should say "Welcome back" when the name is the default (home.js already does that for an empty name); on a post or application show the email local part is a privacy risk, so prefer a neutral "Anonymous member" or omit the byline line, and add a one-line "Add your name" prompt on the profile or wallet page | Advisory |

No blocking issues found.

Reviewed commit: f7f04818737f778f78f8226f69a46894581c70bf

Verdict: PASS
