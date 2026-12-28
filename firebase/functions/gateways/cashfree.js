// Cashfree provider (ADR 0008 section 3). Translates only: it never touches Firestore and never decides an amount or a credit.
// Amounts leave this module as integer paise; INR is the only currency it accepts.
const crypto = require('crypto');

const name = 'cashfree';
const secretNames = ['CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET'];
const webhookSecretNames = ['CASHFREE_CLIENT_SECRET']; // the webhook signature key is the client secret: no third secret
const orderSecretNames = ['CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET'];

const API_VERSION = '2026-01-01'; // x-api-version, pinned. TO VERIFY against the dashboard's API version at activation.
const HOSTS = { sandbox: 'https://sandbox.cashfree.com', live: 'https://api.cashfree.com' };
const CHECKOUT_MODE = { sandbox: 'sandbox', live: 'production' };
// Webhook signature = Base64(HMAC-SHA256(client secret, timestamp + SEPARATOR + raw body)).
// TO VERIFY with Cashfree's Dev Studio webhook tool in sandbox: the docs' prose joins with a dot, their Node sample concatenates with nothing.
// This implements the Node sample (empty separator). It is the ONLY place the separator lives; a unit test pins it.
const SIGNATURE_SEPARATOR = '';
const MAX_AGE_MS = 10 * 60 * 1000; // replay window. TO VERIFY that retries are re-signed with a fresh timestamp; if not, drop this check (idempotency still holds).
const TIMEOUT_MS = 15000;
const SANDBOX_PHONE = '9999999999'; // sandbox only. Live fails closed until the phone question (ADR section 12) is answered.

// Strict rupees -> integer paise. Rejects anything not finite, not positive, or with more than two decimals.
function toPaise(v) {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100);
  return n > 0 ? n : null;
}

const hostFor = (env) => { if (!HOSTS[env]) throw new Error('cashfree: unknown PAYMENT_ENV'); return HOSTS[env]; };
const headersFor = (secrets) => ({ 'x-client-id': secrets.CASHFREE_CLIENT_ID, 'x-client-secret': secrets.CASHFREE_CLIENT_SECRET, 'x-api-version': API_VERSION, 'content-type': 'application/json' });

async function call(fetchFn, url, init) {
  const r = await fetchFn(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`cashfree: request failed (${r.status})`); // never include the body: it can echo request data
  return r.json();
}

function customerFor(user, env) {
  const raw = String((user && user.uid) || '').replace(/[^A-Za-z0-9_-]/g, '');
  const id = raw ? `su${raw}`.slice(0, 50) : ''; // 3 to 50 characters; the prefix keeps short ids valid
  if (id.length < 3) throw new Error('cashfree: bad customer id');
  const phone = user && /^\d{10}$/.test(String(user.phone || '')) ? String(user.phone) : env === 'sandbox' ? SANDBOX_PHONE : '';
  if (!phone) throw new Error('cashfree: customer phone required');
  const out = { customer_id: id, customer_phone: phone };
  if (user.email) out.customer_email = String(user.email).slice(0, 100);
  if (user.name) out.customer_name = String(user.name).slice(0, 100);
  return out;
}

async function createOrder({ orderId, pack, user, env, returnUrl, notifyUrl, secrets, fetch: fetchFn = fetch }) {
  if (!pack || pack.currency !== 'INR') throw new Error('cashfree: INR only'); // second check, after currencyAllowed
  if (!/^[A-Za-z0-9_-]{3,45}$/.test(String(orderId))) throw new Error('cashfree: bad order id');
  if (!secrets || !secrets.CASHFREE_CLIENT_ID || !secrets.CASHFREE_CLIENT_SECRET) throw new Error('cashfree: secrets missing');
  const host = hostFor(env); // unknown environment fails first
  const meta = { return_url: String(returnUrl || '').slice(0, 250) };
  if (notifyUrl) meta.notify_url = String(notifyUrl).slice(0, 250);
  const body = { order_id: orderId, order_amount: pack.amount / 100, order_currency: 'INR', customer_details: customerFor(user, env), order_meta: meta };
  const r = await call(fetchFn, `${host}/pg/orders`, { method: 'POST', headers: headersFor(secrets), body: JSON.stringify(body) });
  if (!r || !r.payment_session_id || String(r.order_id) !== orderId) throw new Error('cashfree: unexpected order response');
  return { providerOrderId: String(r.cf_order_id || ''), client: { mode: CHECKOUT_MODE[env], paymentSessionId: r.payment_session_id } };
}

const get = (h, k) => { const v = h && (typeof h.get === 'function' ? h.get(k) : h[k]); return typeof v === 'string' ? v : ''; };
const signatureOf = (timestamp, rawBody, secret) => crypto.createHmac('sha256', secret).update(timestamp + SIGNATURE_SEPARATOR).update(rawBody).digest('base64');

// Constant-time compare; false on any missing part, a bad timestamp or an old one.
function verifyWebhook({ rawBody, headers, secrets, now = Date.now() }) {
  const secret = secrets && secrets.CASHFREE_CLIENT_SECRET; const ts = get(headers, 'x-webhook-timestamp'), sig = get(headers, 'x-webhook-signature');
  if (!rawBody || !ts || !sig || !secret || !/^\d{9,14}$/.test(ts)) return false;
  const ms = ts.length <= 10 ? Number(ts) * 1000 : Number(ts); // seconds or milliseconds
  if (Math.abs(now - ms) > MAX_AGE_MS) return false;
  const a = Buffer.from(sig), b = Buffer.from(signatureOf(ts, rawBody, secret));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Only a SUCCESS payment becomes a payment event; refunds become reversals; everything else is ignored.
function parseEvent({ body }) {
  const d = body && body.data; if (!body || !d) return { type: 'ignored' };
  if (body.type === 'PAYMENT_SUCCESS_WEBHOOK') return paymentEvent(d.order, d.payment);
  if (body.type === 'REFUND_STATUS_WEBHOOK') return refundEvent(d.refund, d.refund && d.refund.refund_id && `${d.refund.cf_payment_id}_${d.refund.refund_id}`); // refund_id is unique only per order: the payment id makes the doc id unique
  if (body.type === 'AUTO_REFUND_STATUS_WEBHOOK') return refundEvent(d.auto_refund, d.auto_refund && `auto_${d.auto_refund.cf_payment_id}`);
  if (/DISPUTE/.test(String(body.type))) console.error('CASHFREE DISPUTE EVENT, CHECK DASHBOARD'); // payload not verified yet (TO VERIFY): no automatic reversal
  return { type: 'ignored' };
}

function paymentEvent(order, p) {
  if (!p || p.payment_status !== 'SUCCESS' || !p.cf_payment_id) return { type: 'ignored' };
  const amount = toPaise(p.payment_amount);
  const orderId = order && order.order_id ? String(order.order_id) : null;
  return { type: 'payment', payment: { id: String(p.cf_payment_id), orderId, amount: amount === null ? -1 : amount, currency: String(p.payment_currency || ''), status: 'success' } };
}

function refundEvent(r, id) {
  if (!r || r.refund_status !== 'SUCCESS' || !id || !r.cf_payment_id) return { type: 'ignored' };
  const amount = toPaise(r.refund_amount);
  if (amount === null) return { type: 'ignored' };
  return { type: 'reversal', reversal: { kind: 'refund', id: String(id), paymentId: String(r.cf_payment_id), amount } };
}

// Server-to-server check used to reconcile a lost webhook: the successful payment of our order, or null.
// TO VERIFY: the payments-of-an-order endpoint below against the sandbox.
async function fetchPayment({ order, orderId, env, secrets, fetch: fetchFn = fetch }) {
  const id = String(orderId || (order && order.id) || '');
  if (!/^[A-Za-z0-9_-]{3,45}$/.test(id)) return null;
  const list = await call(fetchFn, `${hostFor(env)}/pg/orders/${id}/payments`, { method: 'GET', headers: headersFor(secrets) });
  const hit = Array.isArray(list) && list.find((p) => p && p.payment_status === 'SUCCESS');
  if (!hit) return null;
  const ev = paymentEvent({ order_id: id }, hit);
  return ev.type === 'payment' ? ev.payment : null;
}

module.exports = { name, secretNames, webhookSecretNames, orderSecretNames, API_VERSION, SIGNATURE_SEPARATOR, MAX_AGE_MS, toPaise, createOrder, verifyWebhook, parseEvent, fetchPayment, signatureOf };
