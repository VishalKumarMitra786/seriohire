# Requirements

## Personas
- **Poster**: posts jobs and manages applicants.
- **Applicant**: finds jobs, applies, tracks status.
- **Visitor/crawler**: reads public job pages.

## Functional stories (status: done = in prototype, todo = production work)
| ID | Story | Acceptance criteria (Given/When/Then) | Status |
|---|---|---|---|
| R1 | Poster posts a job | Given I am a verified poster with 1+ credit, when I submit title, location, expected package and a short description (max 280 chars) with an optional PDF/Word JD, then the job is public and 1 credit is spent | done (demo) |
| R2 | Applicant applies | Given I am a verified applicant with 1+ credit, when I upload a PDF/Word resume (max 2 MB) to an open job, then my application exists with status Applied and 1 credit is spent; applying twice is rejected | done (demo) |
| R3 | Status tracking | When a poster sets Shortlisted/Interview/Offered/Rejected, then the applicant sees it on My applications | done (demo) |
| R4 | Buy credits | Given I choose a pack in my currency, when Razorpay confirms payment, then credits are added exactly once even if the webhook retries | todo |
| R5 | Local currency | Given my browser region is India, prices show INR; otherwise my region currency, with an override menu | done |
| R6 | Serious-only controls | Daily caps, no links/emails/phones in text (and scam wording, see R19), 30-day expiry, report-to-hide at 3 reports | done (demo) |
| R7 | Verified sign-in | Email-link sign-in; paid actions require a verified email | todo |
| R8 | Crawlable jobs | Each open job has a server-rendered URL with JobPosting data; closed or expired jobs return 410; sitemap lists open jobs | done (functions, untested live) |
| R9 | Semantic search | Given a query by meaning, when searching, then relevant jobs rank above keyword-only matches; falls back to keyword search if the embedding service fails | built (needs GEMINI_API_KEY secret and staging check) |
| R10 | Response guarantee | If a poster does not change an application status within 14 days, the applicant's credit is refunded | PAUSED by owner (no automatic refunds until there is a strong user base); code kept behind `AUTO_REFUND` in functions/index.js |
| R11 | Moderation | Admin can review reported jobs and block repeat offenders | todo |
| R12 | Resume retention | Resumes are deleted 90 days after the job closes | built (`purgeExpiredApplications`, `deleteMyData`, `cleanOrphanFiles`; pending staging verification) |
| R13 | Seeker posts ("I am looking for work") | Given I am an applicant with 1+ credit, when I post a role wanted, location, 1 to 10 skills and an optional about text (max 280 chars, no links/emails/phones), then the post is visible to posters for 30 days and 1 credit is spent; I can mark that I recently lost my job and am listed first; max 2 posts per 24 h. Posters (only) can search these posts and invite a person to one of their open jobs (free, max 20 per 24 h); the person sees the invitation and may apply (the first 2 invited applications per seeker are free, then 1 credit). Seeker email, phone and uid are never shown to posters. | built (demo + functions; pending staging verification) |

## Non-functional requirements
- Accessibility: WCAG 2.2 AA on every screen, keyboard operable, 44px targets.
- Performance: job page p95 server time under 500 ms (cached under 100 ms); app under 100 KB JS.
- Cost: infrastructure plus AI under about ₹0.5 per paid action.
- Security: credits and payments server-side only; private resumes; signed short-lived download links.
- Availability: serverless, multi-zone by default; payment webhook is idempotent so retries are safe.
- Privacy: collect the minimum; delete on request; privacy policy and terms before launch.
- i18n: currency by region now; UI translations later.

## Open questions
1. Is the expected package the pay on offer? Blocks salary in structured data.
2. Refund policy for unused credits.
3. Tax invoices for the ₹10 payments (GST) and who issues them.

- R14 One account type (member). Sign up asks only for email and name. Posting a job, posting skills, browsing people, inviting and applying are all available to any member; the role is chosen by the action. A member cannot apply to their own job. Legacy poster/seeker users keep working.

- R15 Transaction history on the Credits page: purchases (Paid, Pending, Not completed), credit use (jobs, skills, applications with their status, Free for invited ones), refunds. Built by the myHistory function from the member's own records only.
- R16 Welcome gift: every new member gets 2 free credits once. Granted only by the claimWelcomeCredits function (account flag plus one ledger row, so repeats add nothing); shown in history as "Welcome credits". Trade-off: more free use and some risk of many accounts; watch the daily caps and consider a limit if abused.
- R17 Owner switch: emails in the OWNER_EMAILS Firebase secret (set via the secrets workflow, never in git) post jobs and skills for free, up to 50 job posts a day. Only a verified sign-in email matches. Owner posts are marked ownerFree and show as Free in history. Content screening still applies.
- R18 Three ways to sign in, one account: Google (one tap), phone with a 6-digit SMS code (invisible reCAPTCHA), or an email link. First sign-in by any method creates the member and grants the welcome credits. Phone costs money per SMS: restrict the SMS region to India and set a low daily quota in the Firebase console.
- R19 Scam screen: job and skills posts (not names or application notes) are rejected, with no charge, when they ask applicants to pay a fee or deposit, promise guaranteed income or no-interview jobs, or ask people to contact via WhatsApp/Telegram/Signal. Text is normalised first (hidden characters, fullwidth letters). Honest wording ("fee waived", "we never ask you to pay", salary amounts, "Telegram bots") passes. Input is length-capped and the email check is bounded. Same rule in the demo store and Cloud Functions (parity test).
- R20 Signed-in home. Story: as a signed-in member, I want the home page (`#/`) to be a task-focused start page, so that I can post, apply, check credits and find work fast without re-reading the marketing pitch. Scope: UI only, reuses the session and the job list the page already loads. No new data, endpoints, reads or paid service (cost impact: none).
  - Greeting and credits. Given I am signed in, when I open `#/`, then I see "Hi, <first name>" and my credit balance (singular "1 credit"), with a "Buy credits" action that goes to `#/wallet`.
  - Welcome nudge. Given my balance is 0, when I open `#/`, then a short note says credits are needed to post or apply and "Buy credits" is the primary action; given my balance is 1 or more, then no nudge shows. (Welcome credits are granted by R16, not by this page.)
  - Main actions. Given I am signed in, then I see two clear actions: "Post a job" (`#/post`) and "Post skills" (`#/looking`), plus "Find people" (`#/talent`). These are the same flows as R1, R13, R14; no change to their rules or cost.
  - Quick links. Given I am signed in, then I see links to My jobs (`#/myjobs`), My applications (`#/my`) and Credits (`#/wallet`).
  - Job list stays. Given I am signed in, then the Open jobs heading, the search/filter form and the job list appear exactly as for visitors (same query, same results, same apply links).
  - Marketing only for visitors. Given I am signed in, when I open `#/`, then the hero ("Hire or get hired. Seriously."), "How it works" and "Why a credit?" sections do not appear. Given I am signed out, then `#/` is unchanged from today (hero, How it works, Why a credit, Sign up / Browse jobs, job list).
  - Session changes. Given I sign in or out while on `#/`, then the page re-renders to the matching home without a manual reload; the page `<title>` matches the view (for example "Home" signed in).
  - Filtered view. Given a search or location filter is active, then both homes show the plain "Open jobs" heading and results as today; the signed-in panel (greeting, actions, links) may stay above the filter but must not push results below the fold on a 390px screen.
  - Accessibility and mobile. Given any home view, then axe reports zero violations (AAA contrast included); there is one `h1`, a logical heading order, landmarks with labels; everything works by keyboard in a logical tab order with visible focus; targets are at least 44px; the credit balance is real text (not colour or icon alone); a screen reader hears the greeting and balance on load; and at 390px width there is no horizontal scroll and the actions stack in one column.
  - Not in scope: new stats, recommendations, activity feeds, notifications counts or any new query (for example "applications waiting"); each would need its own requirement and cost note.
