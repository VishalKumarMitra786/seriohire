# Keeping SerioHire serious, and getting found

## Quality layers (built)
1. **Paid actions:** 1 credit per post or application (₹10 in India).
2. **Daily caps:** 5 job posts and 20 applications per user per 24 hours.
3. **No off-platform contact:** links, emails and phone numbers are rejected in titles, descriptions and notes.
4. **Expiry:** jobs close after 30 days; reposting costs a credit, so stale listings do not pile up.
5. **Reports:** a job is hidden automatically after 3 reports from different users.
6. **One application per person per job.**

## Quality layers (recommended next)
- Require a verified email (Firebase email-link sign-in) before any paid action.
- Response guarantee (PAUSED for now, no automatic refunds until there is a strong user base): if a poster has not changed an application's status within 14 days, refund the applicant's credit. This keeps posters accountable the same way the fee keeps applicants accountable.
- Admin review queue for reported jobs and a block list for repeat offenders.
- Employer verification badge (work email domain match) as a later upgrade.

## SEO (built)
- The app is a client-side SPA, which search engines cannot index job by job. Crawlable pages are served by Cloud Functions: `/jobs` (list) and `/jobs/<id>-<slug>` (one job), cached at the CDN.
- Each job page has JobPosting structured data (Google for Jobs eligible), a canonical URL and social tags. Expired or closed jobs return HTTP 410 so Google drops them.
- `/sitemap.xml` is generated from open jobs; `robots.txt` points to it.
- `baseSalary` is intentionally not in the structured data until "current package / expected package" is defined as the pay on offer.

## SEO and marketing checklist (do after deploy)
1. Register seriohire.com in Google Search Console and Bing Webmaster Tools; submit the sitemap.
2. Test a job URL with Google's Rich Results Test.
3. Optional: Google Indexing API for JobPosting pages for faster indexing (needs a service account).
4. Add landing pages by city and category (for example "Backend jobs in Pune"), generated from real open jobs.
5. Low-cost launch: post in relevant communities (LinkedIn, Reddit, Telegram and WhatsApp groups for developers and job seekers), ask early posters for referrals, and publish a short "why we charge ₹10" page, since the fee is the story.
