import test from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
const { convert, money, detectedCurrency } = await import('../../public/js/currency.js');
const { packsFor } = await import('../../public/js/pricing.js');

test('R5 conversion round-trips and same currency is unchanged', () => {
  assert.equal(convert(100, 'INR', 'INR'), 100);
  assert.ok(Math.abs(convert(convert(1000, 'INR', 'USD'), 'USD', 'INR') - 1000) < 1e-6);
});
test('R5 India price per credit is Rs 10 and other currencies get packs', () => {
  assert.deepEqual(packsFor('INR')[0], { credits: 1, price: 10 });
  assert.ok(packsFor('GBP').every(p => p.credits >= 10 && p.price > 0));
});
test('R5 money formats approximate values tidily', () => {
  assert.match(money(9090.9, 'USD', { approx: true }), /9,?090/);
});
test('R5 detected currency is a known code', () => assert.match(detectedCurrency(), /^[A-Z]{3}$/));
