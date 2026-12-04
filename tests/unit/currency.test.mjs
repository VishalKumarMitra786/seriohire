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

// R24: INR-only switch. The R5 tests above run with the flag off or on as stated below.
const { flags, viewerCurrency, setViewerCurrency, multiCurrency } = await import('../../public/js/currency.js');
const { INTERNATIONAL_PAYMENTS } = await import('../../public/js/config.js');
const withFlag = (v, fn) => { const o = flags.multi; flags.multi = v; try { return fn(); } finally { flags.multi = o; } };

test('R24 the shipped default is INR-only', () => { assert.equal(INTERNATIONAL_PAYMENTS, false); assert.equal(multiCurrency(), false); });
test('R24 flag false: viewerCurrency is INR, a saved old choice is ignored and nothing new is stored', () => {
  mem.set('jb_cur', 'USD');
  assert.equal(viewerCurrency(), 'INR');
  setViewerCurrency('EUR'); assert.equal(mem.get('jb_cur'), 'USD');
});
test('R24 flag false: money uses en-IN rupees whatever the browser region', () => {
  for (const lang of ['en-US', 'en-GB', 'de-DE']) {
    Object.defineProperty(globalThis, 'navigator', { value: { language: lang, languages: [lang] }, configurable: true });
    assert.equal(money(10, 'INR'), '₹10');
    assert.equal(money(1234567, 'INR'), '₹12,34,567'); // lakh grouping, not 1,234,567
    assert.equal(money(45, 'INR'), '₹45');
  }
});
test('R24 flag true: R5 behaviour returns (saved choice, browser locale)', () => {
  Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-US', languages: ['en-US'] }, configurable: true });
  withFlag(true, () => {
    mem.set('jb_cur', 'USD'); assert.equal(viewerCurrency(), 'USD');
    setViewerCurrency('EUR'); assert.equal(viewerCurrency(), 'EUR');
    assert.equal(money(1234567, 'INR'), '₹1,234,567');
    mem.delete('jb_cur'); assert.equal(viewerCurrency(), detectedCurrency());
  });
  mem.delete('jb_cur');
});
