// R27 monthly spend pause (ADR 0005): budget messages, enforcement in the functions, manual override and the web stores.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { loadFunctions } = require('../stubs/load-functions.cjs');
const S = require('../../firebase/functions/spend.js');

const NOW = Date.parse('2026-12-09T10:00:00Z');
const DEC = '2026-12-01T08:00:00Z', NOV = '2026-11-01T07:00:00Z', JAN = '2027-01-01T08:00:00Z';
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64');
const budget = (costAmount, costIntervalStart = DEC, extra = {}) => b64({ budgetDisplayName: 'x', costAmount, costIntervalStart, budgetAmount: 5000, currencyCode: 'INR', ...extra });

// The real functions on the in-memory database, with a fixed clock and quiet, recorded logs.
const env = (fn) => async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  const logs = [];
  for (const level of ['log', 'warn', 'error']) t.mock.method(console, level, (...a) => logs.push(a.join(' ')));
  const e = loadFunctions(); e.logs = logs;
  e.publish = (data) => e.fns.spendBudgetAlert({ data: { message: { data } } });
  e.state_ = () => e.state.data.get('spendState/current');
  e.flag = () => e.state.data.get('siteStatus/public')?.paused;
  try { await fn(e, t); } finally { e.restore(); }
};
const call = (e, name, uid, data) => e.fns[name]({ auth: uid ? { uid, token: {} } : null, data });
const pausedError = (x) => x.code === 'failed-precondition' && x.message === S.PAUSED_MSG;

test('R27 a message under the limit stays open; at the limit it pauses; only one boolean is public', env(async (e) => {
  await e.publish(budget(4999.99));
  assert.equal(e.flag(), false);
  await e.publish(budget(5000));
  assert.equal(e.flag(), true);
  assert.deepEqual(e.state.data.get('siteStatus/public'), { paused: true });
  assert.equal(e.state_().cost, 5000);
  assert.ok(e.logs.some((l) => l.startsWith('SPEND PAUSE ON')));
}));

test('R27 duplicate and out-of-order messages cannot un-pause within the month', env(async (e) => {
  await e.publish(budget(6000));
  await e.publish(budget(6000));
  await e.publish(budget(100)); // an earlier message delivered late
  assert.equal(e.flag(), true);
  assert.equal(e.state_().cost, 6000);
  assert.equal(e.logs.filter((l) => l.startsWith('SPEND PAUSE ON')).length, 1);
}));

test('R27 old-month and future-month messages change nothing and are logged', env(async (e) => {
  await e.publish(budget(9999, NOV));
  assert.equal(e.state_(), undefined, 'an old over-limit message does not pause a fresh site');
  await e.publish(budget(6000));
  await e.publish(budget(0, NOV));
  await e.publish(budget(0, JAN));
  assert.equal(e.flag(), true);
  assert.equal(e.state_().month, '2026-12');
  for (const reason of ['old-month', 'future-month']) assert.ok(e.logs.some((l) => l.includes(`IGNORED ${reason}`)), reason);
}));

test('R27 wrong currency or a malformed message never flips the state, and each is logged', env(async (e) => {
  await e.publish(budget(100));
  const bad = [budget(999999, DEC, { currencyCode: 'USD' }), budget(999999, DEC, { currencyCode: undefined }), b64('not json'), b64('null'), '', undefined,
    budget('6000'), budget(-1), budget(null), budget(6000, 'soon'), budget(6000, null)];
  for (const data of bad) assert.ok((await e.publish(data)).ignored, String(data));
  assert.equal(e.flag(), false);
  assert.equal(e.state_().cost, 100);
  assert.equal(e.logs.filter((l) => l.startsWith('SPEND BUDGET IGNORED')).length, bad.length);
}));

test('R27 it resumes by itself when a new budget month starts below the limit', env(async (e, t) => {
  await e.publish(budget(7000));
  t.mock.timers.setTime(Date.parse('2027-01-01T12:00:00Z'));
  await e.publish(budget(7000)); // late December message after the month changed
  assert.equal(e.flag(), true);
  await e.publish(budget(3, JAN));
  assert.equal(e.flag(), false);
  assert.equal(e.state_().month, '2027-01');
  assert.ok(e.logs.some((l) => l.startsWith('SPEND PAUSE OFF')));
}));

test('R27 budget months follow US Pacific time', () => {
  assert.equal(S.monthOf(Date.parse('2027-01-01T07:59:00Z')), '2026-12');
  assert.equal(S.monthOf(Date.parse('2027-01-01T08:00:00Z')), '2027-01');
  assert.equal(S.parseBudget(budget(1, '2027-01-01T00:00:00Z')).month, '2027-01');
  assert.equal(S.parseBudget(budget(1, '2026-07-01T07:00:00Z')).month, '2026-07');
});

test('R27 the limit comes from SPEND_LIMIT_INR, default 5000; a bad value falls back', env(async (e) => {
  e.state.params = { SPEND_LIMIT_INR: '200' };
  await e.publish(budget(200));
  assert.equal(e.flag(), true);
  e.state.params = { SPEND_LIMIT_INR: '9000' };
  await e.publish(budget(250));
  assert.equal(e.flag(), false, 'raising the limit takes effect on the next message');
  for (const bad of ['', 'abc', '0', '-5', undefined]) assert.equal(S.limitOf(bad), 5000);
  for (const f of ['production', 'staging', 'local']) assert.match(readFileSync(new URL(`../../firebase/functions/env/${f}.env`, import.meta.url), 'utf8'), /^SPEND_LIMIT_INR=5000\r?$/m, f);
}));

test('R27 manual override: force pause stays until removed; resume lasts for its month only', env(async (e, t) => {
  await e.publish(budget(10));
  const edit = async (patch) => { e.state.data.set('spendState/current', { ...e.state_(), ...patch }); await e.fns.spendPauseMirror(); };
  await edit({ override: ' Pause ' });
  assert.equal(e.flag(), true);
  await assert.rejects(() => call(e, 'createJob', 'u1', {}), pausedError);
  await e.publish(budget(11));
  assert.equal(e.flag(), true, 'a budget message does not lift a forced pause');
  await edit({ override: undefined });
  assert.equal(e.flag(), false);
  await e.publish(budget(6000));
  await edit({ override: 'resume' });
  assert.equal(e.flag(), false);
  await e.publish(budget(6100));
  assert.equal(e.flag(), false, 'resume holds for the rest of the month');
  t.mock.timers.setTime(Date.parse('2027-01-02T12:00:00Z'));
  await e.publish(budget(6000, JAN));
  assert.equal(e.flag(), true, 'next month the limit applies again');
  assert.equal(e.state_().override, undefined);
  await edit({ override: 'stop' });
  assert.equal(e.flag(), true, 'an unknown word is ignored');
  assert.ok(e.logs.some((l) => l.startsWith('SPEND OVERRIDE UNKNOWN')));
  e.state.data.delete('spendState/current'); await e.fns.spendPauseMirror();
  assert.equal(e.flag(), false);
}));

const seed = (e) => {
  const far = NOW + 864e5;
  e.state.data.set('users/u1', { name: 'U', credits: 5 });
  e.state.data.set('jobs/j1', { owner: 'u2', title: 'Dev', location: 'Pune', open: true, expires: far, created: 1 });
  e.state.data.set('jobs/mine', { owner: 'u1', title: 'Ops', location: 'Pune', open: true, expires: far, created: 1 });
  e.state.data.set('talent/t1', { owner: 'u3', open: true, expires: far });
};
const ACTIONS = [
  ['createJob', { title: 'Cook', location: 'Pune' }],
  ['createTalent', { headline: 'Cook', location: 'Pune', skills: 'food' }],
  ['applyToJob', { jobId: 'j1', resumePath: 'resumes/u1/a.pdf' }],
  ['inviteSeeker', { jobId: 'mine', talentId: 't1' }],
  ['createOrder', { currency: 'INR', packIndex: 0 }],
];
const owner = (name, data) => (e) => e.fns[name]({ auth: { uid: 'boss', token: { email: 'boss@example.com', email_verified: true } }, data });

test('R27 while paused the functions refuse every new post, application, invitation, import and order, and change nothing', env(async (e) => {
  seed(e); e.state.secrets.OWNER_EMAILS = 'boss@example.com';
  e.state.params = { OWNER_IMPORT_ENABLED: true, IMPORT_EMAIL_ENABLED: true };
  await e.publish(budget(5000));
  const before = JSON.stringify([...e.state.data]);
  for (const [name, data] of ACTIONS) await assert.rejects(() => call(e, name, 'u1', data), pausedError, name);
  for (const [name, data] of [['createImport', { kind: 'job' }], ['resendImportEmail', { id: 'x' }]]) await assert.rejects(() => owner(name, data)(e), pausedError, name);
  await assert.rejects(() => owner('createJob', { title: 'Cook', location: 'Pune' })(e), pausedError, 'owners too');
  assert.equal(JSON.stringify([...e.state.data]), before);
  assert.equal(e.state.razorpayCalls.length, 0);
  await assert.rejects(() => call(e, 'createJob', null, {}), (x) => x.code === 'unauthenticated');
}));

test('R27 the same actions work again when not paused', env(async (e) => {
  seed(e);
  await e.publish(budget(4000));
  e.search.geminiEmbed = async () => [1];
  for (const [name, data] of ACTIONS) await call(e, name, 'u1', data);
  assert.equal(e.state.razorpayCalls.length, 1);
}));

test('R27 no AI call while paused: search says paused and writes nothing', env(async (e) => {
  seed(e); let embedded = 0; e.search.geminiEmbed = async () => { embedded++; return [1]; };
  await e.publish(budget(5000));
  assert.deepEqual(await call(e, 'searchJobs', 'u1', { q: 'developer' }), { ids: [], mode: 'paused' });
  assert.equal(embedded, 0);
  assert.ok(![...e.state.data.keys()].some((k) => k.startsWith('searchUsage/') || k.startsWith('queryCache/')));
}));

test('R27 the webhook still credits and still takes back refunds while paused', env(async (e) => {
  e.state.data.set('users/u1', { name: 'U', credits: 0 });
  e.state.data.set('orders/o1', { uid: 'u1', credits: 5, amount: 4500, currency: 'INR' });
  await e.publish(budget(9000));
  const hook = async (body) => {
    const raw = Buffer.from(JSON.stringify(body));
    const sig = crypto.createHmac('sha256', e.state.secrets.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex');
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, send(b) { this.body = b; return this; } };
    await e.fns.razorpayWebhook({ method: 'POST', rawBody: raw, body, get: () => sig }, res);
    return res;
  };
  assert.equal((await hook({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay1', order_id: 'o1', amount: 4500, currency: 'INR' } } } })).body, 'ok');
  assert.equal(e.state.data.get('users/u1').credits, 5);
  assert.equal((await hook({ event: 'refund.processed', payload: { refund: { entity: { id: 'r1', payment_id: 'pay1', amount: 4500, currency: 'INR' } } } })).statusCode, 200);
  assert.equal(e.state.data.get('users/u1').credits, 0);
}));

test('R27 account deletion still works while paused', env(async (e) => {
  e.state.data.set('users/u1', { name: 'U', credits: 2 });
  e.state.auth = { deleteUser: async () => {} };
  await e.publish(budget(9000));
  await call(e, 'deleteMyData', 'u1');
  assert.equal(e.state.data.get('users/u1').deleted, true);
}));

test('R27 the function touches only its two documents: no billing or IAM code', () => {
  const src = readFileSync(new URL('../../firebase/functions/spend.js', import.meta.url), 'utf8');
  assert.deepEqual([...src.matchAll(/require\(/g)].length, 0);
  assert.doesNotMatch(src, /cloudbilling|updateBillingInfo|setIamPolicy|fetch\(/i);
});

test('R27 demo store mirrors the pause: paid actions refused with the server message, reading still works', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { store, PAUSED_MSG } = await import('../../public/js/store.js');
  assert.equal(PAUSED_MSG, S.PAUSED_MSG, 'same words as the server');
  store.signIn({ email: 'a@x.com', name: 'A' });
  mem.set('jb_demo_paused', '1');
  assert.equal(store.sitePaused(), true);
  const refused = (x) => x.message === PAUSED_MSG;
  await assert.rejects(() => store.createJob({ title: 'T', location: 'L', description: '' }), refused);
  await assert.rejects(async () => store.createTalent({ headline: 'H', location: 'L', skills: 'a' }), refused);
  await assert.rejects(async () => store.invite('t', 'j'), refused);
  await assert.rejects(() => store.apply('j'), refused);
  await assert.rejects(async () => store.testCheckout(1), refused);
  assert.equal(store.session().credits, 2);
  assert.deepEqual(store.listJobs(), []);
  mem.delete('jb_demo_paused');
  assert.equal(store.sitePaused(), false);
});

test('R27 web store reads the one public flag, caches it, and a failed read means not paused', async () => {
  const reads = [];
  let flag = null;
  globalThis.__fb = { auth: { currentUser: null }, callables: {}, getDoc: async (r) => { reads.push(r.path); if (flag === null) throw new Error('offline'); return { exists: () => true, data: () => ({ paused: flag }) }; } };
  const { createStore } = await import('../../public/js/store-firebase.js');
  const store = createStore({});
  assert.equal(await store.sitePaused(), false);
  flag = true;
  assert.equal(await store.sitePaused(), true, 'a failure is not cached');
  flag = false;
  assert.equal(await store.sitePaused(), true, 'cached for a minute');
  assert.deepEqual(reads, ['siteStatus/public', 'siteStatus/public']);
});
