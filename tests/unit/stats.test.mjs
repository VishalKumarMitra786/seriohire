import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { loadFunctions } = require('../stubs/load-functions.cjs');
const S = require('../../firebase/functions/stats.js');

// R23 public counters. Functions run against the in-memory fake (see tests/stubs/load-functions.cjs).
const env = (fn) => async () => { const e = loadFunctions(); e.search.geminiEmbed = async () => { throw new Error('skip'); }; const w = console.warn, l = console.log; console.warn = () => {}; console.log = () => {};
  try { await fn(e); } finally { console.warn = w; console.log = l; e.restore(); } };
const call = (e, name, uid, data, token) => e.fns[name]({ auth: uid ? { uid, token: token || {} } : null, data });
const code = (c) => (x) => x.code === c;
const J = { title: 'Dev', location: 'Pune', description: 'APIs' };
const stats = (e) => e.state.data.get('stats/public');
const setup = (e, status = 'applied') => { e.state.data.set('applications/j1_a', { jobId: 'j1', jobOwner: 'poster', applicant: 'a', status, created: 1, updated: 1 }); };
const OWNER_TOKEN = { email: 'boss@x.com', email_verified: true };

test('R23 createJob adds exactly 1 to jobsPosted per accepted post, in the same transaction as the credit', env(async (e) => {
  e.state.data.set('users/p', { credits: 3, name: 'P' });
  assert.equal(stats(e), undefined);
  await call(e, 'createJob', 'p', J); assert.equal(stats(e).jobsPosted, 1); assert.equal(e.state.data.get('users/p').credits, 2);
  await call(e, 'createJob', 'p', J); assert.equal(stats(e).jobsPosted, 2); assert.ok(Number.isFinite(stats(e).updated));
  assert.equal(stats(e).offersMade, undefined);
}));

test('R23 a rejected or failed post is never counted (no credit, scam screen, link, daily cap, signed out)', env(async (e) => {
  e.state.data.set('users/p', { credits: 0, name: 'P' }); e.state.data.set('users/rich', { credits: 20, name: 'R' });
  await assert.rejects(() => call(e, 'createJob', 'p', J), (x) => x.message === 'NO_CREDITS');
  await assert.rejects(() => call(e, 'createJob', 'rich', { ...J, description: 'Registration fee required, pay a deposit' }), code('invalid-argument'));
  await assert.rejects(() => call(e, 'createJob', 'rich', { ...J, description: 'see http://x.com' }), code('invalid-argument'));
  await assert.rejects(() => call(e, 'createJob', 'rich', { ...J, title: '' }), code('invalid-argument'));
  await assert.rejects(() => call(e, 'createJob', null, J), code('unauthenticated'));
  assert.equal(stats(e), undefined); assert.equal(e.state.data.get('users/rich').credits, 20);
  for (let i = 0; i < 5; i++) await call(e, 'createJob', 'rich', J);
  await assert.rejects(() => call(e, 'createJob', 'rich', J), code('resource-exhausted'));
  assert.equal(stats(e).jobsPosted, 5);
}));

test('R23 owner-free posts count; closing or hiding a job never lowers the number', env(async (e) => {
  e.state.secrets.OWNER_EMAILS = 'boss@x.com'; e.state.data.set('users/boss', { credits: 0, name: 'B' });
  const r = await call(e, 'createJob', 'boss', J, OWNER_TOKEN); assert.equal(stats(e).jobsPosted, 1); assert.equal(e.state.data.get('users/boss').credits, 0);
  e.state.data.set(`jobs/${r.id}`, { ...e.state.data.get(`jobs/${r.id}`), open: false, reporters: ['x', 'y', 'z'], expires: 1 });
  assert.equal(stats(e).jobsPosted, 1);
}));

test('R23 setApplicationStatus: Offered counts once, toggling away and back does not count again, nothing ever goes down', env(async (e) => {
  setup(e);
  const set = (status) => call(e, 'setApplicationStatus', 'poster', { applicationId: 'j1_a', status });
  assert.deepEqual(await set('shortlisted'), { ok: true, counted: false }); assert.equal(stats(e), undefined);
  assert.deepEqual(await set('offered'), { ok: true, counted: true });
  const a = e.state.data.get('applications/j1_a'); assert.equal(a.status, 'offered'); assert.equal(a.offerCounted, true); assert.ok(a.offeredAt > 0);
  assert.equal(stats(e).offersMade, 1);
  const at = a.offeredAt;
  await set('rejected'); assert.equal(stats(e).offersMade, 1);
  await set('offered'); await set('offered'); await set('interview'); await set('offered');
  assert.equal(stats(e).offersMade, 1); assert.equal(e.state.data.get('applications/j1_a').offeredAt, at); assert.equal(e.state.data.get('applications/j1_a').status, 'offered');
  await set('applied'); assert.equal(stats(e).offersMade, 1); assert.equal(e.state.data.get('applications/j1_a').offerCounted, true);
}));

test('R23 two different applications each count once; jobs and offers counters are independent', env(async (e) => {
  setup(e); e.state.data.set('applications/j1_b', { jobId: 'j1', jobOwner: 'poster', applicant: 'b', status: 'applied' });
  e.state.data.set('users/poster', { credits: 1, name: 'P' }); await call(e, 'createJob', 'poster', J);
  for (const id of ['j1_a', 'j1_b', 'j1_a', 'j1_b']) await call(e, 'setApplicationStatus', 'poster', { applicationId: id, status: 'offered' });
  assert.equal(stats(e).offersMade, 2); assert.equal(stats(e).jobsPosted, 1);
}));

test('R23 setApplicationStatus: only the poster of that job; wrong caller, stranger and missing id change nothing', env(async (e) => {
  setup(e);
  const bad = async (uid, data, c) => assert.rejects(() => call(e, 'setApplicationStatus', uid, data), code(c));
  await bad(null, { applicationId: 'j1_a', status: 'offered' }, 'unauthenticated');
  await bad('a', { applicationId: 'j1_a', status: 'offered' }, 'permission-denied'); // the applicant cannot offer themselves
  await bad('stranger', { applicationId: 'j1_a', status: 'offered' }, 'permission-denied');
  await bad('poster', { applicationId: 'nope', status: 'offered' }, 'permission-denied');
  await bad('poster', { applicationId: 'j1_a', status: 'hired' }, 'invalid-argument');
  await bad('poster', { applicationId: 'j1_a', status: 'OFFERED' }, 'invalid-argument');
  await bad('poster', { applicationId: 'j1_a', status: ['offered'] }, 'invalid-argument');
  await bad('poster', { applicationId: 'j1_a' }, 'invalid-argument');
  await bad('poster', { status: 'offered' }, 'invalid-argument');
  await bad('poster', { applicationId: 'a/b', status: 'offered' }, 'invalid-argument');
  await bad('poster', { applicationId: { x: 1 }, status: 'offered' }, 'invalid-argument');
  await bad('poster', undefined, 'invalid-argument');
  assert.equal(e.state.data.get('applications/j1_a').status, 'applied'); assert.equal(e.state.data.get('applications/j1_a').offerCounted, undefined); assert.equal(stats(e), undefined);
}));

test('R23 the client cannot send offerCounted, offeredAt or counters through the callable', env(async (e) => {
  setup(e);
  await call(e, 'setApplicationStatus', 'poster', { applicationId: 'j1_a', status: 'rejected', offerCounted: true, offeredAt: 5, offersMade: 999 });
  assert.equal(e.state.data.get('applications/j1_a').offerCounted, undefined); assert.equal(e.state.data.get('applications/j1_a').offeredAt, undefined); assert.equal(stats(e), undefined);
}));

test('R23 backfillPublicStats: owner only, validated, dry run is the default and writes nothing', env(async (e) => {
  e.state.secrets.OWNER_EMAILS = 'boss@x.com'; const now = Date.now();
  e.state.data.set('jobs/o1', { created: now - 5000 }); setup(e, 'offered');
  await assert.rejects(() => call(e, 'backfillPublicStats', null, { cutoffMs: now }), code('unauthenticated'));
  await assert.rejects(() => call(e, 'backfillPublicStats', 'x', { cutoffMs: now, dryRun: false }, { email: 'boss@x.com' }), code('permission-denied')); // unverified email
  await assert.rejects(() => call(e, 'backfillPublicStats', 'x', { cutoffMs: now, dryRun: false }, { email: 'me@x.com', email_verified: true }), code('permission-denied'));
  for (const c of [undefined, 'now', -1, 0, 1.5, now + 1e9, NaN]) await assert.rejects(() => call(e, 'backfillPublicStats', 'boss', { cutoffMs: c }, OWNER_TOKEN), code('invalid-argument'));
  const r = await call(e, 'backfillPublicStats', 'boss', { cutoffMs: now }, OWNER_TOKEN);
  assert.deepEqual(r, { dryRun: true, jobs: 1, offers: 1, applicants: 0, markerExists: false, jobsApplied: false });
  assert.equal(stats(e), undefined); assert.equal(e.state.data.has('statsMeta/backfill'), false); assert.equal(e.state.data.get('applications/j1_a').offerCounted, undefined);
}));

test('R23 backfill applies once: jobs before the cutoff and offered applications, never twice, never over live counts', env(async (e) => {
  e.state.secrets.OWNER_EMAILS = 'boss@x.com'; const now = Date.now();
  e.state.data.set('jobs/old1', { created: now - 9000 }); e.state.data.set('jobs/old2', { created: now - 8000 }); e.state.data.set('jobs/new', { created: now + 1000 });
  setup(e, 'offered'); e.state.data.set('applications/j2_c', { jobOwner: 'poster', status: 'rejected' });
  e.state.data.set('applications/j3_d', { jobOwner: 'poster', status: 'offered', offerCounted: true, offeredAt: 1 }); // already counted by the live path
  e.state.data.set('stats/public', { jobsPosted: 1, offersMade: 1, updated: 1 }); // live posts already counted after the deploy
  const run = () => call(e, 'backfillPublicStats', 'boss', { cutoffMs: now, dryRun: false }, OWNER_TOKEN);
  const r = await run();
  assert.deepEqual(r, { dryRun: false, jobs: 2, offers: 1, applicants: 0, markerExists: false, jobsApplied: true });
  assert.equal(stats(e).jobsPosted, 3); assert.equal(stats(e).offersMade, 2);
  assert.equal(e.state.data.get('applications/j1_a').offerCounted, true); assert.equal(e.state.data.get('applications/j1_a').status, 'offered');
  assert.equal(e.state.data.get('applications/j2_c').offerCounted, undefined);
  assert.equal(e.state.data.get('statsMeta/backfill').done, true); assert.equal(e.state.data.get('statsMeta/backfill').cutoff, now); assert.equal(e.state.data.get('statsMeta/backfill').jobs, 2);
  const again = await run(); // a second run adds nothing
  assert.deepEqual(again, { dryRun: false, jobs: 2, offers: 0, applicants: 0, markerExists: true, jobsApplied: false });
  assert.equal(stats(e).jobsPosted, 3); assert.equal(stats(e).offersMade, 2);
  await call(e, 'setApplicationStatus', 'poster', { applicationId: 'j1_a', status: 'offered' }); // live path sees the flag the backfill set
  assert.equal(stats(e).offersMade, 2);
}));

const openJob = (e, id) => e.state.data.set(`jobs/${id}`, { owner: 'poster', title: 'T', open: true, expires: Date.now() + 1e6 });
const applyAs = (e, uid, jobId, extra = {}) => call(e, 'applyToJob', uid, { jobId, resumePath: `resumes/${uid}/cv.pdf`, ...extra });

test('R23 applicants: a person counts once, on their first application, in the same transaction', env(async (e) => {
  openJob(e, 'j1'); openJob(e, 'j2'); e.state.data.set('users/a', { credits: 3, name: 'A' }); e.state.data.set('users/b', { credits: 1, name: 'B' });
  await applyAs(e, 'a', 'j1'); assert.equal(stats(e).applicants, 1); assert.equal(e.state.data.get('users/a').applicantCounted, true); assert.equal(e.state.data.get('users/a').credits, 2);
  await applyAs(e, 'a', 'j2'); assert.equal(stats(e).applicants, 1);
  await applyAs(e, 'b', 'j1'); assert.equal(stats(e).applicants, 2);
  e.state.data.delete('applications/j1_a'); e.state.data.delete('applications/j2_a'); openJob(e, 'j3'); // purged applications do not make them new again
  await applyAs(e, 'a', 'j3'); assert.equal(stats(e).applicants, 2);
  assert.equal(stats(e).jobsPosted, undefined); assert.equal(stats(e).offersMade, undefined);
}));

test('R23 applicants: refused applications count nobody, and the request cannot set the number or the flag', env(async (e) => {
  openJob(e, 'j1'); e.state.data.set('users/poor', { credits: 0, name: 'P' }); e.state.data.set('users/poster', { credits: 3, name: 'O' });
  await assert.rejects(() => applyAs(e, 'poor', 'j1'), (x) => x.message === 'NO_CREDITS');
  await assert.rejects(() => applyAs(e, 'poster', 'j1'), code('failed-precondition'));
  await assert.rejects(() => applyAs(e, 'poor', 'gone'), code('failed-precondition'));
  await assert.rejects(() => applyAs(e, null, 'j1'), code('unauthenticated'));
  assert.equal(stats(e), undefined); assert.equal(e.state.data.get('users/poor').applicantCounted, undefined);
  e.state.data.set('users/c', { credits: 1, name: 'C' });
  await applyAs(e, 'c', 'j1', { applicantCounted: true, applicants: 999 }); assert.equal(stats(e).applicants, 1);
}));

test('R23 backfill counts each earlier applicant once, also after the jobs marker exists, and never twice', env(async (e) => {
  e.state.secrets.OWNER_EMAILS = 'boss@x.com'; const now = Date.now();
  e.state.data.set('statsMeta/backfill', { done: true, cutoff: now - 1, jobs: 2, offers: 1 }); // staging: the first backfill already ran
  e.state.data.set('stats/public', { jobsPosted: 2, offersMade: 1, applicants: 1, updated: 1 });
  e.state.data.set('users/a', { credits: 0 }); e.state.data.set('users/b', { credits: 0 }); e.state.data.set('users/live', { credits: 0, applicantCounted: true });
  for (const [id, applicant] of [['j1_a', 'a'], ['j2_a', 'a'], ['j1_b', 'b'], ['j1_live', 'live'], ['j1_nouser', 'nouser']]) e.state.data.set(`applications/${id}`, { applicant, status: 'applied' });
  const run = (dryRun) => call(e, 'backfillPublicStats', 'boss', { cutoffMs: now, dryRun }, OWNER_TOKEN);
  assert.equal((await run(true)).applicants, 2); assert.equal(stats(e).applicants, 1); assert.equal(e.state.data.get('users/a').applicantCounted, undefined);
  const r = await run(false); assert.equal(r.applicants, 2); assert.equal(r.jobsApplied, false);
  assert.equal(stats(e).applicants, 3); assert.equal(stats(e).jobsPosted, 2); assert.equal(stats(e).offersMade, 1);
  assert.equal(e.state.data.get('statsMeta/backfill').applicants, 2); assert.equal(e.state.data.has('users/nouser'), false);
  assert.equal((await run(false)).applicants, 0); assert.equal(stats(e).applicants, 3);
}));

test('R23 pure helpers: validators and the status transaction never decrement', async () => {
  assert.deepEqual(S.STATUSES, ['applied', 'shortlisted', 'interview', 'offered', 'rejected']);
  assert.ok(S.validStatus('offered')); assert.ok(!S.validStatus('hired')); assert.ok(!S.validStatus(undefined)); assert.ok(!S.validStatus('constructor'));
  assert.ok(S.validAppId('j_u')); assert.ok(!S.validAppId('')); assert.ok(!S.validAppId('a/b')); assert.ok(!S.validAppId('x'.repeat(201))); assert.ok(!S.validAppId(5));
  assert.ok(S.validCutoff(1e12, 2e12)); assert.ok(!S.validCutoff(3e12, 2e12)); assert.ok(!S.validCutoff(0)); assert.ok(!S.validCutoff('1'));
  const writes = []; const tx = { get: async () => ({ exists: true, data: () => ({ jobOwner: 'p', offerCounted: true }) }), update: (r, d) => writes.push(['u', d]), set: (r, d) => writes.push(['s', d]) };
  const inc = (n) => ({ inc: n }); const fail = (c, m) => Object.assign(new Error(m), { code: c });
  const r = await S.changeStatus(tx, { appRef: {}, statsRef: {}, inc, fail }, { uid: 'p', status: 'offered' }, 5);
  assert.equal(r.counted, false); assert.equal(writes.length, 1); assert.deepEqual(writes[0], ['u', { status: 'offered', updated: 5 }]);
  assert.ok(!JSON.stringify(writes).includes('"inc":-')); // no decrement anywhere
});
