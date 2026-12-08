# R22 privacy, terms and refund text: QA review of the 320px wrap fix

Branch `feat/r22-privacy-terms` at `c6b545e`. This follows `r22-privacy-terms-2-qa.md` (PASS at `a785cef`). Scope: the one new code change, `main p,main li{overflow-wrap:anywhere}` in `public/css/styles.css`.

## What I ran

Windows, Node 20.12.2, Playwright Chromium. Port 4173 was free; a scratch Node server served a copy of the worktree. Browser tests ran in that copy, with `/tmp/` in three spec files rewritten to a scratch folder (`C:\tmp` was not created).

| Check | Result |
|---|---|
| Full Playwright suite, mobile and desktop | 229 passed, 15 skipped |
| `npm test` (CRLF checkout) | 245 passed, 4 failed (R5 currency, R21 CSS, R25 and R22 env files; same four names as the last record) |
| `npm run scan`, `npm run check` | 178 files clean; passed |
| Before and after probe, 320px and 1280px | 200 comparisons, see below |
| axe (A, AA, AAA contrast) at 320px, 18 views | no violations |

The probe switched the new rule off and on in the same page and compared page width, the position and size of every element in `main`, and words split across lines. Views: home signed out and in (job cards), sign-in, wallet, applications and my jobs (status badges), find people, skills post, post job, apply, and the four legal pages as hash routes and static files. Fonts: default, Verdana (stand-in for the wider Linux fallback), Verdana with extra letter spacing, and 200% text. A second data set used long unbroken user text.

## Results

**The fix works.** `/contact.html` and `#/contact` at 320px:

| Font | Before | After |
|---|---|---|
| Verdana | 333px | 320px |
| Verdana, extra spacing | 363px | 320px |
| 200% text | 578px | 320px |

The email address was the text that wrapped.

**No regression at normal text size.** With ordinary data and the default, Verdana or extra-spaced fonts, nothing in `main` moved at 320px or 1280px on any view except for the contact fix. At 1280px with ordinary data, 200% text also changed nothing. The app has no table screens in the views above.

**Long user text improves.** Unbroken job descriptions, notes and skills pushed pages to about 990px to 2000px wide before. The rule removes that overflow at the three non-enlarged fonts, except the find people select noted below.

## Findings

### High
None.

### Medium
None.

### Low

1. At 320px **with** 200% text, the rule lets narrow flex and block boxes split short words: the wallet status chip shows "Do / ne", and the "Rejected" badge shows "Rejecte / d". Text stays readable and nothing is lost. In a check of contact, wallet and applications, `overflow-wrap:break-word` also fixed contact at all four fonts without splitting the badges. It left the wallet wider at 200% text (466px, against 362px with `anywhere`). I did not test it on other views or with long user text. Not blocking.
2. The existing "no sideways scroll at 320px" tests in `legal.spec.mjs` pass on Windows with the rule removed (8 of 8), so only Linux CI guards this fix. Forcing a wide font in that test would catch it on any machine.
3. Already present, same width with and without the rule: the find people job select overflows at 320px with Verdana (335px; 362px with extra spacing), and several signed-in views and the terms and refunds pages scroll sideways at 320px with 200% text. Follow-up for the select; it can show on Linux.

## Not run

Linux, Node 22, Firefox or WebKit, `npm run test:rules`, screen reader, forced colours, a live Firebase project. CI (`test`, `pr-gate`) must be green before merge.

Verdict: PASS
