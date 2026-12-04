# SerioHire: simple job board (₹10 / 1 credit per post or application)

## Run the demo
    cd public && python3 -m http.server 8000   # open http://localhost:8000
Demo mode keeps data in the browser (localStorage); payments are simulated. Use two browsers/profiles or sign out to switch between Poster and Applicant.

## What is built
- Poster: post job (title, location, currency, current package, expected package, 280-char description, optional JD file), see applicants, download resumes, set status, close job.
- Applicant: browse/search jobs, apply with a resume (PDF/Word), track status (Applied, Shortlisted, Interview, Offered, Rejected).
- Credits: every post and application costs 1 credit. Everyone sees and pays in INR (₹10 per credit) while `INTERNATIONAL_PAYMENTS` is false (R24, default). Set it true (public/js/config.js and the functions environment) to get local currency by region, USD packs and the header currency menu back.
- Currency: job packages are shown in the visitor currency with "≈" plus the original listing currency. Rates in `public/js/currency.js` are approximate placeholders; replace with a daily rates feed before launch.
- Accessibility: skip link, landmarks, labelled fields, focus moves to the page heading on navigation, live-region announcements, 44px targets, light/dark, reduced motion. axe-core (WCAG 2.2 AA) reports no violations on every screen.

- Quality and SEO: daily caps, no contact details in text, 30-day expiry, report-to-hide, and crawlable job pages with JobPosting data. See `docs/QUALITY-AND-GROWTH.md`.

## Not yet done (production wiring)
1. `public/js/store-firebase.js` (same methods as `store.js`) calling the functions in `firebase/functions/index.js`. Backend, rules and webhook are written but not deployed or tested.
2. Razorpay Checkout in the wallet screen + enabling international payments on your Razorpay account.
3. Email-link sign-in (Firebase Auth), privacy policy and terms pages, a virus scan on uploads.

## Deploy (Firebase, Blaze pay-as-you-go plan)
    npm i -g firebase-tools && firebase login && firebase init   # reuse firebase/ files
    firebase functions:secrets:set RAZORPAY_KEY_ID  (and _KEY_SECRET, _WEBHOOK_SECRET)
    firebase deploy
Point the Razorpay webhook (event `payment.captured`) at the `razorpayWebhook` URL.

## Cost
Hosting, Firestore, Storage, Auth and Functions all have free quotas; a small board typically stays at ₹0 plus gateway fees. Set a budget alert on the project.
