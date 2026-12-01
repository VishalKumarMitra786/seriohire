import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const { PACKS, packFor, verifyWebhookSignature, creditsForPayment, recordPayment } = createRequire(import.meta.url)('../../firebase/functions/payments.js');

const sign = (body, secret) => crypto.createHmac('sha256', secret).update(body).digest('hex');

test('packFor derives amount in minor units and rejects unknown packs', () => {
  assert.deepEqual(packFor('INR', 0), { credits: 1, price: 10, amount: 1000, currency: 'INR' });
  assert.equal(packFor('GBP', 0).amount, 250);
  assert.equal(packFor('INR', 9), null);
  assert.equal(packFor('XXX', 0), null);
});

test('webhook signature: valid passes, tampered or missing fails', () => {
  const body = Buffer.from('{"event":"payment.captured"}');
  const good = sign(body, 's3cret');
  assert.equal(verifyWebhookSignature(body, good, 's3cret'), true);
  assert.equal(verifyWebhookSignature(body, good, 'other'), false);
  assert.equal(verifyWebhookSignature(Buffer.from('{"event":"x"}'), good, 's3cret'), false);
  assert.equal(verifyWebhookSignature(body, '', 's3cret'), false);
  assert.equal(verifyWebhookSignature(body, 'short', 's3cret'), false);
  assert.equal(verifyWebhookSignature(undefined, good, 's3cret'), false);
});

test('credits are granted only when the paid amount matches a real pack', () => {
  const ok = { id: 'pay_1', amount: 4500, currency: 'INR', notes: { uid: 'u1', credits: '5' } };
  assert.deepEqual(creditsForPayment(ok), { uid: 'u1', credits: 5 });
  assert.match(creditsForPayment({ ...ok, amount: 1000 }).error, /match/); // paid for 1 credit, notes claim 5
  assert.match(creditsForPayment({ ...ok, notes: {} }).error, /notes/);
  assert.match(creditsForPayment({ ...ok, currency: 'JPY' }).error, /match/);
});

function fakeTx() {
  const store = new Map(); const writes = [];
  return {
    store, writes,
    get: async (ref) => ({ exists: store.has(ref.id) }),
    set: (ref, d) => { store.set(ref.id, d); writes.push(['set', ref.id, d]); },
    update: (ref, d) => writes.push(['update', ref.id, d]),
  };
}

test('recordPayment is idempotent: a retried webhook adds credits once', async () => {
  const tx = fakeTx(); tx.store.set('u1', {});
  const refs = { payRef: { id: 'pay_1' }, userRef: { id: 'u1' }, ledgerRef: { id: 'l1' }, inc: (n) => ({ inc: n }) };
  const entity = { id: 'pay_1', amount: 4500, currency: 'INR', order_id: 'order_1' };
  assert.equal(await recordPayment(tx, refs, entity, 5, 'u1', 1), true);
  assert.equal(await recordPayment(tx, refs, entity, 5, 'u1', 2), false);
  const updates = tx.writes.filter(w => w[0] === 'update');
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0][2], { credits: { inc: 5 } });
  assert.equal(tx.store.get('l1').delta, 5);
});

test('recordPayment refuses when the user does not exist', async () => {
  const tx = fakeTx();
  const refs = { payRef: { id: 'p' }, userRef: { id: 'ghost' }, ledgerRef: { id: 'l' }, inc: (n) => n };
  await assert.rejects(recordPayment(tx, refs, { id: 'p', amount: 1000, currency: 'INR' }, 1, 'ghost'), /user missing/);
});

test('client and server INR/USD packs agree', async () => {
  const { packsFor } = await import('../../public/js/pricing.js');
  for (const cur of ['INR', 'USD']) assert.deepEqual(packsFor(cur).map(p => [p.credits, p.price]), PACKS[cur].map(p => [p.credits, p.price]));
});
