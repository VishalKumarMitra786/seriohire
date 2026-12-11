// Generates the crawlable SEO pages public/<file> (R22 sitelinks). Run: node scripts/build-pages.mjs
// Plain, honest copy. Prices are INR and must equal the packs the server sells (tests/unit/seo-pages.test.mjs checks this).
import fs from 'node:fs';
import { shell, esc } from './page-shell.mjs';

export const INR_PACKS = [{ credits: 1, price: 10 }, { credits: 5, price: 45 }, { credits: 20, price: 160 }];
const rs = (n) => `\u20B9${n}`;
const each = (p) => (p.price / p.credits).toFixed(p.price % p.credits ? 2 : 0).replace(/\.00$/, '');
const actions = (...links) => `<p class="row">${links.map(([href, text, sec]) => `<a class="btn${sec ? ' secondary' : ''}" href="${href}">${esc(text)}</a>`).join('')}</p>`;
const section = (h, ...body) => `<section><h2>${esc(h)}</h2>${body.join('')}</section>`;
const ul = (items) => `<ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>`;

export const PAGES = [
  { file: 'pricing.html', crumb: 'Pricing', title: `Pricing: 1 credit is ${rs(10)} | SerioHire`,
    description: `Every job post and every application on SerioHire costs 1 credit, and 1 credit is ${rs(10)}. See credit packs, free credits and refunds. Prices are in rupees.`,
    main: () => `<h1 id="h">Pricing</h1>
<p class="muted">Every post and application costs 1 credit (${rs(10)}).</p>
${section('Credit packs', `<div class="cards packs">${INR_PACKS.map(p => `<article class="card"><h3>${p.credits} ${p.credits === 1 ? 'credit' : 'credits'}</h3><p><strong>${rs(p.price)}</strong>${p.credits > 1 ? `, ${rs(each(p))} each` : ''}</p></article>`).join('')}</div>`, '<p class="muted">All prices are in Indian rupees (INR). Razorpay handles the payment.</p>')}
${section('What a credit buys', ul(['Post a job: 1 credit. It stays visible for 30 days.', 'Post your skills: 1 credit. It stays visible for 30 days.', 'Apply to a job: 1 credit.', 'Browsing jobs and sending an invitation cost nothing.']))}
${section('Free credits', '<p>New members get 2 free credits, once per person. There is a daily limit on how many we give, so yours may arrive at a later sign-in.</p>')}
${section('Why we charge', '<p>A small price on every post and application keeps spam out, so only serious people take part.</p>')}
${section('Refunds', '<p>Unused purchased credits can be refunded within 7 days of purchase, on request. Free credits are not refundable. Read the <a href="/refunds.html">refund policy</a>.</p>')}
${actions(['/#/signin', 'Sign up'], ['/jobs', 'Browse jobs', true])}` },
  { file: 'about.html', crumb: 'About', title: 'About SerioHire | A job board for serious people',
    description: 'SerioHire is a simple, low-cost job board. Every job post and every application is paid, so there is no spam. Built to be accessible on any phone or keyboard.',
    main: () => `<h1 id="h">About SerioHire</h1>
<p class="muted">A simple job board for people who need work now.</p>
${section('Why it exists', '<p>Free job boards can fill up with spam, fake posts and copy-paste applications. SerioHire charges 1 credit (' + rs(10) + ') for each job post and each application, so only serious people take part.</p>')}
${section('How it works', '<ol><li>Sign up with your email. New members get 2 free credits, once per person; a daily limit means yours may arrive at a later sign-in.</li><li>Employers post a job. People apply with a resume.</li><li>Each post and each application uses 1 credit.</li></ol>')}
${section('Accessible by design', '<p>We build to WCAG 2.2 AA and aim for AAA: it works with a keyboard, on a small phone, and in light or dark mode.</p>')}
${section('Who runs it', '<p>SerioHire is operated by Vishal Kumar Mitra in Vadodara, Gujarat, India. Find the details and support email on the <a href="/contact.html">Contact</a> page.</p>')}
${actions(['/#/signin', 'Sign up'], ['/pricing.html', 'Pricing', true])}` },
  { file: 'post-a-job.html', crumb: 'Post a job', title: `Post a job for 1 credit (${rs(10)}) | SerioHire`,
    description: `Post a job on SerioHire for 1 credit (${rs(10)}). It stays visible for 30 days, and everyone who applies has paid too, so you hear from serious people.`,
    main: () => `<h1 id="h">Post a job</h1>
<p class="muted">A job post costs 1 credit (${rs(10)}).</p>
${section('How it works', '<ol><li>Sign up. New members get 2 free credits, once per person; a daily limit means yours may arrive at a later sign-in.</li><li>Add the job title, location and a short description.</li><li>People apply with a resume. You review and reply.</li></ol>')}
${section('What you get', ul(['Your job stays visible for 30 days. You can close it earlier.', 'Every applicant paid 1 credit to apply, so there is less spam.', 'A post that fails our checks costs nothing.']))}
${section('Rules for posts', '<p>Posts must be real. Links, email addresses and phone numbers are not allowed in the description. We reject posts that look like they ask for fees or promise easy money.</p>')}
${actions(['/#/post', 'Post job'], ['/pricing.html', 'Pricing', true])}` },
  { file: 'find-people.html', crumb: 'Find people', title: 'Find people looking for work | SerioHire',
    description: 'Search people on SerioHire who are looking for work, by skill and location, and invite them to apply to your job. Sending an invitation is free.',
    main: () => `<h1 id="h">Find people</h1>
<p class="muted">Invite people who are looking for work.</p>
${section('How it works', '<ol><li>Sign in and open Find people.</li><li>Search by skill or location.</li><li>Invite someone to apply to one of your open jobs.</li></ol>')}
${section('Cost', '<p>Sending an invitation is free. The person pays 1 credit to apply, unless they have a free invited application left.</p>')}
${actions(['/#/talent', 'Find people'])}
${section('Looking for work?', '<p>Post your skills for 1 credit (' + rs(10) + '). They stay visible for 30 days. Or <a href="/jobs">browse open jobs</a>.</p>')}
${actions(['/#/looking', 'Post skills'], ['/jobs', 'Browse jobs', true])}` },
];
export const render = (p) => shell({ title: p.title, description: p.description, file: p.file, crumb: p.crumb, main: p.main() });
if (process.argv[1].endsWith('build-pages.mjs'))
  for (const p of PAGES) fs.writeFileSync(new URL(`../public/${p.file}`, import.meta.url), render(p));