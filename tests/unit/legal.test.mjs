import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { LEGAL, ROUTES, UPDATED, OPERATOR } from '../../public/js/legal.js';
import { page } from '../../scripts/build-legal.mjs';

test('legal content has the four pages and no empty sections', () => {
  assert.deepEqual(ROUTES.sort(), ['contact', 'privacy', 'refunds', 'terms']);
  for (const p of Object.values(LEGAL)) {
    assert.ok(p.title.trim() && p.description.trim(), p.path);
    assert.ok(p.sections.length > 0, p.path);
    for (const s of p.sections) { assert.ok(s.heading.trim(), p.path); assert.ok(s.body.length > 0 && s.body.every(t => t.trim()), `${p.path}: ${s.heading}`); }
  }
});
test('refund page states the 7-day unused-credit refund and has no automatic-refund promise', () => {
  const t = JSON.stringify(LEGAL.refunds);
  assert.match(t, /Unused purchased credits can be refunded within 7 days of purchase, on request\. Free credits are not refundable\./); assert.doesNotMatch(t, /14 days|refunded to your credit balance automatically/);
});
test('R22 no unfilled legal fields remain', () => {
  assert.doesNotMatch(JSON.stringify(LEGAL), /TO CONFIRM/);
});
test('static pages are in sync with legal.js (run node scripts/build-legal.mjs)', () => {
  for (const p of Object.values(LEGAL)) assert.equal(fs.readFileSync(`public/${p.path}.html`, 'utf8'), page(p), p.path);
});

// R22: the legal text states numbers and processors that live in the code. If the code changes, these fail until the text follows.
const require = createRequire(import.meta.url);
const read = (p) => fs.readFileSync(p, 'utf8');
const text = (p) => LEGAL[p].sections.flatMap((s) => s.body).join(' ');
const all = () => ['terms', 'privacy', 'refunds'].map(text).join(' ');
const fns = read('firebase/functions/index.js');
const num = (src, name) => Number(src.match(new RegExp(`\\b${name}\\s*[:=]\\s*(\\d+)`))[1]);

test('R22 date, business details and the agreed refund sentence', () => {
  assert.equal(UPDATED, '9 December 2026');
  assert.equal(OPERATOR, 'SerioHire, operated by Vishal Kumar Mitra (B-6 Parshwanagar Society, Saiyed Vasna Road, Vadodara, Gujarat 390007, India; not registered for GST)');
  assert.ok(LEGAL.refunds.sections.some((s) => s.body.includes('Unused purchased credits can be refunded within 7 days of purchase, on request. Free credits are not refundable.')));
  assert.match(text('terms'), /no cash value, except for refunds/);
});
test('R22 one member type and email link only (R14, R18): no old roles, passkeys, Google or phone sign-in', () => {
  assert.doesNotMatch(all(), /Poster or an Applicant|You are either|your role|not yet live|passkey|Google sign|phone code|SMS/i);
  assert.match(text('terms'), /link we send to your email.*one kind of account/);
  assert.match(read('public/js/config.js'), /local\.SIGNIN_METHODS\.filter[^\n]*: \['email'\];/);
});
test('R22 limits, free use and hiding match the functions (R6, R13, R16)', () => {
  const t = text('terms'), tal = require('../../firebase/functions/talent.js').LIMITS;
  assert.ok(t.includes(`${num(fns, 'postsPerDay')} job posts, ${tal.perDay} skills posts, ${num(fns, 'appsPerDay')} applications and ${tal.invitesPerDay} invitations`));
  assert.ok(t.includes(`New members get ${num(fns, 'WELCOME_CREDITS')} free credits, once per person`));
  assert.ok(t.includes(`fewer than ${tal.freeInvitedApps} free invited applications`));
  assert.ok(t.includes(`when ${num(fns, 'reportsToHide')} different members report it`));
  assert.equal(num(fns, 'jobDays'), tal.days);
  assert.ok(t.includes(`visible for ${tal.days} days`));
  assert.match(fns, /AUTO_REFUND = false/);
});
test('R22 prices match the packs the server sells', () => {
  const { PACKS } = require('../../firebase/functions/payments.js');
  assert.ok(text('terms').includes(`1 credit is \u20B9${PACKS.INR[0].price}.`));
  const big = PACKS.INR.at(-1);
  assert.ok(text('refunds').includes(`${big.credits} credit pack (\u20B9${big.price}) is worth \u20B9${big.price / big.credits}.`));
});
test('R22 retention and file links match the code (R12)', () => {
  const { POLICY } = require('../../firebase/functions/lifecycle.js'), t = text('privacy');
  assert.match(fns, /exports\.purgeExpiredApplications = onSchedule\(\{ schedule: 'every 24 hours'/);
  assert.ok(t.includes(`about ${POLICY.retentionDays} days after the job closes or expires`));
  assert.ok(t.includes(`deleted after about ${POLICY.orphanDays} days`));
  assert.match(fns, /Date\.now\(\) \+ 10 \* 60 \* 1000/); assert.match(t, /works for 10 minutes/);
});
test('R22 processors and visibility: Gemini, Razorpay, skills posts, public job records', () => {
  const t = text('privacy');
  for (const re of [/Google Firebase/, /Google Gemini API/, /Razorpay handles payments/, /do not send it resumes or skills posts/, /lost your job/, /search engines/, /account IDs of members who reported/]) assert.match(t, re);
  assert.equal(fns.match(/geminiEmbed\(/g).length, 2, 'a new Gemini call: update the privacy text');
});
test('R22 the default name in the text matches both stores', () => {
  assert.match(text('privacy'), /If you give no name, we show you as Member\./);
  assert.match(read('public/js/store-firebase.js'), /u\.displayName \|\| 'Member'/);
  assert.match(read('public/js/store.js'), /name\.trim\(\) \|\| 'Member'/);
});
test('R22 deletion text says what deleteMyData keeps, and that there is no button', () => {
  const t = text('privacy');
  for (const re of [/no delete button/, /We keep your job posts/, /invitations you sent and reports you made/, /one-way hash/, /marked as deleted/, /still carry your old account ID/, /blocked after a payment refund or dispute/]) assert.match(t, re);
  assert.doesNotMatch(read('public/js/app.js') + read('public/js/store-firebase.js'), /deleteMyData/, 'a delete button now exists: update the privacy text');
});
test('R22 support address is on the domain and its mail processors are disclosed', () => {
  assert.match(text('contact'), /Email: support@seriohire\.com\./);
  assert.doesNotMatch(all() + text('contact'), /@gmail\.com/);
  assert.match(text('privacy'), /ImprovMX forwards mail sent to our support address/);
});

// R26 parts 3 and 4: the apply screen, terms, privacy and refunds say what the code does (10 days, 5 emails, 1 a day, 90 days).
test('R26 the held-application wording matches the numbers in the code', () => {
  const { LIMITS } = require('../../firebase/functions/imports.js');
  const t = text('terms'), p = text('privacy'), r = text('refunds');
  assert.equal(LIMITS.heldDays, 10); assert.equal(LIMITS.activityPerPost, 5); assert.equal(LIMITS.activityPerDay, 1); assert.equal(LIMITS.claimDays, 90);
  for (const [name, s] of [['terms', t], ['privacy', p], ['refunds', r]]) assert.match(s, /within 10 days|in 10 days|after 10 days|after about 90 days|10 days/, name);
  assert.match(t, /at most once a day and 5 times for one post/); assert.match(p, /at most once a day and 5 times for one post/);
  assert.match(t, /"This is mine"/); assert.match(t, /"Not mine"/); assert.match(p, /"This is mine"/);
  assert.match(r, /by itself, once, and needs no request/); assert.match(r, /removed, closed or hidden after reports/);
  assert.match(read('public/js/app.js'), /If they have not within 10 days, we delete your resume/);
  assert.match(read('public/js/app.js'), /your 1 credit goes back to your wallet/);
});
