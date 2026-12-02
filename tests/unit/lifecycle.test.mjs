import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const L = createRequire(import.meta.url)('../../firebase/functions/lifecycle.js');
const { DAY } = L; const NOW = 1e12;

// Minimal Firestore-like transaction over a Map keyed by ref.id; update merges, inc is a tagged delta applied immediately.
function fakeDb(seed = {}) {
  const m = new Map(Object.entries(seed)); const ref = (id) => ({ id });
  const inc = (n) => ({ inc: n });
  const apply = (id, d) => { const cur = { ...(m.get(id) || {}) }; for (const [k, v] of Object.entries(d)) cur[k] = v && v.inc !== undefined ? (cur[k] || 0) + v.inc : v; m.set(id, cur); };
  const tx = { get: async (r) => ({ exists: m.has(r.id), data: () => m.get(r.id), id: r.id }), set: (r, d) => apply(r.id, d), update: (r, d) => apply(r.id, d) };
  return { m, ref, inc, tx };
}

test('R10 refundEligible: only applied, unrefunded, older than 14 days', () => {
  const a = { status: 'applied', created: NOW - 15 * DAY };
  assert.equal(L.refundEligible(a, NOW), true);
  assert.equal(L.refundEligible({ ...a, created: NOW - 14 * DAY }, NOW), false); // exactly 14 days is not "more than"
  assert.equal(L.refundEligible({ ...a, status: 'shortlisted' }, NOW), false);
  assert.equal(L.refundEligible({ ...a, refunded: true }, NOW), false);
  assert.equal(L.refundEligible(null, NOW), false);
  assert.equal(L.refundEligible({ status: 'applied' }, NOW), false);
});

test('R10 refundApplication refunds once: a second run changes nothing', async () => {
  const d = fakeDb({ 'j_a': { applicant: 'a', status: 'applied', refunded: false, created: NOW - 20 * DAY }, a: { credits: 0 } });
  let n = 0; const refs = () => ({ appRef: d.ref('j_a'), userRef: d.ref('a'), ledgerRef: d.ref('led' + n++), inc: d.inc });
  assert.equal(await L.refundApplication(d.tx, refs(), NOW), true);
  assert.equal(await L.refundApplication(d.tx, refs(), NOW), false);
  assert.equal(d.m.get('a').credits, 1);
  assert.equal(d.m.get('j_a').refunded, true);
  assert.deepEqual(d.m.get('led0'), { uid: 'a', delta: 1, reason: 'no-response-refund', applicationId: 'j_a', at: NOW });
  assert.equal(d.m.has('led1'), false);
});

test('R10 refund is skipped when the poster responded, and closes out the app for a deleted user without crediting', async () => {
  const d = fakeDb({ x: { applicant: 'a', status: 'rejected', created: 0 }, y: { applicant: 'gone', status: 'applied', refunded: false, created: 0 } });
  assert.equal(await L.refundApplication(d.tx, { appRef: d.ref('x'), userRef: d.ref('a'), ledgerRef: d.ref('l'), inc: d.inc }, NOW), false);
  assert.equal(await L.refundApplication(d.tx, { appRef: d.ref('y'), userRef: d.ref('gone'), ledgerRef: d.ref('l'), inc: d.inc }, NOW), true);
  assert.equal(d.m.has('gone'), false); assert.equal(d.m.has('l'), false); assert.equal(d.m.get('y').refunded, true);
});

test('B reversalFromEvent handles refund and dispute events, ignores others and malformed ones', () => {
  const ev = (event, key, e) => ({ event, payload: { [key]: { entity: e } } });
  assert.deepEqual(L.reversalFromEvent(ev('refund.processed', 'refund', { id: 'rfnd_1', payment_id: 'pay_1', amount: 1000 })), { kind: 'refund', event: 'refund.processed', id: 'rfnd_1', paymentId: 'pay_1', amount: 1000 });
  assert.equal(L.reversalFromEvent(ev('payment.dispute.lost', 'dispute', { id: 'd', payment_id: 'p', amount: 5 })).kind, 'dispute');
  assert.equal(L.reversalFromEvent(ev('payment.dispute.created', 'dispute', { id: 'd', payment_id: 'p', amount: 5 })).kind, 'dispute');
  assert.equal(L.reversalFromEvent(ev('payment.dispute.won', 'dispute', { id: 'd', payment_id: 'p' })), null);
  assert.equal(L.reversalFromEvent(ev('refund.processed', 'refund', { id: 'r' })), null);
  assert.equal(L.reversalFromEvent({ event: 'refund.processed' }), null);
  assert.equal(L.reversalFromEvent(null), null);
});

test('B creditsToReverse: full, partial (rounded up), and capped by what is outstanding', () => {
  const p = { credits: 5, amount: 4500 };
  assert.equal(L.creditsToReverse(p, 4500), 5);
  assert.equal(L.creditsToReverse(p, 9999), 5);
  assert.equal(L.creditsToReverse(p, 1000), 2); // 1.11 rounds up
  assert.equal(L.creditsToReverse({ ...p, reversedCredits: 4 }, 4500), 1);
  assert.equal(L.creditsToReverse({ ...p, reversedCredits: 5 }, 4500), 0);
  assert.equal(L.creditsToReverse(p, 0), 0);
  assert.equal(L.creditsToReverse({ credits: 0, amount: 0 }, 10), 0);
});

const rev = { kind: 'refund', id: 'rfnd_1', paymentId: 'pay_1', amount: 4500 };
const setup = (credits) => { const d = fakeDb({ pay_1: { uid: 'u1', credits: 5, amount: 4500 }, u1: { credits } });
  let n = 0; return { d, refs: () => ({ refRef: d.ref('refunds/' + 'x'), payRef: d.ref('pay_1'), userRefFor: (u) => d.ref(u), ledgerRef: d.ref('led' + n++), inc: d.inc }) }; };

test('B reversePayment writes a negative ledger row and decrements credits; same refund id twice does nothing more', async () => {
  const { d, refs } = setup(8);
  assert.deepEqual(await L.reversePayment(d.tx, refs(), rev, NOW), { applied: 5, blocked: false });
  assert.deepEqual(await L.reversePayment(d.tx, refs(), rev, NOW), { applied: 0, skipped: 'duplicate' });
  assert.equal(d.m.get('u1').credits, 3); assert.equal(d.m.get('u1').blocked, undefined);
  assert.equal(d.m.get('led0').delta, -5); assert.equal(d.m.get('led0').reason, 'payment-refund'); assert.equal(d.m.has('led1'), false);
  assert.equal(d.m.get('pay_1').reversedCredits, 5);
});

test('B reversePayment blocks the user when the balance would go below zero', async () => {
  const { d, refs } = setup(2);
  assert.deepEqual(await L.reversePayment(d.tx, refs(), rev, NOW), { applied: 5, blocked: true });
  assert.equal(d.m.get('u1').credits, -3); assert.equal(d.m.get('u1').blocked, true);
});

test('B exactly zero balance is not blocked', async () => {
  const { d, refs } = setup(5);
  assert.equal((await L.reversePayment(d.tx, refs(), rev, NOW)).blocked, false);
  assert.equal(d.m.get('u1').credits, 0);
});

test('B a dispute created and then lost reverses the purchase once (different ids, one payment)', async () => {
  const d = fakeDb({ pay_1: { uid: 'u1', credits: 5, amount: 4500 }, u1: { credits: 10 } }); let n = 0; const ids = ['dsp_1'];
  const run = (r) => L.reversePayment(d.tx, { refRef: d.ref('refunds/' + r.id), payRef: d.ref('pay_1'), userRefFor: (u) => d.ref(u), ledgerRef: d.ref('led' + n++), inc: d.inc }, r, NOW);
  const dsp = { kind: 'dispute', id: ids[0], paymentId: 'pay_1', amount: 4500 };
  assert.equal((await run(dsp)).applied, 5);
  assert.equal((await run({ ...dsp, id: 'dsp_1b' })).applied, 0); // e.g. a second event with another id: capped
  assert.equal((await run(dsp)).skipped, 'duplicate');
  assert.equal(d.m.get('u1').credits, 5);
});

test('B refund for an unknown or unmatched payment grants nothing and is recorded', async () => {
  const d = fakeDb({ pay_2: { status: 'unmatched', amount: 1000 } }); const r = (p) => ({ refRef: d.ref('refunds/' + p), payRef: d.ref(p), userRefFor: (u) => d.ref(u), ledgerRef: d.ref('l'), inc: d.inc });
  const early = await L.reversePayment(d.tx, r('pay_9'), { ...rev, paymentId: 'pay_9' }, NOW); // capture not seen yet: must be retried, not recorded
  assert.equal(early.retry, true); assert.equal(d.m.has('refunds/pay_9'), false);
  assert.equal((await L.reversePayment(d.tx, r('pay_2'), { ...rev, paymentId: 'pay_2', id: 'r2' }, NOW)).applied, 0);
  assert.equal(d.m.has('l'), false); assert.equal(d.m.get('refunds/pay_2').status, 'no-credit-granted');
});

test('B reversal for a deleted account is recorded without touching a user doc', async () => {
  const d = fakeDb({ pay_3: { uid: 'deleted', credits: 5, amount: 1000 } });
  const r = await L.reversePayment(d.tx, { refRef: d.ref('refunds/x3'), payRef: d.ref('pay_3'), userRefFor: (u) => d.ref(u), ledgerRef: d.ref('l'), inc: d.inc }, { ...rev, paymentId: 'pay_3', id: 'x3' }, NOW);
  assert.equal(r.applied, 0); assert.equal(d.m.has('users/deleted'), false);
});

test('B spendBlock refuses blocked and deleted users', () => {
  assert.equal(L.spendBlock({ blocked: true, credits: 50 }), 'ACCOUNT_BLOCKED');
  assert.equal(L.spendBlock({ deleted: true }), 'ACCOUNT_DELETED');
  assert.equal(L.spendBlock({ credits: 1 }), '');
  assert.equal(L.spendBlock({ blocked: false }), '');
});

test('R12 retention: 90 days after the earlier of expiry and closure', () => {
  const expired = { expires: NOW - 91 * DAY }, recent = { expires: NOW - 89 * DAY };
  assert.equal(L.retentionDue(expired, NOW), true);
  assert.equal(L.retentionDue(recent, NOW), false);
  assert.equal(L.retentionDue({ expires: NOW + 10 * DAY, closedAt: NOW - 91 * DAY }, NOW), true); // closed early
  assert.equal(L.retentionDue({ expires: NOW + 10 * DAY, closedAt: NOW - 10 * DAY }, NOW), false);
  assert.equal(L.retentionDue({ expires: NOW - 100 * DAY, closedAt: NOW - 1 * DAY }, NOW), true); // expiry came first
  assert.equal(L.retentionDue({ open: true }, NOW), false); // no dates: keep
  assert.equal(L.retentionDue(null, NOW), true); // job gone
  assert.equal(L.retentionDue({ expires: NOW - 90 * DAY }, NOW), false); // exactly 90 days is not past
});

test('R12 shouldStampClosed only on the first open to closed flip', () => {
  assert.equal(L.shouldStampClosed({ open: true }, { open: false }), true);
  assert.equal(L.shouldStampClosed({ open: true }, { open: false, closedAt: 5 }), false);
  assert.equal(L.shouldStampClosed({ open: false }, { open: false }), false);
  assert.equal(L.shouldStampClosed({ open: false }, { open: true }), false);
  assert.equal(L.shouldStampClosed(undefined, { open: false }), false);
});

test('D selectOrphans: old, unreferenced files under jd/ and resumes/ only', () => {
  const f = (name, ageDays) => ({ name, created: NOW - ageDays * DAY });
  const files = [f('jd/u/a.pdf', 3), f('jd/u/kept.pdf', 3), f('resumes/u/new.pdf', 1), f('resumes/u/old.pdf', 5), f('other/x.pdf', 9), f('resumes/u/', 9), f('resumes/u/bad.pdf', 5)];
  files[6].created = NaN;
  assert.deepEqual(L.selectOrphans(files, new Set(['jd/u/kept.pdf']), NOW), ['jd/u/a.pdf', 'resumes/u/old.pdf']);
  assert.deepEqual(L.selectOrphans([], new Set(), NOW), []);
  assert.deepEqual(L.selectOrphans([f('jd/u/two.pdf', 2)], new Set(), NOW), []); // exactly 2 days is not older
});
