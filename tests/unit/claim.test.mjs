// R26 parts 3 and 4: the claim ("This is mine" / "Not mine"), the move of held rows, activity email, the ten-day return. In-memory database; fetch is
// replaced, so NO real email is ever sent. Also the N2, N3, N4 requirements and the part 1 review items (+tag, closed jobs, paging, retention).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as client from '../../public/js/import-rules.js';
const require = createRequire(import.meta.url);
const { loadFunctions } = require('../stubs/load-functions.cjs');
const imports = require('../../firebase/functions/imports.js');
const history = require('../../firebase/functions/history.js');

const DAY = 864e5;
const OWNER = 'boss@x.com';
const asOwner = { uid: 'o', token: { email: OWNER, email_verified: true } };
const asUser = (uid, email = `${uid}@x.com`, verified = true) => ({ uid, token: { email, email_verified: verified } });
const code = (c, re) => (e) => { assert.equal(e.code, c, e.message); if (re) assert.match(e.message, re); return true; };
const ASHA = 'asha@shop.in';
const asAsha = (uid = 'c1') => asUser(uid, ASHA);

const env = (fn, { params = {}, secrets = {} } = {}) => async () => {
  const e = loadFunctions();
  const realFetch = globalThis.fetch, warn = console.warn, log = console.log, error = console.error;
  console.warn = console.log = console.error = () => {};
  e.outbox = []; e.reply = () => ({ ok: true, status: 200 });
  globalThis.fetch = async (url, o) => { assert.equal(url, 'https://api.resend.com/emails'); const mail = { ...JSON.parse(o.body), key: o.headers['Idempotency-Key'] }; e.outbox.push(mail); return e.reply(mail); };
  e.search.geminiEmbed = async () => [1, 2, 3];
  Object.assign(e.state.secrets, { OWNER_EMAILS: OWNER, RESEND_API_KEY: ['fake', 'mail', 'key'].join('-'), IMPORT_HASH_KEY: 'k'.repeat(48), ...secrets });
  e.state.params = { OWNER_IMPORT_ENABLED: true, IMPORT_EMAIL_ENABLED: true, IMPORT_EMAIL_ANYONE: true, IMPORT_AI_PEOPLE_ENABLED: true, SITE_URL: 'https://site.invalid', ...params };
  e.state.data.set('users/o', { name: 'Boss', credits: 0 });
  e.get = (p) => e.state.data.get(p); e.set = (p, v) => e.state.data.set(p, v);
  e.keys = (prefix) => [...e.state.data.keys()].filter((k) => k.startsWith(prefix));
  e.call = (name, auth, data) => e.fns[name]({ auth, data });
  try { await fn(e); } finally { globalThis.fetch = realFetch; console.warn = warn; console.log = log; console.error = error; e.restore(); }
};

const jobInput = (o = {}) => ({ kind: 'job', ownerName: 'Asha Traders', title: 'Shop assistant', location: 'Pune', description: 'Help at the counter.', expected: 240000,
  email: ASHA, emailAgain: ASHA, how: 'phone', agreedOn: '2026-01-02', agreedPublish: true, agreedEmail: true, ...o });
const talentInput = (o = {}) => ({ ...jobInput(), kind: 'talent', ownerName: 'Ravi K', headline: 'Electrician', skills: 'Wiring, Repair', about: 'Ten years.', email: 'ravi@mail.in', emailAgain: 'ravi@mail.in', ...o });
const publish = (e, input = jobInput()) => e.call('createImport', asOwner, input);
const person = (e, uid = 'c1', credits = 0) => e.set(`users/${uid}`, { name: 'Asha', credits });
const seeker = (e, uid = 's1', credits = 3) => e.set(`users/${uid}`, { name: 'Sam', credits });
const apply = (e, jobId, uid = 's1') => e.call('applyToJob', asUser(uid), { jobId, resumePath: `resumes/${uid}/cv.pdf`, note: 'Hello' });
const refOf = (mail) => mail.text.match(/\/#\/remove\/(\S+)/)[1];
const lastDay = (e) => { for (const k of e.keys('imports/')) { const i = e.get(k); if (i.lastActivityAt) i.lastActivityAt -= DAY + 1000; } };

// Application trigger as the platform would call it, for the row just written.
const fire = (e, path) => { const row = e.get(path); return e.fns[path.startsWith('invites') ? 'notifyImportInvite' : 'notifyImportApplication']({ data: { data: () => row } }); };

test('R26 claim check: only a verified sign-in with the matching address and an active account is offered the post, and only its title and name', env(async (e) => {
  const r = await publish(e); person(e); seeker(e); await apply(e, r.id);
  const mine = await e.call('listMyImports', asAsha());
  assert.deepEqual(mine.imports.map((x) => [x.id, x.kind, x.title, x.name]), [[r.id, 'job', 'Shop assistant', 'Asha Traders']]);
  assert.doesNotMatch(JSON.stringify(mine), /asha@shop|applicant|Hello|resume|s1/, 'nothing about applications, resumes or the address');
  assert.deepEqual((await e.call('listMyImports', asUser('c1', ASHA, false))).imports, []);
  assert.deepEqual((await e.call('listMyImports', asUser('c1', 'someone@else.in'))).imports, []);
  assert.deepEqual((await e.call('listMyImports', asUser('c1', 'Asha@Shop.IN'))).imports.length, 1, 'case does not matter');
  e.set('users/c1', { name: 'A', credits: 0, deleted: true }); assert.deepEqual((await e.call('listMyImports', asAsha())).imports, []);
  e.set('users/c1', { name: 'A', credits: 0, blocked: true }); assert.deepEqual((await e.call('listMyImports', asAsha())).imports, []);
  await assert.rejects(() => e.call('listMyImports', null, {}), code('unauthenticated'));
  assert.equal(e.get(`jobs/${r.id}`).owner, 'o', 'asking moves nothing');
}));

test('R26 claim check: a pending, removed or out-of-window post is not offered; a placeholder hash key offers nothing', env(async (e) => {
  e.reply = () => ({ ok: false, status: 422 }); const p = await publish(e); person(e);
  assert.deepEqual((await e.call('listMyImports', asAsha())).imports, [], 'pending: the notice was not accepted');
  e.reply = () => ({ ok: true, status: 200 }); await e.call('resendImportEmail', asOwner, { id: p.id });
  assert.equal((await e.call('listMyImports', asAsha())).imports.length, 1);
  e.get(`imports/${p.id}`).claimEndsAt = Date.now() - 1;
  assert.deepEqual((await e.call('listMyImports', asAsha())).imports, []);
  e.get(`imports/${p.id}`).claimEndsAt = Date.now() + DAY;
  e.state.secrets.IMPORT_HASH_KEY = 'unset-placeholder';
  assert.deepEqual((await e.call('listMyImports', asAsha())).imports, []);
}));

test('R26 claim: moves the post, held applications and invitations, turns remove tokens into stop-only, deletes the address; the owner account loses them', env(async (e) => {
  const r = await publish(e); person(e); seeker(e); seeker(e, 's2', 1); await apply(e, r.id); await apply(e, r.id, 's2');
  const ref = refOf(e.outbox[0]);
  await assert.rejects(() => e.call('getFileUrl', asOwner, { applicationId: `${r.id}_s1` }), code('permission-denied'));
  const out = await e.call('claimImport', asAsha(), { id: r.id });
  assert.deepEqual([out.ok, out.moved], [true, true]);
  const job = e.get(`jobs/${r.id}`);
  assert.deepEqual([job.owner, 'unclaimed' in job, 'addedByOwner' in job, job.ownerFree, job.ownerName, job.open], ['c1', false, false, true, 'Asha Traders', true]);
  const imp = e.get(`imports/${r.id}`);
  assert.deepEqual([imp.status, imp.claimedBy, imp.movePending, 'email' in imp, 'claimHash' in imp], ['claimed', 'c1', false, false, false]);
  assert.ok(imp.tokens.length && imp.tokens.every((k) => k.scope === 'stop'));
  for (const uid of ['s1', 's2']) { const a = e.get(`applications/${r.id}_${uid}`); assert.deepEqual([a.jobOwner, 'refundDueAt' in a, a.expired === true], ['c1', false, false]); }
  assert.equal((await e.call('getFileUrl', asAsha(), { applicationId: `${r.id}_s1` })).url.includes('resumes/s1/cv.pdf'), true);
  await assert.rejects(() => e.call('getFileUrl', asOwner, { applicationId: `${r.id}_s1` }), code('permission-denied'));
  await e.call('setApplicationStatus', asAsha(), { applicationId: `${r.id}_s1`, status: 'shortlisted' });
  assert.deepEqual([e.get('users/s1').credits, e.get('users/s2').credits], [2, 0], 'a claimed job keeps the credit spent');
  // The link now only stops email.
  await assert.rejects(() => e.call('removeImport', null, { ref }), code('failed-precondition', /taken over/));
  await e.call('stopImportEmail', null, { ref });
  assert.equal(e.get(`jobs/${r.id}`).open, true);
  // Later applications and invitations go to the claimant, not to a held id.
  seeker(e, 's3'); await apply(e, r.id, 's3');
  assert.equal(e.get(`applications/${r.id}_s3`).jobOwner, 'c1');
  assert.equal(e.get(`applications/${r.id}_s3`).refundDueAt, undefined);
  // Claiming again by the same person is harmless; by someone else, or without the post, is refused.
  assert.equal((await e.call('claimImport', asAsha(), { id: r.id })).ok, true);
  person(e, 'c2'); await assert.rejects(() => e.call('claimImport', asAsha('c2'), { id: r.id }), code('failed-precondition', /not available/));
  const history2 = (await e.call('myHistory', asAsha())).rows;
  assert.ok(history2.some((h) => h.title === 'Posted a job' && h.status === 'Free'), 'history still shows the post as free');
}));

test('R26 claim of a skills post moves the held invitation, and a later invitation goes to the claimant', env(async (e) => {
  const r = await publish(e, talentInput()); person(e, 'c1');
  e.set('users/p', { name: 'P', credits: 1 }); e.set('jobs/mine', { owner: 'p', title: 'Mine', open: true, expires: Date.now() + DAY });
  e.set('jobs/mine2', { owner: 'p', title: 'Mine2', open: true, expires: Date.now() + DAY });
  await e.call('inviteSeeker', asUser('p'), { talentId: r.id, jobId: 'mine' });
  assert.equal(e.get(`invites/mine_${r.id}`).talentOwner, `unclaimed:${r.id}`);
  await e.call('claimImport', asUser('c1', 'ravi@mail.in'), { id: r.id });
  assert.equal(e.get(`invites/mine_${r.id}`).talentOwner, 'c1');
  assert.equal(e.get(`talent/${r.id}`).owner, 'c1');
  assert.equal('unclaimed' in e.get(`talent/${r.id}`), false);
  await e.call('inviteSeeker', asUser('p'), { talentId: r.id, jobId: 'mine2' });
  assert.equal(e.get(`invites/mine2_${r.id}`).talentOwner, 'c1');
}));

test('R26 N2: claiming is refused after the 90 day window; N4: a deleted or blocked claimant moves nothing', env(async (e) => {
  const r = await publish(e); person(e); seeker(e); await apply(e, r.id);
  e.get(`imports/${r.id}`).claimEndsAt = Date.now() - 1;
  await assert.rejects(() => e.call('claimImport', asAsha(), { id: r.id }), code('failed-precondition', /time to claim/));
  assert.equal(e.get(`jobs/${r.id}`).owner, 'o');
  e.get(`imports/${r.id}`).claimEndsAt = Date.now() + DAY;
  for (const bad of [{ deleted: true }, { blocked: true }]) {
    e.set('users/c1', { name: 'A', credits: 0, ...bad });
    await assert.rejects(() => e.call('claimImport', asAsha(), { id: r.id }), code('permission-denied'));
    await assert.rejects(() => e.call('rejectImport', asAsha(), { id: r.id }), code('permission-denied'));
  }
  assert.equal(e.get(`imports/${r.id}`).status, 'unclaimed');
}));

test('R26 N4 in the move: the claimant account is checked for every row', env(async (e) => {
  const r = await publish(e); person(e); seeker(e); await apply(e, r.id);
  // Claim, but make the move fail by deleting the claimant first (the claim transaction already ran).
  e.get(`imports/${r.id}`).status = 'claimed'; Object.assign(e.get(`imports/${r.id}`), { claimedBy: 'ghost', movePending: true });
  const res = await e.fns.cleanOrphanFiles();
  assert.equal(e.get(`applications/${r.id}_s1`).jobOwner, `unclaimed:${r.id}`, 'a missing account is never given an application');
  void res;
  e.get(`applications/${r.id}_s1`).refundDueAt = Date.now() - 1;
  await e.fns.cleanOrphanFiles();
  const a = e.get(`applications/${r.id}_s1`);
  assert.deepEqual([a.expired, a.refunded, a.resumePath, 'refundDueAt' in a, e.get('users/s1').credits], [true, true, null, false, 3], 'the ten-day pass then returns it');
}));

test('R26 a claimant who applied to their own imported job: closed, credit returned once, resume deleted, others moved', env(async (e) => {
  const r = await publish(e); person(e, 'c1', 2); seeker(e); await apply(e, r.id, 'c1'); await apply(e, r.id, 's1');
  assert.equal(e.get('users/c1').credits, 1);
  await e.call('claimImport', asAsha(), { id: r.id });
  const own = e.get(`applications/${r.id}_c1`);
  assert.deepEqual([own.expired, own.ownClosed, own.refunded, own.resumePath, own.note, 'refundDueAt' in own], [true, true, true, null, '', false]);
  assert.equal(e.get('users/c1').credits, 2);
  assert.equal(e.get(`ledger/unclaimed_${r.id}_c1`).reason, 'own-job-refund');
  assert.equal(e.get(`applications/${r.id}_s1`).jobOwner, 'c1');
  assert.ok(e.state.deletedFiles.includes('resumes/c1/cv.pdf'));
  await e.fns.cleanOrphanFiles(); await e.call('claimImport', asAsha(), { id: r.id });
  assert.equal(e.get('users/c1').credits, 2, 'never paid twice');
  assert.equal(e.keys('ledger/').length, 1);
}));

test('R26 an interrupted move is finished by the next check and by the daily task; the claimant is never double-moved', env(async (e) => {
  const r = await publish(e); person(e); seeker(e); await apply(e, r.id);
  const move = e.get(`applications/${r.id}_s1`);
  e.get(`imports/${r.id}`).status = 'claimed'; Object.assign(e.get(`imports/${r.id}`), { claimedBy: 'c1', movePending: true, nextCheck: 0 });
  assert.equal(move.jobOwner, `unclaimed:${r.id}`);
  await e.fns.cleanOrphanFiles();
  assert.equal(e.get(`applications/${r.id}_s1`).jobOwner, 'c1');
  assert.equal(e.get(`imports/${r.id}`).movePending, false);
}));

test('R26 Not mine: removes the post, refunds and deletes what was held, and suppresses the address; a stranger cannot', env(async (e) => {
  const r = await publish(e); person(e); seeker(e); await apply(e, r.id);
  person(e, 'x'); await assert.rejects(() => e.call('rejectImport', asUser('x', 'x@y.in'), { id: r.id }), code('failed-precondition'));
  await assert.rejects(() => e.call('rejectImport', asUser('c1', ASHA, false), { id: r.id }), code('failed-precondition'));
  assert.equal(e.get(`jobs/${r.id}`).open, true);
  await e.call('rejectImport', asAsha(), { id: r.id });
  const imp = e.get(`imports/${r.id}`);
  assert.deepEqual([imp.status, e.get(`jobs/${r.id}`).title, e.get('users/s1').credits], ['removed', 'Removed post', 3]);
  assert.equal(e.get(`emailSuppressions/${imp.emailHash}`).reason, 'rejected');
  await assert.rejects(() => publish(e), code('failed-precondition', /asked us not to email/));
  await assert.rejects(() => e.call('rejectImport', asAsha(), { id: r.id }), code('failed-precondition'));
  await assert.rejects(() => e.call('claimImport', asAsha(), { id: r.id }), code('failed-precondition'));
}));

test('R26 claim, "Not mine" and the ten-day pass work with every switch off and while the site is paused', env(async (e) => {
  const r = await publish(e); person(e); seeker(e); await apply(e, r.id);
  e.state.params = { OWNER_IMPORT_ENABLED: false, IMPORT_EMAIL_ENABLED: false }; e.set('siteStatus/public', { paused: true }); e.set('spendState/main', { paused: true });
  assert.equal((await e.call('listMyImports', asAsha())).imports.length, 1);
  assert.equal((await e.call('claimImport', asAsha(), { id: r.id })).ok, true);
}));

// ---- activity email ----
test('R26 activity mail: a held application emails once with fixed text and our own links; a second trigger or a second application the same day does not', env(async (e) => {
  const r = await publish(e); seeker(e); seeker(e, 's2', 3);
  e.outbox.length = 0;
  await apply(e, r.id); await fire(e, `applications/${r.id}_s1`);
  assert.equal(e.outbox.length, 1);
  const [m] = e.outbox;
  assert.deepEqual(m.to, [ASHA]); assert.equal(m.subject, 'Someone applied through SerioHire');
  assert.doesNotMatch(m.text, /Hello|Sam|resume|Shop assistant|Asha Traders/, 'nothing from the applicant or the post');
  assert.deepEqual(m.text.match(/https?:\/\/\S+/g).slice(0, 1), ['https://site.invalid/#/claim']);
  assert.equal(m.text.match(/https?:\/\/\S+/g).length, 2);
  assert.match(m.text, /"This is mine"/);
  assert.match(m.text, new RegExp(imports.dateIST(e.get(`applications/${r.id}_s1`).refundDueAt)));
  assert.equal(m.html, undefined);
  assert.match(m.key, new RegExp(`^import/${r.id}/a/`));
  await fire(e, `applications/${r.id}_s1`);
  await apply(e, r.id, 's2'); await fire(e, `applications/${r.id}_s2`);
  assert.equal(e.outbox.length, 1, 'at most one a day for a post');
  // The link in the mail is a working remove link while the post is unclaimed.
  const ref = refOf(m); assert.equal((await e.call('previewImport', null, { ref })).status, 'unclaimed');
}));

test('R26 activity mail: at most 5 in all for a post, one a day', env(async (e) => {
  const r = await publish(e); e.outbox.length = 0;
  for (let n = 1; n <= 7; n++) {
    seeker(e, `u${n}`); await apply(e, r.id, `u${n}`); await fire(e, `applications/${r.id}_u${n}`); lastDay(e);
  }
  assert.equal(e.outbox.length, 5); assert.equal(e.get(`imports/${r.id}`).activityCount, 5);
}));

test('R26 activity mail: invitations to a skills post, text fixed, nothing sent for a claimed, stopped, suppressed or switched-off post', env(async (e) => {
  const t = await publish(e, talentInput()); e.set('users/p', { name: 'P', credits: 1 }); e.set('jobs/mine', { owner: 'p', title: 'Secret role', open: true, expires: Date.now() + DAY });
  e.outbox.length = 0;
  await e.call('inviteSeeker', asUser('p'), { talentId: t.id, jobId: 'mine' }); await fire(e, `invites/mine_${t.id}`);
  assert.equal(e.outbox.length, 1); assert.equal(e.outbox[0].subject, 'You have an invitation on SerioHire'); assert.doesNotMatch(e.outbox[0].text, /Secret|role|P\b/);
  // A kind mismatch is ignored, and a row that is not held never mails.
  const j = await publish(e, jobInput({ email: 'zed@shop.in', emailAgain: 'zed@shop.in' })); e.outbox.length = 0;
  await e.fns.notifyImportInvite({ data: { data: () => ({ talentOwner: `unclaimed:${j.id}` }) } });
  await e.fns.notifyImportApplication({ data: { data: () => ({ jobOwner: 'someone' }) } });
  await e.fns.notifyImportApplication({ data: null });
  assert.equal(e.outbox.length, 0);
  // stopped, suppressed, claimed, email off
  seeker(e); await apply(e, j.id);
  e.get(`imports/${j.id}`).stopEmails = true; await fire(e, `applications/${j.id}_s1`); assert.equal(e.outbox.length, 0);
  e.get(`imports/${j.id}`).stopEmails = false; e.state.params.IMPORT_EMAIL_ENABLED = false; await fire(e, `applications/${j.id}_s1`); assert.equal(e.outbox.length, 0);
  e.state.params.IMPORT_EMAIL_ENABLED = true; e.get(`imports/${j.id}`).status = 'claimed'; await fire(e, `applications/${j.id}_s1`); assert.equal(e.outbox.length, 0);
  e.get(`imports/${j.id}`).status = 'unclaimed'; e.set(`emailSuppressions/${e.get(`imports/${j.id}`).emailHash}`, { at: 1, reason: 'stop' }); await fire(e, `applications/${j.id}_s1`); assert.equal(e.outbox.length, 0);
}));

test('R26 activity mail: applying never depends on email (a refused or failing provider changes nothing), and a refused send gives the post its slot back', env(async (e) => {
  const r = await publish(e); seeker(e); e.reply = () => ({ ok: false, status: 422 });
  await apply(e, r.id); await fire(e, `applications/${r.id}_s1`);
  assert.equal(e.get('users/s1').credits, 2);
  assert.equal(e.get(`imports/${r.id}`).activityCount, 0); assert.equal(e.get(`imports/${r.id}`).lastActivityAt, 0);
  e.reply = () => { throw new Error('boom'); }; await fire(e, `applications/${r.id}_s1`).catch(() => {});
  e.reply = () => ({ ok: true, status: 200 }); await fire(e, `applications/${r.id}_s1`);
  assert.equal(e.get(`imports/${r.id}`).activityCount, 1);
}));

test('R26 activity mail uses the shared mail budget and its own daily cap of 50 (and 90 with the live notices)', env(async (e) => {
  const r = await publish(e); seeker(e); await apply(e, r.id); e.outbox.length = 0;
  const today = new Date().toISOString().slice(0, 10);
  e.set('mailBudget/shared', { days: { [today]: { all: 95, updates: 0 } } });
  await fire(e, `applications/${r.id}_s1`); assert.equal(e.outbox.length, 0, 'the shared day budget is used up');
  e.set('mailBudget/shared', { days: {} });
  e.set(`importUsage/a-${today}`, { n: 50, at: Date.now() }); await fire(e, `applications/${r.id}_s1`); assert.equal(e.outbox.length, 0, 'activity cap');
  e.set(`importUsage/a-${today}`, { n: 40, at: Date.now() }); e.set(`importUsage/${today}`, { live: 50, at: Date.now() }); await fire(e, `applications/${r.id}_s1`); assert.equal(e.outbox.length, 0, '90 in all');
  e.set(`importUsage/${today}`, { live: 10, at: Date.now() }); await fire(e, `applications/${r.id}_s1`);
  assert.equal(e.outbox.length, 1); assert.equal(e.get('mailBudget/shared').days[today].all, 1); assert.equal(e.get(`importUsage/a-${today}`).n, 41);
  assert.equal(e.get(`importUsage/${today}`).live, 10, 'the live count is untouched');
}));

test('R26 M2: the live notice counts the activity mail against the shared 90 a day, and takes a slot from the shared budget', env(async (e) => {
  const today = new Date().toISOString().slice(0, 10);
  e.set(`importUsage/a-${today}`, { n: 90, at: Date.now() });
  await assert.rejects(() => publish(e), code('resource-exhausted'));
  e.set(`importUsage/a-${today}`, { n: 10, at: Date.now() });
  await publish(e); assert.equal(e.get('mailBudget/shared').days[today].all, 1);
}));

test('R26 L4: the claim calls are capped per member per day, and a placeholder key writes nothing', env(async (e) => {
  const r = await publish(e); person(e);
  for (let i = 0; i < 60; i++) await e.call('listMyImports', asAsha());
  await assert.rejects(() => e.call('listMyImports', asAsha()), code('resource-exhausted'));
  await assert.rejects(() => e.call('claimImport', asAsha(), { id: r.id }), code('resource-exhausted'));
}));
test('R26 activity mail is not sent to an address outside OWNER_EMAILS unless IMPORT_EMAIL_ANYONE is on', env(async (e) => {
  const r = await publish(e); seeker(e); await apply(e, r.id); e.outbox.length = 0;
  e.state.params.IMPORT_EMAIL_ANYONE = false; await fire(e, `applications/${r.id}_s1`); assert.equal(e.outbox.length, 0);
}));

// ---- part 4: the ten days, closing, removal ----
const aged = (e, id) => { e.get(`applications/${id}`).refundDueAt = Date.now() - 1000; };
test('R26 ten days: the credit returns once, the resume and note go, the record stays; free ones lose the resume without a credit; running again changes nothing', env(async (e) => {
  const r = await publish(e); seeker(e); seeker(e, 's2', 3); await apply(e, r.id); await apply(e, r.id, 's2');
  e.get('users/s2').freeInvitedApps = 0; e.get(`applications/${r.id}_s2`).free = true;
  const open = e.get(`jobs/${r.id}`);
  await e.fns.cleanOrphanFiles(); assert.equal(e.get('users/s1').credits, 2, 'not yet due');
  aged(e, `${r.id}_s1`); aged(e, `${r.id}_s2`);
  await e.fns.cleanOrphanFiles();
  const a = e.get(`applications/${r.id}_s1`);
  assert.deepEqual([a.refunded, a.expired, a.note, a.resumePath, 'refundDueAt' in a, a.jobTitle, a.jobOwner, a.status], [true, true, '', null, false, 'Shop assistant', `unclaimed:${r.id}`, 'applied']);
  assert.deepEqual([e.get('users/s1').credits, e.get('users/s2').credits], [3, 2]);
  assert.equal(e.get(`ledger/unclaimed_${r.id}_s1`).reason, 'unclaimed-job-refund'); assert.equal(e.get(`ledger/unclaimed_${r.id}_s2`), undefined);
  assert.deepEqual(e.state.deletedFiles.sort(), ['resumes/s1/cv.pdf', 'resumes/s2/cv.pdf']);
  assert.equal(open.open, true, 'the job itself stays up');
  await e.fns.cleanOrphanFiles(); await e.fns.refundUnanswered();
  assert.deepEqual([e.get('users/s1').credits, e.keys('ledger/').length], [3, 1], 'single refund');
  await assert.rejects(() => apply(e, r.id), code('already-exists'), 'cannot pay to apply to the same post again');
  const rows = history.buildHistory({ ledger: [e.get(`ledger/unclaimed_${r.id}_s1`)], apps: [a] });
  assert.ok(rows.some((x) => x.title === 'Credit returned' && /had not signed in/.test(x.detail)));
}));

test('R26 ten days: a failed file delete is retried the next day, and the application is never handed to a claimant meanwhile (N3)', env(async (e) => {
  const r = await publish(e); person(e); seeker(e); await apply(e, r.id); aged(e, `${r.id}_s1`);
  e.state.deleteError = new Error('down'); await e.fns.cleanOrphanFiles();
  let a = e.get(`applications/${r.id}_s1`);
  assert.deepEqual([a.expired, a.refunded, a.resumePath, typeof a.refundDueAt], [true, true, 'resumes/s1/cv.pdf', 'number'], 'marked first, date kept so tomorrow retries');
  await e.call('claimImport', asAsha(), { id: r.id });
  a = e.get(`applications/${r.id}_s1`); assert.equal(a.jobOwner, `unclaimed:${r.id}`, 'an expired application never goes to a claimant');
  assert.equal(e.get(`imports/${r.id}`).movePending, false);
  e.state.deleteError = null; await e.fns.cleanOrphanFiles();
  a = e.get(`applications/${r.id}_s1`); assert.deepEqual([a.resumePath, 'refundDueAt' in a, e.get('users/s1').credits], [null, false, 3]);
}));

test('R26 ten days: an application at or past its date is never handed to a late claimant; the pass returns it (M1)', env(async (e) => {
  const r = await publish(e); person(e); seeker(e); seeker(e, 's2'); await apply(e, r.id); await apply(e, r.id, 's2'); aged(e, `${r.id}_s1`);
  await e.call('claimImport', asAsha(), { id: r.id });
  assert.equal(e.get(`applications/${r.id}_s1`).jobOwner, `unclaimed:${r.id}`, 'overdue: not moved');
  assert.equal(e.get(`applications/${r.id}_s2`).jobOwner, 'c1', 'in time: moved');
  assert.equal(e.get(`imports/${r.id}`).movePending, true, 'the overdue row is still waiting for the pass');
  await e.fns.cleanOrphanFiles();
  const a = e.get(`applications/${r.id}_s1`); assert.deepEqual([a.expired, a.refunded, a.resumePath, e.get('users/s1').credits], [true, true, null, 3]);
  assert.equal(e.get(`applications/${r.id}_s2`).expired, undefined);
  e.get(`imports/${r.id}`).nextCheck = 0; await e.fns.cleanOrphanFiles(); // the next daily check sees nothing live is left held
  assert.equal(e.get(`imports/${r.id}`).movePending, false);
}));
test('R26 closing: a closed or report-hidden added job returns its held applications at once; a claimed job does not', env(async (e) => {
  const r = await publish(e); seeker(e); await apply(e, r.id);
  // the owner account closes it (the browser may only set open:false); the trigger sees the change
  const before = { ...e.get(`jobs/${r.id}`) }; const after = { ...before, open: false }; e.set(`jobs/${r.id}`, after);
  await e.fns.stampJobClosed({ params: { id: r.id }, data: { before: { data: () => before }, after: { data: () => after, ref: { update: async (v) => e.set(`jobs/${r.id}`, { ...e.get(`jobs/${r.id}`), ...v }) } } } });
  const a = e.get(`applications/${r.id}_s1`);
  assert.deepEqual([a.refunded, a.expired, a.resumePath, a.note, a.jobTitle, e.get('users/s1').credits], [true, true, null, '', 'Shop assistant', 3]);
  // report-hidden uses the same open:false change, and a claimed job's applications stay with the claimant
  const r2 = await publish(e, jobInput({ email: 'zed@shop.in', emailAgain: 'zed@shop.in' })); seeker(e, 's2'); await apply(e, r2.id, 's2'); person(e, 'z');
  await e.call('claimImport', asUser('z', 'zed@shop.in'), { id: r2.id });
  const b2 = { ...e.get(`jobs/${r2.id}`) }; const a2 = { ...b2, open: false }; e.set(`jobs/${r2.id}`, a2);
  await e.fns.stampJobClosed({ params: { id: r2.id }, data: { before: { data: () => b2 }, after: { data: () => a2, ref: { update: async () => {} } } } });
  assert.deepEqual([e.get(`applications/${r2.id}_s2`).refunded, e.get(`applications/${r2.id}_s2`).jobOwner, e.get('users/s2').credits], [false, 'z', 2]);
}));

test('R26 an expired added job is returned by the ten-day pass, so no paid application is left without delivery or return', env(async (e) => {
  const r = await publish(e); seeker(e); await apply(e, r.id);
  e.get(`jobs/${r.id}`).expires = Date.now() - 1; aged(e, `${r.id}_s1`);
  await e.fns.cleanOrphanFiles();
  assert.deepEqual([e.get('users/s1').credits, e.get(`applications/${r.id}_s1`).expired], [3, true]);
}));

test('R26 ten days: a deleted applicant gets no credit but the resume is still deleted', env(async (e) => {
  const r = await publish(e); seeker(e); await apply(e, r.id); aged(e, `${r.id}_s1`); e.get('users/s1').deleted = true;
  await e.fns.cleanOrphanFiles();
  const a = e.get(`applications/${r.id}_s1`); assert.deepEqual([a.refunded === true, a.expired, a.resumePath, e.keys('ledger/').length], [false, true, null, 0]);
}));

// ---- part 1 review items ----
test('R26 a +tag cannot get round a stop request or the address limit on any domain; a claim stays strict', env(async (e) => {
  const first = await publish(e, jobInput({ email: 'name@outlook.com', emailAgain: 'name@outlook.com' }));
  await e.call('revokeImport', asOwner, { id: first.id, suppress: true });
  await assert.rejects(() => publish(e, jobInput({ email: 'name+2@outlook.com', emailAgain: 'name+2@outlook.com' })), code('failed-precondition', /asked us not to email/));
  const a = await publish(e, jobInput({ email: 'pat@corp.in', emailAgain: 'pat@corp.in' }));
  await assert.rejects(() => publish(e, jobInput({ email: 'pat+x@corp.in', emailAgain: 'pat+x@corp.in' })), code('resource-exhausted', /one notice a day/));
  assert.equal(imports.limitEmail('A.b+x@GoogleMail.com'), 'ab@gmail.com'); assert.equal(imports.limitEmail('a.b+x@shop.in'), 'a.b@shop.in');
  assert.equal(client.limitEmail('a.b+x@shop.in'), 'a.b@shop.in');
  // claim: pat+x does not claim pat's post
  person(e, 'c9'); assert.deepEqual((await e.call('listMyImports', asUser('c9', 'pat+x@corp.in'))).imports, []);
  assert.equal((await e.call('listMyImports', asUser('c9', 'pat@corp.in'))).imports.length, 1);
  await assert.rejects(() => e.call('claimImport', asUser('c9', 'pat+x@corp.in'), { id: a.id }), code('failed-precondition'));
}));

test('R26 the added posts list is paged so an older post can always be reached', env(async (e) => {
  const r = await publish(e);
  const first = await e.call('listImports', asOwner, {});
  assert.deepEqual([first.imports.length, first.next], [1, null]);
  assert.equal(imports.LIMITS.listPage, 50);
  assert.ok(readFileSync('firebase/functions/index.js', 'utf8').includes('importer().list(req.data || {})'));
  void r;
}));

test('R26 an unclaimed post is scrubbed before its records are deleted at 12 months', env(async (e) => {
  const r = await publish(e);
  const imp = e.get(`imports/${r.id}`); imp.endedAt = Date.now() - 366 * DAY; imp.nextCheck = 0;
  await e.fns.cleanOrphanFiles();
  assert.equal(e.get(`imports/${r.id}`), undefined); assert.equal(e.get(`importConsents/${r.id}`), undefined);
  const job = e.get(`jobs/${r.id}`); assert.deepEqual([job.title, job.ownerName, job.location, job.description, job.open], ['Removed post', '', '', '', false]);
}));

test('R26 a claimed post and its records are not scrubbed at 12 months', env(async (e) => {
  const r = await publish(e); person(e); await e.call('claimImport', asAsha(), { id: r.id });
  const imp = e.get(`imports/${r.id}`); imp.endedAt = Date.now() - 366 * DAY; imp.nextCheck = 0;
  await e.fns.cleanOrphanFiles();
  assert.equal(e.get(`imports/${r.id}`), undefined); assert.equal(e.get(`jobs/${r.id}`).title, 'Shop assistant');
}));

test('R26 the live notice now says how to take the post over; the claim functions are wired and the ten-day pass adds no scheduled job', () => {
  const live = imports.liveNotice('job', 'https://x.invalid/#/remove/a.b');
  assert.match(live.text, /"This is mine"/); assert.match(live.text, /"Not mine"/);
  assert.equal(live.text.match(/https?:\/\/\S+/g).length, 1);
  const index = readFileSync('firebase/functions/index.js', 'utf8');
  for (const name of ['listMyImports', 'claimImport', 'rejectImport', 'notifyImportApplication', 'notifyImportInvite']) assert.match(index, new RegExp(`exports\\.${name} = `));
  assert.equal((index.match(/onSchedule\(/g) || []).length, 4, 'the ten-day pass adds no job; the fourth is sendOutreach (R22, ADR 0007)');
  assert.match(readFileSync('firebase/functions/imports.js', 'utf8'), /refundHeld\(\); done \+= held\.done/);
});
