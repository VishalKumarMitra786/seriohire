import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { buildHistory, PENDING_MS } = createRequire(import.meta.url)('../../firebase/functions/history.js');
const NOW = 1e12;

test('history: a paid order shows Paid with credits; an unpaid one is Pending, then Not completed', () => {
  const rows = buildHistory({
    orders: [{ id: 'o1', credits: 10, amount: 10000, currency: 'INR', created: NOW - 5000 }, { id: 'o2', credits: 5, amount: 5000, currency: 'INR', created: NOW - 1000 }, { id: 'o3', credits: 5, amount: 5000, currency: 'INR', created: NOW - PENDING_MS - 1 }],
    payments: [{ orderId: 'o1', at: NOW - 4000 }] }, NOW);
  const by = (t) => rows.find((r) => r.title.includes(t));
  assert.equal(rows.find((r) => r.status === 'Paid').credits, 10);
  assert.equal(rows.filter((r) => r.status === 'Pending').length, 1);
  assert.equal(rows.filter((r) => r.status === 'Not completed').length, 1);
  assert.ok(rows.filter((r) => r.status !== 'Paid').every((r) => r.credits === 0), 'an unpaid order adds no credits');
});

test('history: credit use, free invited applications, refunds; newest first', () => {
  const rows = buildHistory({
    jobs: [{ created: 10, title: 'Dev' }], talent: [{ created: 20, headline: 'QA' }],
    apps: [{ created: 30, jobTitle: 'Ops', free: true, status: 'applied' }, { created: 40, jobTitle: 'Dev', free: false, status: 'interview' }],
    ledger: [{ at: 50, reason: 'payment-refund', delta: -10 }, { at: 5, reason: 'purchase', delta: 10 }] }, NOW);
  assert.deepEqual(rows.map((r) => r.at), [50, 40, 30, 20, 10], 'purchase ledger rows are not duplicated; newest first');
  assert.equal(rows[0].status, 'Refunded'); assert.equal(rows[0].credits, -10);
  assert.equal(rows[1].status, 'Interview'); assert.equal(rows[1].credits, -1);
  assert.equal(rows[2].status, 'Free'); assert.equal(rows[2].credits, 0);
});

test('R16 welcome credits show as an Added row', () => {
  const rows = buildHistory({ ledger: [{ reason: 'welcome', delta: 2, at: 5 }] }, 10);
  assert.deepEqual(rows[0], { at: 5, title: 'Welcome credits', detail: 'Free to get you started', credits: 2, status: 'Added' });
});

test('R17 owner posts show as Free', () => {
  const rows = buildHistory({ jobs: [{ created: 5, title: 'T', ownerFree: true }] }, 10);
  assert.deepEqual([rows[0].credits, rows[0].status], [0, 'Free']);
});
