import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const { loadFunctions } = createRequire(import.meta.url)('../stubs/load-functions.cjs');

const DAY = 864e5;
const WH_KEY = ['fake', 'razorpay_webhook_secret'].join('-');
const sign = (body, key = WH_KEY) => crypto.createHmac('sha256', key).update(body).digest('hex');
function res() { const r = { statusCode: 200, body: undefined, status(c) { r.statusCode = c; return r; }, send(b) { r.body = b; return r; } }; return r; }
const hook = (env, { method = 'POST', body, secret: key, sig } = {}) => {
  const raw = Buffer.from(JSON.stringify(body || {}));
  const req = { method, rawBody: raw, body: body || {}, get: () => sig ?? sign(raw, key) };
  const r = res(); return env.fns.razorpayWebhook(req, r).then(() => r);
};
const captured = (id, orderId, amount = 1000) => ({ event: 'payment.captured', payload: { payment: { entity: { id, order_id: orderId, amount, currency: 'INR' } } } });
const user = (role, credits, name = 'U') => ({ role, credits, name });
const code = (c) => (e) => e.code === c;
// Each test gets a fresh module + in-memory database.
const env = (fn) => async () => { const e = loadFunctions(); try { await fn(e); } finally { e.restore(); } };
const call = (e, name, uid, data) => e.fns[name]({ auth: uid ? { uid } : null, data });
const ledgerRows = (e) => [...e.state.data.keys()].filter(k => k.startsWith('ledger/'));

test('R4 webhook rejects non-POST with 405', env(async (e) => {
  const r = await hook(e, { method: 'GET' }); assert.equal(r.statusCode, 405);
}));
test('R4 webhook rejects a bad signature with 400 and credits nothing', env(async (e) => {
  e.state.data.set('orders/o1', { uid: 'u1', credits: 1, amount: 1000, currency: 'INR' }); e.state.data.set('users/u1', user('poster', 0));
  const r = await hook(e, { body: captured('pay1', 'o1'), sig: 'deadbeef' });
  assert.equal(r.statusCode, 400); assert.equal(e.state.data.get('users/u1').credits, 0);
  assert.equal((await hook(e, { body: captured('pay1', 'o1'), secret: 'wrong-key' })).statusCode, 400);
}));
test('R4 webhook ignores other events', env(async (e) => {
  const r = await hook(e, { body: { event: 'payment.failed' } }); assert.equal(r.statusCode, 200); assert.equal(r.body, 'ignored');
}));
test('R4 unknown order is recorded as unmatched and returns 200', env(async (e) => {
  const log = console.error; console.error = () => {};
  try { const r = await hook(e, { body: captured('pay9', 'order_missing') }); assert.equal(r.statusCode, 200); }
  finally { console.error = log; }
  assert.equal(e.state.data.get('payments/pay9').status, 'unmatched'); assert.equal(ledgerRows(e).length, 0);
}));
test('R4 a valid payment credits once; a replay credits zero times with ONE ledger row', env(async (e) => {
  e.state.data.set('orders/o1', { uid: 'u1', credits: 5, amount: 1000, currency: 'INR' }); e.state.data.set('users/u1', user('poster', 2));
  const body = captured('pay1', 'o1');
  assert.equal((await hook(e, { body })).body, 'ok'); assert.equal(e.state.data.get('users/u1').credits, 7);
  assert.equal((await hook(e, { body })).body, 'ok'); assert.equal((await hook(e, { body })).statusCode, 200);
  assert.equal(e.state.data.get('users/u1').credits, 7); assert.equal(ledgerRows(e).length, 1);
}));
test('R4 amount mismatch is not credited', env(async (e) => {
  e.state.data.set('orders/o1', { uid: 'u1', credits: 5, amount: 1000, currency: 'INR' }); e.state.data.set('users/u1', user('poster', 0));
  const log = console.error; console.error = () => {};
  try { await hook(e, { body: captured('pay2', 'o1', 1) }); } finally { console.error = log; }
  assert.equal(e.state.data.get('users/u1').credits, 0); assert.equal(e.state.data.get('payments/pay2').status, 'unmatched');
}));

test('R4 createOrder requires sign-in, a user doc and a known pack', env(async (e) => {
  await assert.rejects(() => call(e, 'createOrder', null, { currency: 'INR', packIndex: 0 }), code('unauthenticated'));
  await assert.rejects(() => call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 99 }), code('invalid-argument'));
  await assert.rejects(() => call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 0 }), code('failed-precondition'));
  assert.equal(e.state.razorpayCalls.length, 0);
  e.state.data.set('users/u1', user('seeker', 0));
  const r = await call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 0 });
  assert.equal(r.orderId, 'order_test1'); assert.equal(r.amount, 1000);
  assert.deepEqual(e.state.data.get('orders/order_test1'), { ...e.state.data.get('orders/order_test1'), uid: 'u1', credits: 1, amount: 1000, currency: 'INR' });
}));

test('R24 createOrder rejects a non-INR order with no Razorpay call and no order record (flag off)', env(async (e) => {
  e.state.data.set('users/u1', user('seeker', 0));
  for (const currency of ['USD', 'GBP', 'inr', undefined, { a: 1 }]) {
    await assert.rejects(() => call(e, 'createOrder', 'u1', { currency, packIndex: 0 }), (x) => x.code === 'invalid-argument' && /rupees/.test(x.message), String(currency));
  }
  assert.equal(e.state.razorpayCalls.length, 0);
  assert.ok(![...e.state.data.keys()].some(k => k.startsWith('orders/')));
  // amount stays server-computed: a client-sent amount is ignored
  const r = await call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 1, amount: 1 });
  assert.equal(r.amount, 4500); assert.equal(r.currency, 'INR');
}));
test('R24 createOrder keeps USD orders when INTERNATIONAL_PAYMENTS=true', env(async (e) => {
  process.env.INTERNATIONAL_PAYMENTS = 'true';
  try { e.state.data.set('users/u1', user('seeker', 0)); const r = await call(e, 'createOrder', 'u1', { currency: 'USD', packIndex: 0 }); assert.equal(r.amount, 300); assert.equal(r.currency, 'USD'); }
  finally { delete process.env.INTERNATIONAL_PAYMENTS; }
}));

const jobDoc = (o = {}) => ({ owner: 'p', title: 'Backend Dev', location: 'Pune', description: 'dotnet apis', open: true, expires: Date.now() + DAY, ...o });
test('R9 searchJobs: empty query returns early without touching usage or embedding', env(async (e) => {
  let embedded = 0; e.search.geminiEmbed = async () => { embedded++; return []; };
  assert.deepEqual(await call(e, 'searchJobs', 'u1', { q: '  the and  ' }), { ids: [], mode: 'empty' });
  assert.equal(embedded, 0); assert.ok(![...e.state.data.keys()].some(k => k.startsWith('searchUsage/')));
  await assert.rejects(() => call(e, 'searchJobs', null, { q: 'dev' }), code('unauthenticated'));
}));
test('R9 searchJobs: per-user daily cap', env(async (e) => {
  e.search.geminiEmbed = async () => [0.1, 0.2];
  e.state.data.set(`searchUsage/u1_${new Date().toISOString().slice(0, 10)}`, { n: 100 });
  await assert.rejects(() => call(e, 'searchJobs', 'u1', { q: 'backend' }), code('resource-exhausted'));
  await call(e, 'searchJobs', 'u2', { q: 'backend' }); // another user is unaffected
}));
test('R9 searchJobs: falls back to keyword ranking when embedding throws', env(async (e) => {
  e.search.geminiEmbed = async () => { throw new Error('embedding down'); };
  e.state.data.set('jobs/a', jobDoc()); e.state.data.set('jobs/b', jobDoc({ title: 'Chef', description: 'kitchen' }));
  const warn = console.warn; console.warn = () => {};
  try { const r = await call(e, 'searchJobs', 'u1', { q: 'backend' }); assert.equal(r.mode, 'keyword'); assert.deepEqual(r.ids, ['a']); }
  finally { console.warn = warn; }
}));
test('R9 searchJobs: semantic path when embedding works', env(async (e) => {
  e.search.geminiEmbed = async () => [0.1, 0.2]; e.state.data.set('jobs/a', { ...jobDoc(), dist: 0.1 });
  const r = await call(e, 'searchJobs', 'u1', { q: 'backend' }); assert.equal(r.mode, 'semantic'); assert.deepEqual(r.ids, ['a']);
}));

const J = { title: 'Dev', location: 'Pune', description: 'APIs' };
test('R1 createJob: needs sign-in, credits and sign-in; success spends one credit', env(async (e) => {
  e.search.geminiEmbed = async () => { throw new Error('skip'); }; const warn = console.warn; console.warn = () => {};
  try {
    await assert.rejects(() => call(e, 'createJob', null, J), code('unauthenticated'));
    e.state.data.set('users/p', user('poster', 0)); e.state.data.set('users/s', user('seeker', 5));
    await assert.rejects(() => call(e, 'createJob', 'p', J), (x) => x.code === 'failed-precondition' && x.message === 'NO_CREDITS');
    await call(e, 'createJob', 's', J); // any member may post: the role is chosen by the action, not the account
    e.state.data.set('users/p', user('poster', 1));
    const r = await call(e, 'createJob', 'p', J);
    assert.ok(e.state.data.get(`jobs/${r.id}`).open); assert.equal(e.state.data.get('users/p').credits, 0);
    await assert.rejects(() => call(e, 'createJob', 'p', J), (x) => x.message === 'NO_CREDITS'); // no free second post
    assert.equal([...e.state.data.keys()].filter(k => k.startsWith('jobs/')).length, 2); // the member's post plus p's one paid post
  } finally { console.warn = warn; }
}));
test('R6 createJob rejects links and enforces the daily cap', env(async (e) => {
  e.state.data.set('users/p', user('poster', 10));
  await assert.rejects(() => call(e, 'createJob', 'p', { ...J, description: 'see http://x.com' }), code('invalid-argument'));
  for (let i = 0; i < 5; i++) e.state.data.set(`jobs/x${i}`, jobDoc({ owner: 'p', created: Date.now() }));
  await assert.rejects(() => call(e, 'createJob', 'p', J), code('resource-exhausted')); assert.equal(e.state.data.get('users/p').credits, 10);
}));
test('R2 applyToJob: no credits, expired job, duplicate, success', env(async (e) => {
  const resumePath = 'resumes/s/1-cv.pdf';
  e.state.data.set('jobs/j1', jobDoc()); e.state.data.set('jobs/old', jobDoc({ expires: Date.now() - 1 })); e.state.data.set('jobs/closed', jobDoc({ open: false }));
  e.state.data.set('users/s', user('seeker', 0));
  await assert.rejects(() => call(e, 'applyToJob', 's', { jobId: 'j1', resumePath }), (x) => x.message === 'NO_CREDITS');
  await assert.rejects(() => call(e, 'applyToJob', 's', { jobId: 'j1', resumePath: 'resumes/other/x.pdf' }), code('invalid-argument'));
  e.state.data.set('users/s', user('seeker', 3));
  for (const jobId of ['old', 'closed', 'missing']) await assert.rejects(() => call(e, 'applyToJob', 's', { jobId, resumePath }), (x) => /no longer open/.test(x.message));
  assert.equal(e.state.data.get('users/s').credits, 3);
  await call(e, 'applyToJob', 's', { jobId: 'j1', resumePath });
  assert.equal(e.state.data.get('users/s').credits, 2);
  await assert.rejects(() => call(e, 'applyToJob', 's', { jobId: 'j1', resumePath }), code('already-exists'));
  assert.equal(e.state.data.get('users/s').credits, 2); // duplicate costs nothing
}));

test('R13 invite then apply: first 2 invited applications are free, the third costs 1 credit', env(async (e) => {
  const resumePath = 'resumes/s/1-cv.pdf';
  e.state.data.set('users/p', user('poster', 0)); e.state.data.set('users/s', user('seeker', 0)); e.state.data.set('users/x', user('seeker', 0));
  e.state.data.set('talent/post1', { owner: 's', open: true, expires: Date.now() + DAY });
  for (const j of ['a', 'b', 'c']) { e.state.data.set(`jobs/${j}`, jobDoc({ owner: 'p' })); await call(e, 'inviteSeeker', 'p', { jobId: j, talentId: 'post1' }); }
  // Someone else's invite gives no free application.
  await assert.rejects(() => call(e, 'applyToJob', 'x', { jobId: 'a', resumePath: 'resumes/x/1-cv.pdf' }), (x) => x.message === 'NO_CREDITS');
  await call(e, 'applyToJob', 's', { jobId: 'a', resumePath }); await call(e, 'applyToJob', 's', { jobId: 'b', resumePath });
  assert.equal(e.state.data.get('applications/a_s').free, true);
  assert.equal(e.state.data.get('users/s').freeInvitedApps, 2);
  await assert.rejects(() => call(e, 'applyToJob', 's', { jobId: 'c', resumePath }), (x) => x.message === 'NO_CREDITS');
  e.state.data.set('users/s', { ...e.state.data.get('users/s'), credits: 1 });
  await call(e, 'applyToJob', 's', { jobId: 'c', resumePath });
  assert.equal(e.state.data.get('applications/c_s').free, false);
  assert.equal(e.state.data.get('users/s').credits, 0);
}));

const tok = (email, extra = {}) => ({ email, email_verified: true, ...extra });
const claim = (e, uid, token) => e.fns.claimWelcomeCredits({ auth: { uid, token }, data: {} });
test('R16 welcome credits: 2 once, with one ledger row; a repeat call adds nothing', env(async (e) => {
  e.state.data.set('users/w', { role: 'member', credits: 0, name: 'W' });
  const r1 = await claim(e, 'w', tok('w@x.com')); assert.deepEqual(r1, { granted: true, credits: 2 });
  assert.equal(e.state.data.get('users/w').credits, 2);
  const r2 = await claim(e, 'w', tok('w@x.com')); assert.equal(r2.granted, false);
  assert.equal(e.state.data.get('users/w').credits, 2); assert.equal(ledgerRows(e).length, 1);
  await assert.rejects(() => call(e, 'claimWelcomeCredits', null, {}), code('unauthenticated'));
}));
test('R16 one gift per PERSON: aliases, dotted Gmail, a new uid after deletion, and the same phone get nothing more', env(async (e) => {
  for (const u of ['a', 'b', 'c', 'd', 'f']) e.state.data.set(`users/${u}`, { role: 'member', credits: 0, name: u });
  assert.equal((await claim(e, 'a', tok('Jo.Hn@gmail.com'))).granted, true);
  assert.equal((await claim(e, 'b', tok('john+x@googlemail.com'))).granted, false, 'alias of the same Gmail');
  assert.equal(e.state.data.get('users/b').credits, 0);
  assert.equal((await claim(e, 'b', tok('john+x@googlemail.com'))).granted, false);
  assert.equal((await claim(e, 'c', { phone_number: "+919876543210" })).granted, true);
  assert.equal((await claim(e, 'd', { phone_number: '+91 98765 43210' })).granted, false, 'same phone, new account');
  assert.equal((await claim(e, 'f', tok('other@x.com', { phone_number: '+919876543210' }))).granted, false, 'one used identity blocks the gift');
}));
test('R16 an unverified or missing identity cannot claim', env(async (e) => {
  e.state.data.set('users/u', { role: 'member', credits: 0, name: 'U' });
  await assert.rejects(() => claim(e, 'u', { email: 'u@x.com', email_verified: false }), code('failed-precondition'));
  await assert.rejects(() => claim(e, 'u', {}), code('failed-precondition'));
  assert.equal(e.state.data.get('users/u').credits, 0);
}));
test('R16 daily circuit breaker stops grants once the day cap is reached', env(async (e) => {
  e.state.data.set(`welcomeDaily/${new Date().toISOString().slice(0, 10)}`, { n: 200 });
  e.state.data.set('users/u', { role: 'member', credits: 0, name: 'U' });
  assert.equal((await claim(e, 'u', tok('u@x.com'))).granted, false); assert.equal(e.state.data.get('users/u').credits, 0);
  assert.notEqual(e.state.data.get('users/u').welcomed, true, 'a refusal by the cap is retried at the next sign-in');
  e.state.data.set(`welcomeDaily/${new Date().toISOString().slice(0, 10)}`, { n: 0 });
  assert.equal((await claim(e, 'u', tok('u@x.com'))).granted, true, 'and succeeds once the cap has room');
}));
test('R16 disposable email domains get no gift, write nothing, and are not burned', env(async (e) => {
  e.state.data.set('users/x', { role: 'member', credits: 0, name: 'X' });
  for (const m of ['x@mailinator.com', 'X+tag@Sub.MailInator.COM', 'x@yopmail.com']) {
    const r = await claim(e, 'x', tok(m)); assert.deepEqual(r, { granted: false, credits: 0, reason: 'disposable-email' });
  }
  assert.equal(e.state.data.get('users/x').credits, 0); assert.notEqual(e.state.data.get('users/x').welcomed, true);
  assert.equal(ledgerRows(e).length, 0); assert.equal([...e.state.data.keys()].filter((k) => k.startsWith('welcomeClaims/')).length, 0);
  assert.equal((await claim(e, 'x', tok('x@x.com'))).granted, true, 'a real email verified later on the same account still gets the gift');
  assert.equal((await claim(e, 'x', tok('x@x.com'))).granted, false); assert.equal(e.state.data.get('users/x').credits, 2);
}));
test('R16 cap reached reports a reason, logs counts only, and does not mark the claim', env(async (e) => {
  const warns = []; const w = console.warn; console.warn = (...a) => warns.push(a.join(' '));
  try {
    e.state.data.set(`welcomeDaily/${new Date().toISOString().slice(0, 10)}`, { n: 100 });
    e.state.data.set('users/c', { role: 'member', credits: 0, name: 'C' });
    const r = await claim(e, 'c', tok('secret.person@x.com')); assert.equal(r.reason, 'daily-cap'); assert.equal(r.granted, false);
  } finally { console.warn = w; }
  assert.ok(warns.some((l) => l.includes('WELCOME_CAP_REACHED')) && !warns.join(' ').includes('secret.person'));
}));
test('R16 a foreign phone number gets no gift (India only), even if Firebase let it sign in', env(async (e) => {
  e.state.data.set('users/f', { role: 'member', credits: 0, name: 'F' });
  await assert.rejects(() => claim(e, 'f', { phone_number: '+14155550123' }), code('failed-precondition'));
}));

const asOwner = (e, uid, data, name) => e.fns[name]({ auth: { uid, token: { email: 'boss@x.com', email_verified: true } }, data });
const JOB = { title: 'Dev', location: 'Pune', currency: 'INR', current: 1, expected: 2, description: 'APIs with ASP.NET Core' };
test('R17 owner posts cost nothing, are marked, and get a higher daily cap; others are unchanged', env(async (e) => {
  e.state.secrets.OWNER_EMAILS = 'boss@x.com';
  e.state.data.set('users/o', { role: 'member', credits: 0, name: 'Boss' });
  const r = await asOwner(e, 'o', JOB, 'createJob');
  assert.equal(e.state.data.get('users/o').credits, 0); assert.equal(e.state.data.get(`jobs/${r.id}`).ownerFree, true);
  for (let i = 0; i < 6; i++) await asOwner(e, 'o', { ...JOB, title: 'D' + i }, 'createJob'); // past the normal cap of 5
  // a non-owner with no credits still cannot post
  e.state.data.set('users/n', { role: 'member', credits: 0, name: 'N' });
  await assert.rejects(() => e.fns.createJob({ auth: { uid: 'n', token: { email: 'n@x.com', email_verified: true } }, data: JOB }), code('failed-precondition'));
  // an unverified token with the owner address gets no free post
  await assert.rejects(() => e.fns.createJob({ auth: { uid: 'n', token: { email: 'boss@x.com', email_verified: false } }, data: JOB }), code('failed-precondition'));
}));

test('R17 ownerCheck tells the browser if it is an owner (verified email on the list only)', env(async (e) => {
  e.state.secrets.OWNER_EMAILS = 'boss@x.com';
  assert.deepEqual(await e.fns.ownerCheck({ auth: { uid: 'o', token: { email: 'Boss@x.com', email_verified: true } } }), { owner: true });
  assert.deepEqual(await e.fns.ownerCheck({ auth: { uid: 'o', token: { email: 'boss@x.com', email_verified: false } } }), { owner: false });
  await assert.rejects(() => e.fns.ownerCheck({ auth: null }), code('unauthenticated'));
}));

test('R19 createJob and createTalent refuse scam wording and charge nothing; salary text passes', env(async (e) => {
  e.state.data.set('users/s', { role: 'member', credits: 3, name: 'S' });
  await assert.rejects(() => call(e, 'createJob', 's', { ...JOB, description: 'Pay a registration fee to start' }), code('invalid-argument'));
  await assert.rejects(() => call(e, 'createTalent', 's', { headline: 'Dev', location: 'Pune', skills: 'azure', about: 'Message us on WhatsApp' }), code('invalid-argument'));
  assert.equal(e.state.data.get('users/s').credits, 3);
  await call(e, 'createJob', 's', { ...JOB, description: 'We pay Rs 50000 per month. Telegram bots team.' });
  assert.equal(e.state.data.get('users/s').credits, 2);
}));
test('R19 an application note of 300k characters is handled quickly (no regex blow-up)', env(async (e) => {
  e.state.data.set('users/b', { role: 'member', credits: 3, name: 'B' }); e.state.data.set('users/p', { role: 'member', credits: 3, name: 'P' });
  const j = await call(e, 'createJob', 'p', JOB);
  const t0 = Date.now(); await call(e, 'applyToJob', 'b', { jobId: j.id, note: 'a'.repeat(300000), resumePath: 'resumes/b/x.pdf' }).catch(() => {});
  assert.ok(Date.now() - t0 < 2000, 'took ' + (Date.now() - t0) + ' ms');
}));
