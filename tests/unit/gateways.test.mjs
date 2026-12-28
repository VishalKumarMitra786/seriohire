import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { loadFunctions } = require('../stubs/load-functions.cjs');
const cf = require('../../firebase/functions/gateways/cashfree.js');
const rzp = require('../../firebase/functions/gateways/razorpay.js');
const gateways = require('../../firebase/functions/gateways');
const { ORDER_CAP_PER_DAY } = require('../../firebase/functions/payflow.js');

// All secrets are computed here from fragments: no key, token or salt value is ever written in this file.
const SECRET = ['dummy', 'cashfree', 'client', 'secret'].join('-');
const CF = { CASHFREE_CLIENT_ID: ['dummy', 'cashfree', 'id'].join('-'), CASHFREE_CLIENT_SECRET: SECRET };
const b64 = (body, ts, key = SECRET) => crypto.createHmac('sha256', key).update(String(ts)).update(body).digest('base64');
const hdr = (o) => ({ get: (k) => o[k] });
const res = () => { const r = { statusCode: 200, body: undefined, status(c) { r.statusCode = c; return r; }, send(b) { r.body = b; return r; } }; return r; };
const code = (c) => (e) => e.code === c;
const env = (fn) => async () => { const e = loadFunctions(); const f = globalThis.fetch; try { await fn(e); } finally { globalThis.fetch = f; e.restore(); } };
const useCashfree = (e, params = {}) => { e.state.params = { PAYMENT_PROVIDER: 'cashfree', PAYMENT_ENV: 'sandbox', ...params }; e.state.secrets = { ...e.state.secrets, ...CF }; };
const call = (e, name, uid, data) => e.fns[name]({ auth: uid ? { uid, token: { email: 'a@example.com' } } : null, data });
const seedUser = (e, uid = 'u1', credits = 0) => e.state.data.set(`users/${uid}`, { role: 'seeker', credits, name: 'U' });

const successBody = (cfPay, orderId, amount = 10, extra = {}) => ({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: orderId, order_amount: amount, order_currency: 'INR' },
  payment: { cf_payment_id: cfPay, payment_status: 'SUCCESS', payment_amount: amount, payment_currency: 'INR', ...extra } } });
const refundBody = (cfPay, refundId, amount = 10, status = 'SUCCESS') => ({ type: 'REFUND_STATUS_WEBHOOK', data: { refund: { cf_payment_id: cfPay, refund_id: refundId, refund_status: status, refund_amount: amount } } });
async function deliver(e, body, { ts = Date.now(), key = SECRET, sig, method = 'POST' } = {}) {
  const raw = Buffer.from(JSON.stringify(body)); const r = res();
  const headers = { 'x-webhook-timestamp': String(ts), 'x-webhook-signature': sig ?? b64(raw, ts, key) };
  await e.fns.cashfreeWebhook({ method, rawBody: raw, body, get: (k) => headers[k] }, r); return r;
}
const quiet = async (fn) => { const log = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = log; } };
function fakeCashfree(sent, { status = 200, payments = [] } = {}) {
  return async (url, init) => {
    sent.push({ url, init });
    if (init.method === 'GET') return { ok: true, status: 200, json: async () => payments };
    const b = JSON.parse(init.body);
    return { ok: status === 200, status, json: async () => ({ cf_order_id: 'cf_1', order_id: b.order_id, payment_session_id: 'session_dummy', order_status: 'ACTIVE' }) };
  };
}
const placeOrder = async (e, uid = 'u1', extra = {}) => { e.state.sent = []; globalThis.fetch = fakeCashfree(e.state.sent); return call(e, 'createOrder', uid, { currency: 'INR', packIndex: 0, ...extra }); };

// ---- Cashfree module ----
test('R4 cashfree: the signature separator is one named constant (TO VERIFY with the Dev Studio tool) and the signature follows it', () => {
  assert.equal(cf.SIGNATURE_SEPARATOR, ''); // the docs' Node sample concatenates timestamp and body; their prose pseudocode shows a dot
  const raw = Buffer.from('{"a":1}'), ts = '1700000000000';
  assert.equal(cf.signatureOf(ts, raw, SECRET), crypto.createHmac('sha256', SECRET).update(ts + cf.SIGNATURE_SEPARATOR + raw.toString()).digest('base64'));
  assert.notEqual(cf.signatureOf(ts, raw, SECRET), crypto.createHmac('sha256', SECRET).update(ts + '.' + raw.toString()).digest('base64'));
});

test('R4 cashfree verifyWebhook: valid passes; invalid, other secret, tampered body, missing parts and replays fail', () => {
  const raw = Buffer.from('{"type":"PAYMENT_SUCCESS_WEBHOOK"}'), now = 1_800_000_000_000, ts = String(now); const secrets = CF;
  const ok = (o) => cf.verifyWebhook({ rawBody: raw, headers: hdr({ 'x-webhook-timestamp': ts, 'x-webhook-signature': b64(raw, ts), ...o }), secrets, now });
  assert.equal(ok({}), true);
  assert.equal(ok({ 'x-webhook-signature': b64(raw, ts, 'another-secret') }), false);
  assert.equal(ok({ 'x-webhook-signature': 'AAAA' }), false);
  assert.equal(ok({ 'x-webhook-signature': undefined }), false);
  assert.equal(ok({ 'x-webhook-timestamp': undefined }), false);
  assert.equal(cf.verifyWebhook({ rawBody: Buffer.from('{"type":"x"}'), headers: hdr({ 'x-webhook-timestamp': ts, 'x-webhook-signature': b64(raw, ts) }), secrets, now }), false);
  assert.equal(cf.verifyWebhook({ rawBody: raw, headers: hdr({ 'x-webhook-timestamp': ts, 'x-webhook-signature': b64(raw, ts) }), secrets: {}, now }), false);
  assert.equal(cf.verifyWebhook({ rawBody: undefined, headers: hdr({ 'x-webhook-timestamp': ts, 'x-webhook-signature': b64(raw, ts) }), secrets, now }), false);
  const old = String(now - cf.MAX_AGE_MS - 1000); // a valid but replayed delivery
  assert.equal(cf.verifyWebhook({ rawBody: raw, headers: hdr({ 'x-webhook-timestamp': old, 'x-webhook-signature': b64(raw, old) }), secrets, now }), false);
  assert.equal(ok({ 'x-webhook-timestamp': 'abc' }), false);
  const secs = String(now / 1000); // seconds are accepted too
  assert.equal(cf.verifyWebhook({ rawBody: raw, headers: hdr({ 'x-webhook-timestamp': secs, 'x-webhook-signature': b64(raw, secs) }), secrets, now }), true);
});

test('R4 cashfree toPaise is strict: finite, positive, at most two decimals', () => {
  assert.equal(cf.toPaise(10), 1000); assert.equal(cf.toPaise('45.50'), 4550); assert.equal(cf.toPaise(10.1), 1010);
  for (const bad of [0, -1, NaN, Infinity, '10.123', '1e3', '', null, undefined, {}, '10,5', 1.005]) assert.equal(cf.toPaise(bad), null, String(bad));
});

test('R4 cashfree parseEvent: success becomes a payment; failed, dropped and unknown are ignored; refunds become reversals', () => {
  assert.deepEqual(cf.parseEvent({ body: successBody(77, 'SHORDER1') }), { type: 'payment', payment: { id: '77', orderId: 'SHORDER1', amount: 1000, currency: 'INR', status: 'success' } });
  for (const t of ['PAYMENT_FAILED_WEBHOOK', 'PAYMENT_USER_DROPPED_WEBHOOK', 'SOMETHING_ELSE']) assert.equal(cf.parseEvent({ body: { ...successBody(1, 'o'), type: t } }).type, 'ignored');
  assert.equal(cf.parseEvent({ body: successBody(1, 'o', 10, { payment_status: 'PENDING' }) }).type, 'ignored');
  assert.equal(cf.parseEvent({ body: {} }).type, 'ignored'); assert.equal(cf.parseEvent({ body: null }).type, 'ignored');
  assert.deepEqual(cf.parseEvent({ body: refundBody(77, 'rf1', 4.5) }), { type: 'reversal', reversal: { kind: 'refund', id: '77_rf1', paymentId: '77', amount: 450 } });
  assert.equal(cf.parseEvent({ body: refundBody(77, 'rf1', 4.5, 'PENDING') }).type, 'ignored');
  const auto = cf.parseEvent({ body: { type: 'AUTO_REFUND_STATUS_WEBHOOK', data: { auto_refund: { cf_payment_id: 77, refund_status: 'SUCCESS', refund_amount: 10 } } } });
  assert.equal(auto.reversal.id, 'auto_77');
  assert.equal(cf.parseEvent({ body: successBody(1, 'o', '10.999') }).payment.amount, -1); // an unparseable amount can never match an order
});

test('R4 cashfree createOrder: INR only, host by environment, secrets in headers only, errors never carry the response body', async () => {
  const sent = []; const base = { orderId: 'SHABC123', pack: { credits: 1, amount: 1000, currency: 'INR' }, user: { uid: 'user1', email: 'a@example.com', name: 'A' }, env: 'sandbox', returnUrl: 'https://x.example/#/wallet?order=SHABC123', secrets: CF, fetch: fakeCashfree(sent) };
  const out = await cf.createOrder(base);
  assert.deepEqual(out, { providerOrderId: 'cf_1', client: { mode: 'sandbox', paymentSessionId: 'session_dummy' } });
  assert.equal(sent[0].url, 'https://sandbox.cashfree.com/pg/orders');
  assert.equal(sent[0].init.headers['x-api-version'], cf.API_VERSION);
  const body = JSON.parse(sent[0].init.body); assert.equal(body.order_amount, 10); assert.equal(body.order_currency, 'INR'); assert.ok(!JSON.stringify(body).includes(SECRET));
  const live = await cf.createOrder({ ...base, env: 'live', user: { ...base.user, phone: '9876543210' }, fetch: fakeCashfree(sent) });
  assert.equal(sent[1].url, 'https://api.cashfree.com/pg/orders'); assert.equal(live.client.mode, 'production');
  await assert.rejects(cf.createOrder({ ...base, env: 'live' }), /phone/); // live fails closed without a phone (ADR section 12)
  await assert.rejects(cf.createOrder({ ...base, pack: { ...base.pack, currency: 'USD' } }), /INR only/);
  await assert.rejects(cf.createOrder({ ...base, env: 'other' }), /unknown/);
  await assert.rejects(cf.createOrder({ ...base, orderId: 'bad id!' }), /bad order id/);
  await assert.rejects(cf.createOrder({ ...base, secrets: {} }), /secrets missing/);
  await assert.rejects(cf.createOrder({ ...base, fetch: async () => ({ ok: false, status: 500, json: async () => ({ message: SECRET }) }) }), (x) => !x.message.includes(SECRET) && /500/.test(x.message));
});

test('R4 cashfree fetchPayment returns the successful payment of the order, or null', async () => {
  const sent = []; const args = { orderId: 'SHABC123', env: 'sandbox', secrets: CF };
  const pay = await cf.fetchPayment({ ...args, fetch: fakeCashfree(sent, { payments: [{ payment_status: 'FAILED', cf_payment_id: 1 }, { payment_status: 'SUCCESS', cf_payment_id: 2, payment_amount: 10, payment_currency: 'INR' }] }) });
  assert.deepEqual(pay, { id: '2', orderId: 'SHABC123', amount: 1000, currency: 'INR', status: 'success' });
  assert.equal(sent[0].url, 'https://sandbox.cashfree.com/pg/orders/SHABC123/payments');
  assert.equal(await cf.fetchPayment({ ...args, fetch: fakeCashfree([], { payments: [{ payment_status: 'FAILED', cf_payment_id: 1 }] }) }), null);
  assert.equal(await cf.fetchPayment({ ...args, orderId: '../x', fetch: fakeCashfree([]) }), null);
});

test('R4 provider registry: known names only, payu is not built yet', () => {
  assert.equal(gateways.forName('razorpay'), rzp); assert.equal(gateways.forName('cashfree'), cf);
  for (const bad of ['payu', 'none', '', '__proto__', 'constructor', undefined]) assert.throws(() => gateways.forName(bad), /unknown/, String(bad));
});

// ---- createOrder through the functions ----
test('R4 R24 cashfree createOrder writes the server record, ignores client price, provider and env, and returns the redirect data', env(async (e) => {
  useCashfree(e); seedUser(e);
  const r = await placeOrder(e, 'u1', { amount: 1, credits: 999, provider: 'razorpay', env: 'live', price: 1 });
  assert.equal(r.provider, 'cashfree'); assert.deepEqual(r.client, { mode: 'sandbox', paymentSessionId: 'session_dummy' }); assert.match(r.orderId, /^SH[A-Z2-7]{20}$/);
  const o = e.state.data.get(`orders/${r.orderId}`);
  assert.deepEqual({ ...o, created: 0 }, { uid: 'u1', credits: 1, amount: 1000, currency: 'INR', created: 0, provider: 'cashfree', providerOrderId: 'cf_1', status: 'created', creditedPaymentId: null, env: 'sandbox' });
  assert.equal(JSON.parse(e.state.sent[0].init.body).order_meta.return_url.includes(`#/wallet?order=${r.orderId}`), true);
  assert.equal(e.state.razorpayCalls.length, 0);
}));

test('R11 PAYMENT_PROVIDER none refuses orders and creates nothing; a missing PAYMENT_ENV or unbuilt provider also fails closed', env(async (e) => {
  seedUser(e); e.state.params = { PAYMENT_PROVIDER: 'none', PAYMENT_ENV: 'sandbox' };
  await assert.rejects(() => call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 0 }), (x) => x.code === 'failed-precondition' && /not open yet/.test(x.message));
  assert.deepEqual(await call(e, 'paymentInfo', 'u1', {}), { open: false, sandbox: true });
  useCashfree(e, { PAYMENT_ENV: '' });
  await assert.rejects(() => call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 0 }), code('failed-precondition'));
  assert.equal((await call(e, 'paymentInfo', 'u1', {})).open, false);
  for (const p of ['payu', 'bogus']) { e.state.params.PAYMENT_PROVIDER = p; e.state.params.PAYMENT_ENV = 'sandbox'; await assert.rejects(() => call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 0 }), code('failed-precondition'), p); }
  assert.ok(![...e.state.data.keys()].some((k) => k.startsWith('orders/')));
  useCashfree(e); assert.deepEqual(await call(e, 'paymentInfo', 'u1', {}), { open: true, sandbox: true });
  await assert.rejects(() => call(e, 'paymentInfo', null, {}), code('unauthenticated'));
}));

test('R24 every provider rejects a non-INR order, even with INTERNATIONAL_PAYMENTS on, and writes nothing', env(async (e) => {
  seedUser(e); useCashfree(e); process.env.INTERNATIONAL_PAYMENTS = 'true';
  try {
    e.state.sent = []; globalThis.fetch = fakeCashfree(e.state.sent);
    for (const currency of ['USD', 'GBP', 'inr', undefined]) await assert.rejects(() => call(e, 'createOrder', 'u1', { currency, packIndex: 0 }), code('invalid-argument'), String(currency));
  } finally { delete process.env.INTERNATIONAL_PAYMENTS; }
  assert.equal(e.state.sent.length, 0); assert.ok(![...e.state.data.keys()].some((k) => k.startsWith('orders/')));
}));

test('R4 cashfree createOrder: sign-in, user doc, unknown pack, missing secrets and a provider failure all fail without a charge', env(async (e) => {
  useCashfree(e); e.state.sent = []; globalThis.fetch = fakeCashfree(e.state.sent);
  await assert.rejects(() => call(e, 'createOrder', null, { currency: 'INR', packIndex: 0 }), code('unauthenticated'));
  await assert.rejects(() => call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 0 }), code('failed-precondition'));
  seedUser(e);
  await assert.rejects(() => call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 99 }), code('invalid-argument'));
  delete e.state.secrets.CASHFREE_CLIENT_SECRET;
  await quiet(() => assert.rejects(() => call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 0 }), code('failed-precondition')));
  assert.equal(e.state.sent.length, 0);
  e.state.secrets.CASHFREE_CLIENT_SECRET = SECRET; globalThis.fetch = fakeCashfree(e.state.sent, { status: 500 });
  await quiet(() => assert.rejects(() => call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 0 }), (x) => x.code === 'unavailable' && !x.message.includes(SECRET)));
  const orders = [...e.state.data].filter(([k]) => k.startsWith('orders/')); assert.equal(orders.length, 1); assert.equal(orders[0][1].status, 'failed');
}));

test('R4 the order counter caps new-provider orders per user per day', env(async (e) => {
  useCashfree(e); seedUser(e); seedUser(e, 'u2');
  for (let i = 0; i < ORDER_CAP_PER_DAY; i++) await placeOrder(e);
  await assert.rejects(() => placeOrder(e), code('resource-exhausted'));
  await placeOrder(e, 'u2'); // another user is unaffected
  assert.equal([...e.state.data.keys()].filter((k) => k.startsWith('orderUsage/')).length, 2);
}));

test('R27 while paused, new cashfree orders are refused but a webhook for an earlier order still credits', env(async (e) => {
  useCashfree(e); seedUser(e); const { orderId } = await placeOrder(e);
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
  const msg = Buffer.from(JSON.stringify({ budgetDisplayName: 'x', costAmount: 9000, costIntervalStart: start.toISOString(), budgetAmount: 5000, currencyCode: 'INR' })).toString('base64');
  await quiet(() => e.fns.spendBudgetAlert({ data: { message: { data: msg } } }));
  await assert.rejects(() => placeOrder(e), code('failed-precondition'));
  assert.equal((await deliver(e, successBody(501, orderId))).body, 'ok');
  assert.equal(e.state.data.get('users/u1').credits, 1);
}));

// ---- webhook: signature, crediting once, mismatches ----
test('R4 cashfree webhook: bad or missing signature, other secret, tampered body and old timestamp answer 400 and write nothing', env(async (e) => {
  useCashfree(e); seedUser(e); const { orderId } = await placeOrder(e); const before = JSON.stringify([...e.state.data]);
  const body = successBody(501, orderId);
  assert.equal((await deliver(e, body, { sig: 'AAAA' })).statusCode, 400);
  assert.equal((await deliver(e, body, { key: 'another-secret' })).statusCode, 400);
  assert.equal((await deliver(e, body, { sig: '' })).statusCode, 400);
  assert.equal((await deliver(e, body, { ts: Date.now() - cf.MAX_AGE_MS - 5000 })).statusCode, 400); // replayed: old but validly signed
  const raw = Buffer.from(JSON.stringify(body)); const ts = Date.now(); const tampered = { ...body, data: { ...body.data, payment: { ...body.data.payment, payment_amount: 1000 } } };
  const r = res(); await e.fns.cashfreeWebhook({ method: 'POST', rawBody: Buffer.from(JSON.stringify(tampered)), body: tampered, get: (k) => ({ 'x-webhook-timestamp': String(ts), 'x-webhook-signature': b64(raw, ts) })[k] }, r);
  assert.equal(r.statusCode, 400);
  assert.equal((await deliver(e, body, { method: 'GET' })).statusCode, 405);
  assert.equal(JSON.stringify([...e.state.data]), before);
}));

test('R4 a missing webhook secret answers 503 and credits nothing, even for a correctly signed body', env(async (e) => {
  useCashfree(e); seedUser(e); const { orderId } = await placeOrder(e);
  delete e.state.secrets.CASHFREE_CLIENT_SECRET;
  const r = await quiet(() => deliver(e, successBody(501, orderId)));
  assert.equal(r.statusCode, 503); assert.equal(e.state.data.get('users/u1').credits, 0);
  assert.ok(![...e.state.data.keys()].some((k) => k.startsWith('payments/') || k.startsWith('ledger/')));
  delete e.state.secrets.RAZORPAY_WEBHOOK_SECRET; // same rule for the Razorpay entry point
  const rr = res(); await quiet(() => e.fns.razorpayWebhook({ method: 'POST', rawBody: Buffer.from('{}'), body: {}, get: () => 'x' }, rr)); assert.equal(rr.statusCode, 503);
}));

test('R4 a duplicate webhook credits once: three deliveries and an order status check give exactly 1 credit, one payment and one ledger row', env(async (e) => {
  useCashfree(e); seedUser(e); const { orderId } = await placeOrder(e); const body = successBody(501, orderId);
  assert.equal((await deliver(e, body)).body, 'ok'); assert.equal((await deliver(e, body)).statusCode, 200); assert.equal((await deliver(e, body)).statusCode, 200);
  assert.equal(e.state.data.get('users/u1').credits, 1);
  assert.deepEqual([...e.state.data.keys()].filter((k) => k.startsWith('payments/')), ['payments/cashfree_501']);
  assert.deepEqual([...e.state.data.keys()].filter((k) => k.startsWith('ledger/')), ['ledger/purchase_cashfree_501']);
  const pay = e.state.data.get('payments/cashfree_501'); assert.equal(pay.provider, 'cashfree'); assert.equal(pay.providerPaymentId, '501'); assert.equal(pay.orderId, orderId);
  assert.equal(e.state.data.get(`orders/${orderId}`).creditedPaymentId, 'cashfree_501'); assert.equal(e.state.data.get(`orders/${orderId}`).status, 'paid');
  assert.deepEqual(await call(e, 'orderStatus', 'u1', { orderId }), { state: 'credited' });
  assert.equal(e.state.data.get('users/u1').credits, 1);
}));

test('R4 amount or currency mismatch, unknown order, and an order of another provider credit nothing and are recorded unmatched', env(async (e) => {
  useCashfree(e); seedUser(e); const { orderId } = await placeOrder(e);
  await quiet(async () => {
    assert.equal((await deliver(e, successBody(601, orderId, 1))).statusCode, 200);
    assert.equal((await deliver(e, successBody(602, orderId, 10, { payment_currency: 'USD' }))).statusCode, 200);
    assert.equal((await deliver(e, successBody(603, 'SHUNKNOWN'))).statusCode, 200);
    e.state.data.set('orders/order_rz', { uid: 'u1', credits: 1, amount: 1000, currency: 'INR' }); // a Razorpay order cannot be paid through the Cashfree entry point
    assert.equal((await deliver(e, successBody(604, 'order_rz'))).statusCode, 200);
  });
  for (const id of [601, 602, 603, 604]) assert.equal(e.state.data.get(`payments/cashfree_${id}`).status, 'unmatched', String(id));
  assert.equal(e.state.data.get('users/u1').credits, 0); assert.ok(![...e.state.data.keys()].some((k) => k.startsWith('ledger/')));
}));

test('R4 two different successful payments for one order credit only the first; the second is duplicate-paid', env(async (e) => {
  useCashfree(e); seedUser(e); const { orderId } = await placeOrder(e);
  await deliver(e, successBody(701, orderId)); const second = await quiet(() => deliver(e, successBody(702, orderId)));
  assert.equal(second.statusCode, 200); assert.equal(e.state.data.get('users/u1').credits, 1);
  assert.equal(e.state.data.get('payments/cashfree_702').status, 'duplicate-paid'); assert.ok(!e.state.data.has('ledger/purchase_cashfree_702'));
  await deliver(e, refundBody(702, 'rfd', 10)); assert.equal(e.state.data.get('users/u1').credits, 1); // refunding the duplicate takes nothing back
}));

test('R4 a cashfree refund takes the credits back once per refund id', env(async (e) => {
  useCashfree(e); seedUser(e); const { orderId } = await placeOrder(e);
  await deliver(e, successBody(801, orderId)); assert.equal(e.state.data.get('users/u1').credits, 1);
  assert.equal((await deliver(e, refundBody(801, 'rf9', 10, 'PENDING'))).body, 'ignored');
  assert.equal((await deliver(e, refundBody(801, 'rf9', 10))).statusCode, 200); assert.equal(e.state.data.get('users/u1').credits, 0);
  assert.equal((await deliver(e, refundBody(801, 'rf9', 10))).body, 'duplicate'); assert.equal(e.state.data.get('users/u1').credits, 0);
  assert.ok(e.state.data.has('refunds/cashfree_801_rf9'));
  assert.equal((await quiet(() => deliver(e, refundBody(999, 'rfx', 10)))).statusCode, 503); // a refund before its payment: the provider retries
}));

test('R4 refunds with the same refund id on different payments do not collide', env(async (e) => {
  useCashfree(e); seedUser(e); const a = await placeOrder(e), b = await placeOrder(e);
  await deliver(e, successBody(811, a.orderId)); await deliver(e, successBody(812, b.orderId)); assert.equal(e.state.data.get('users/u1').credits, 2);
  await deliver(e, refundBody(811, 'rf1', 10)); await deliver(e, refundBody(812, 'rf1', 10)); // same refund_id, different payments
  assert.equal(e.state.data.get('users/u1').credits, 0); assert.ok(e.state.data.has('refunds/cashfree_811_rf1') && e.state.data.has('refunds/cashfree_812_rf1'));
}));

test('R4 the set-secrets workflow placeholder counts as not configured: createOrder refuses without calling the provider, the webhook answers 503', env(async (e) => {
  for (const n of ['CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET']) {
    useCashfree(e); seedUser(e); e.state.secrets[n] = 'unset-placeholder'; e.state.sent = []; globalThis.fetch = fakeCashfree(e.state.sent);
    await quiet(() => assert.rejects(() => call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 0 }), (x) => x.code === 'failed-precondition' && /not open yet/.test(x.message)));
    assert.equal(e.state.sent.length, 0); assert.ok(![...e.state.data.keys()].some((k) => k.startsWith('orders/')), n);
  }
  e.state.secrets.CASHFREE_CLIENT_ID = CF.CASHFREE_CLIENT_ID; e.state.secrets.CASHFREE_CLIENT_SECRET = 'unset-placeholder';
  const body = successBody(1, 'SHX'); e.state.data.set('orders/SHX', { uid: 'u1', credits: 1, amount: 1000, currency: 'INR', provider: 'cashfree', status: 'created' });
  const r = await quiet(() => deliver(e, body, { key: 'unset-placeholder' })); // even a delivery signed with the placeholder
  assert.equal(r.statusCode, 503); assert.equal(e.state.data.get('users/u1').credits, 0); assert.ok(![...e.state.data.keys()].some((k) => k.startsWith('payments/')));
}));

test('R4 orderStatus: only the owner of the order, rate limited, reconciles a lost webhook after 60 s, expires after 24 h', env(async (e) => {
  useCashfree(e); seedUser(e); seedUser(e, 'u2'); const { orderId } = await placeOrder(e);
  await assert.rejects(() => call(e, 'orderStatus', 'u2', { orderId }), code('not-found'));
  await assert.rejects(() => call(e, 'orderStatus', 'u1', { orderId: '../x' }), code('invalid-argument'));
  await assert.rejects(() => call(e, 'orderStatus', null, { orderId }), code('unauthenticated'));
  const sent = []; globalThis.fetch = fakeCashfree(sent, { payments: [{ payment_status: 'SUCCESS', cf_payment_id: 901, payment_amount: 10, payment_currency: 'INR' }] });
  assert.deepEqual(await call(e, 'orderStatus', 'u1', { orderId }), { state: 'pending' }); assert.equal(sent.length, 0); // younger than 60 s: no provider call
  e.state.data.set(`orders/${orderId}`, { ...e.state.data.get(`orders/${orderId}`), created: Date.now() - 61000 });
  assert.deepEqual(await call(e, 'orderStatus', 'u1', { orderId }), { state: 'credited' }); assert.equal(sent.length, 1);
  assert.equal(e.state.data.get('users/u1').credits, 1); assert.ok(e.state.data.has('payments/cashfree_901'));
  assert.deepEqual(await call(e, 'orderStatus', 'u1', { orderId }), { state: 'credited' }); assert.equal(sent.length, 1); assert.equal(e.state.data.get('users/u1').credits, 1);
  const two = await placeOrder(e); e.state.data.set(`orders/${two.orderId}`, { ...e.state.data.get(`orders/${two.orderId}`), created: Date.now() - 61000 });
  sent.length = 0; globalThis.fetch = fakeCashfree(sent, { payments: [] });
  assert.deepEqual(await call(e, 'orderStatus', 'u1', { orderId: two.orderId }), { state: 'pending' });
  assert.deepEqual(await call(e, 'orderStatus', 'u1', { orderId: two.orderId }), { state: 'pending' }); assert.equal(sent.length, 1); // one provider call per 10 s
  e.state.data.set(`orders/${two.orderId}`, { ...e.state.data.get(`orders/${two.orderId}`), created: Date.now() - 25 * 3600e3, lastCheck: 0 });
  assert.deepEqual(await call(e, 'orderStatus', 'u1', { orderId: two.orderId }), { state: 'not-completed' }); assert.equal(e.state.data.get(`orders/${two.orderId}`).status, 'expired');
}));

// ---- Razorpay unchanged ----
test('R4 Razorpay pinning: a capture writes exactly the documents it wrote before gateways existed', env(async (e) => {
  seedUser(e, 'u1', 2); e.state.data.set('orders/o1', { uid: 'u1', credits: 5, amount: 4500, currency: 'INR', created: 1 });
  const body = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: 'o1', amount: 4500, currency: 'INR' } } } };
  const raw = Buffer.from(JSON.stringify(body)); const sign = (b) => crypto.createHmac('sha256', e.state.secrets.RAZORPAY_WEBHOOK_SECRET).update(b).digest('hex');
  const r = res(); await e.fns.razorpayWebhook({ method: 'POST', rawBody: raw, body, get: () => sign(raw) }, r); assert.equal(r.body, 'ok');
  assert.deepEqual(Object.keys(e.state.data.get('payments/pay_1')).sort(), ['amount', 'at', 'credits', 'currency', 'orderId', 'uid']);
  const ledgerKey = [...e.state.data.keys()].find((k) => k.startsWith('ledger/')); assert.match(ledgerKey, /^ledger\/auto\d+$/);
  assert.deepEqual(Object.keys(e.state.data.get(ledgerKey)).sort(), ['at', 'delta', 'paymentId', 'reason', 'uid']);
  assert.deepEqual(e.state.data.get('orders/o1'), { uid: 'u1', credits: 5, amount: 4500, currency: 'INR', created: 1 }); // the order is not touched
  assert.equal(e.state.data.get('users/u1').credits, 7);
  const rf = { event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_1', payment_id: 'pay_1', amount: 4500 } } } }; const rraw = Buffer.from(JSON.stringify(rf));
  const r2 = res(); await e.fns.razorpayWebhook({ method: 'POST', rawBody: rraw, body: rf, get: () => sign(rraw) }, r2);
  assert.ok(e.state.data.has('refunds/rfnd_1')); assert.equal(e.state.data.get('users/u1').credits, 2);
}));

test('R4 Razorpay createOrder keeps its response and order record, with no order counter and no extra fields', env(async (e) => {
  seedUser(e); const r = await call(e, 'createOrder', 'u1', { currency: 'INR', packIndex: 1 });
  assert.equal(r.provider, 'razorpay'); assert.equal(r.orderId, 'order_test1'); assert.equal(r.amount, 4500); assert.equal(r.currency, 'INR'); assert.equal(r.keyId, e.state.secrets.RAZORPAY_KEY_ID);
  assert.deepEqual(Object.keys(e.state.data.get('orders/order_test1')).sort(), ['amount', 'created', 'credits', 'currency', 'uid']);
  assert.ok(![...e.state.data.keys()].some((k) => k.startsWith('orderUsage/')));
}));

// ---- environment files ----
const envText = (f) => readFileSync(new URL(`../../firebase/functions/env/${f}.env`, import.meta.url), 'utf8');
const val = (text, k) => (text.split(/\r?\n/).filter((l) => l.startsWith(k + '=')).pop() || '').slice(k.length + 1).trim();
// The recorded approval is a comment line in production.env: "# OWNER-APPROVED PAYMENT_PROVIDER=<provider> <YYYY-MM-DD>", added in the same commit as the owner's yes.
const productionProviderAllowed = (text) => { const p = val(text, 'PAYMENT_PROVIDER'); return p === 'none' || new RegExp(`^# OWNER-APPROVED PAYMENT_PROVIDER=${p} \\d{4}-\\d{2}-\\d{2}\\s*$`, 'm').test(text); };

test('R4 environment files: provider none in production unless the owner approval is recorded, never live in staging', () => {
  assert.equal(val(envText('production'), 'PAYMENT_PROVIDER'), 'none'); assert.equal(productionProviderAllowed(envText('production')), true);
  assert.equal(val(envText('production'), 'PAYMENT_ENV'), 'live'); assert.equal(val(envText('staging'), 'PAYMENT_ENV'), 'sandbox'); assert.equal(val(envText('local'), 'PAYMENT_ENV'), 'sandbox');
  assert.equal(val(envText('local'), 'PAYMENT_PROVIDER'), 'none');
  assert.ok(['razorpay', 'cashfree', 'none'].includes(val(envText('staging'), 'PAYMENT_PROVIDER')));
});
test('R4 production with a provider set but no recorded owner approval fails the check', () => {
  const prod = envText('production');
  for (const p of ['razorpay', 'cashfree', 'payu']) {
    const set = prod.replace('PAYMENT_PROVIDER=none', `PAYMENT_PROVIDER=${p}`);
    assert.equal(productionProviderAllowed(set), false, p);
    assert.equal(productionProviderAllowed(`${set}\n# OWNER-APPROVED PAYMENT_PROVIDER=${p} 2027-01-05\n`), true, p);
    assert.equal(productionProviderAllowed(`${set}\n# OWNER-APPROVED PAYMENT_PROVIDER=other 2027-01-05\n`), false, p);
  }
});
test('R4 no real key shapes in the gateway code', () => {
  for (const f of ['payflow.js', 'gateways/cashfree.js', 'gateways/razorpay.js']) assert.doesNotMatch(readFileSync(new URL(`../../firebase/functions/${f}`, import.meta.url), 'utf8'), /(rzp_(test|live)_|cfsk_)/);
});
