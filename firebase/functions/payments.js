// Pure payment logic (no Firebase imports) so it can be unit tested without emulators.
const crypto = require('crypto');

// Keep in sync with public/js/pricing.js. Prices are in the currency's major unit.
// Keep in sync with public/js/pricing.js (a test enforces it). Only currencies the app actually sells.
const PACKS = {
  INR: [{ credits: 1, price: 10 }, { credits: 5, price: 45 }, { credits: 20, price: 160 }],
  USD: [{ credits: 10, price: 3 }, { credits: 30, price: 8 }],
};

const toMinor = (price) => Math.round(price * 100);

// Server decides amount and credits from the pack list; the browser only sends an index.
// R24: while INTERNATIONAL_PAYMENTS is off (the default), orders are created in INR only. A request for another currency is rejected,
// never coerced, so nobody is charged an amount different from the one shown. The flag holds no secret.
const internationalPayments = (env = process.env) => env.INTERNATIONAL_PAYMENTS === 'true';
const currencyAllowed = (currency, intl = internationalPayments()) => currency === 'INR' || (intl && currency in PACKS);

function packFor(currency, packIndex) {
  const p = PACKS[currency]?.[Number(packIndex)];
  return p ? { ...p, amount: toMinor(p.price), currency } : null;
}

// Razorpay signs the raw request body with the webhook secret (HMAC SHA256, hex).
function verifyWebhookSignature(rawBody, signature, secret) {
  if (!rawBody || !signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(String(signature)), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// The order record we wrote in createOrder is the source of truth for who paid for what; we never trust
// notes on the payment itself. Returns { uid, credits } or { error }.
function creditsForPayment(entity, order) {
  if (!order) return { error: 'unknown order' };
  if (entity.amount !== order.amount || entity.currency !== order.currency) return { error: 'amount does not match order' };
  if (!order.uid || !(order.credits > 0)) return { error: 'bad order record' };
  return { uid: order.uid, credits: order.credits };
}

// Idempotent ledger write. `tx` is a Firestore-like transaction; `refs` are doc refs; `inc` adds credits.
// Returns true if credits were added, false if this payment was already processed.
// New providers pass `extra` ({ provider, providerPaymentId }) and `refs.orderRef`: the order then credits ONCE. A second, different payment
// for an order that is already credited is recorded as 'duplicate-paid' (no credits, returns 'duplicate-paid') so the owner can refund it by hand.
// Without `extra` the documents written are exactly what they were for Razorpay before gateways existed (a test pins this).
async function recordPayment(tx, { payRef, userRef, ledgerRef, inc, orderRef }, entity, credits, uid, now = Date.now(), extra = null) {
  if ((await tx.get(payRef)).exists) return false;
  const order = orderRef ? await tx.get(orderRef) : null;
  const user = await tx.get(userRef);
  if (!user.exists) throw new Error('user missing');
  const orderId = entity.order_id || entity.orderId || null; const from = extra ? { provider: extra.provider, providerPaymentId: extra.providerPaymentId } : {};
  if (order && order.exists && order.data().creditedPaymentId && order.data().creditedPaymentId !== payRef.id) {
    tx.set(payRef, { uid, status: 'duplicate-paid', amount: entity.amount, currency: entity.currency, orderId, at: now, ...from });
    return 'duplicate-paid';
  }
  tx.set(payRef, { uid, credits, amount: entity.amount, currency: entity.currency, orderId, at: now, ...from });
  tx.set(ledgerRef, { uid, delta: credits, reason: 'purchase', paymentId: entity.id, at: now, ...(extra ? { provider: extra.provider } : {}) });
  tx.update(userRef, { credits: inc(credits) });
  if (order && order.exists) tx.update(orderRef, { creditedPaymentId: payRef.id, status: 'paid' });
  return true;
}

module.exports = { PACKS, internationalPayments, currencyAllowed, packFor, verifyWebhookSignature, creditsForPayment, recordPayment };
