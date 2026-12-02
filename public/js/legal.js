// Legal and trust page content. Single source for the in-app routes and the static pages
// (run `node scripts/build-legal.mjs` after editing). Items marked [TO CONFIRM: ...] need the owner's input before launch.
export const OPERATOR = 'SerioHire, operated by [TO CONFIRM: legal name] ([TO CONFIRM: registered address]; GST number [TO CONFIRM: GST number if registered])';
export const UPDATED = '2 December 2026';

export const LEGAL = {
  terms: { path: 'terms', title: 'Terms of Service', description: 'The rules for using SerioHire: credits, posting jobs, applying, and what we expect from everyone.', sections: [
    { heading: 'Who we are', body: [`SerioHire is a simple job board run by ${OPERATOR}. By creating an account or using the site you agree to these terms.`] },
    { heading: 'Accounts', body: ['You sign in with your email. You are either a Poster (you list jobs) or an Applicant (you apply to jobs). Give accurate information and keep your account to yourself.'] },
    { heading: 'Credits and pricing', body: ['Every job post costs 1 credit and every application costs 1 credit. In India 1 credit is Rs 10. Other countries see prices in their local currency; the amount charged is shown before you pay and your bank may convert it.', 'Credits are bought in packs through Razorpay (UPI, cards and international cards). Credits are added to your account only after Razorpay confirms the payment to our servers. Credits have no cash value and cannot be transferred.'] },
    { heading: 'Job posts', body: ['A post stays open for 30 days and then expires. You can close it earlier.', 'Posts must be real jobs. Links, email addresses and phone numbers are not allowed in post text, so that all contact happens through SerioHire. Daily posting limits apply.', 'Jobs that users report are hidden from the site (a job is hidden once enough people report it) and we may remove any post that breaks these terms.'] },
    { heading: 'Applications', body: ['To apply you upload a resume and pay 1 credit. Your resume is shared only with the poster of that job. Posters should update the status of each application (applied, interview and so on) so applicants know where they stand.'] },
    { heading: 'What is not allowed', body: ['Fake jobs, scams, asking applicants for money, discrimination, harassment, scraping, and trying to break or bypass the site or its payment and credit rules. We may suspend accounts that do.'] },
    { heading: 'Our responsibility', body: ['SerioHire is a place where posters and applicants meet. We do not employ anyone, we do not guarantee that you will hire or be hired, and we are not a party to any job offer. The service is provided as is. To the extent the law allows, our liability to you is limited to the amount you paid us in the 12 months before the issue.'] },
    { heading: 'Changes and governing law', body: ['We may update these terms and will change the date below when we do. These terms are governed by the laws of India. [TO CONFIRM: jurisdiction and courts]'] },
    { heading: 'Contact', body: ['Questions? See the Contact page.'] },
  ] },

  privacy: { path: 'privacy', title: 'Privacy Policy', description: 'What personal data SerioHire collects, why, who can see it, and how long we keep it.', sections: [
    { heading: 'Who is responsible', body: [`${OPERATOR} is responsible for your data.`] },
    { heading: 'What we collect', body: ['Your email address and name; your role; resumes and optional notes you upload when applying; job posts and optional job description files you create; your credit balance and payment records (amount, currency, time and Razorpay reference); and basic technical logs.', 'We do not see or store your card or UPI details. Payments are handled by Razorpay.'] },
    { heading: 'Why we use it', body: ['To run your account, sign you in by email link, show jobs, deliver applications to posters, add credits after payment, prevent abuse and meet legal and tax duties. We do not sell your data and we do not show third-party ads.'] },
    { heading: 'Who can see your resume', body: ['Resumes are stored privately. Only the poster of the job you applied to can download your resume, using a short-lived private link. Job posts are public, but the poster contact details you give in your account are not shown in the post.'] },
    { heading: 'How long we keep it', body: ['Resumes are deleted 90 days after the job closes (this automatic deletion is planned and not yet live). Posts expire after 30 days. Payment records are kept as long as tax and accounting law requires. You can ask us to delete your account and data at any time.'] },
    { heading: 'Where it is stored and who processes it', body: ['Data is stored with Google Firebase. The database is in the Mumbai (India) region. Payments are processed by Razorpay. These providers process data for us under their own terms.'] },
    { heading: 'Cookies and storage', body: ['We use browser storage to keep you signed in and remember your display currency. We do not use advertising cookies.'] },
    { heading: 'Your choices', body: ['You can ask to see, correct or delete your data by contacting us. We reply within a reasonable time and in any case within the time the law requires.'] },
    { heading: 'Changes', body: ['If we change this policy we will update the date below.'] },
  ] },

  refunds: { path: 'refunds', title: 'Refund and Cancellation Policy', description: 'When SerioHire credits are refunded: unanswered applications after 14 days, and how unused credits are treated.', sections: [
    { heading: 'In short', body: ['Each job post and each application costs 1 credit. Once a credit is used it is not refunded, with the exceptions below.'] },
    { heading: 'Applications nobody answers', body: ['If you apply and the poster does not change your application status within 14 days, the credit you spent on that application is refunded to your credit balance automatically. (This guarantee is planned and not yet live. It will apply from the day it launches.)'] },
    { heading: 'Job posts', body: ['A credit spent on a job post is not refunded when the post expires after 30 days or when you close it. If we remove a post because of our own error, we return the credit.'] },
    { heading: 'Unused purchased credits', body: ['[TO CONFIRM: refund policy for unused credits]'] },
    { heading: 'Payment problems', body: ['If you were charged but credits were not added, or you were charged twice, contact us with your Razorpay payment reference. We will add the credits or return the money to the original payment method. Refunds to the original payment method usually take 5 to 7 working days after we approve them.'] },
    { heading: 'Cancellation', body: ['Credit packs are one-time purchases. There is no subscription to cancel. You can stop using SerioHire at any time.'] },
    { heading: 'How to ask', body: ['Use the Contact page and include your account email and the payment reference or job concerned.'] },
  ] },

  contact: { path: 'contact', title: 'Contact', description: 'How to reach SerioHire for support, payment problems, privacy requests and reports.', sections: [
    { heading: 'Support', body: ['Email: [TO CONFIRM: support email]. We aim to reply within [TO CONFIRM: response time, for example 2 working days].'] },
    { heading: 'Business details', body: ['Legal name: [TO CONFIRM: legal name]', 'Registered address: [TO CONFIRM: registered address]', 'GST number: [TO CONFIRM: GST number if registered]', 'Phone: [TO CONFIRM: phone number, optional]'] },
    { heading: 'What to include', body: ['For payment problems send your account email and the Razorpay payment reference. For privacy requests say what you want us to do with your data. To report a job, use the Report button on the job in the app.'] },
  ] },
};
export const ROUTES = Object.keys(LEGAL);
