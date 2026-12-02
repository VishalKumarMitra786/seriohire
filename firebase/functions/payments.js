// Pure payment logic (no Firebase imports) so it can be unit tested without emulators.
const crypto = require('crypto');

// Keep in sync with public/js/pricing.js. Prices are in the currency's major unit.
const PACKS = {
  INR: [{ credits: 1, price: 10 }, { credits: 5, price: 45 }, { credits: 20, price: 160 }],
  USD: [{ credits: 10, price: 3 }, { credits: 30, price: 8 }],
  EUR: [{ credits: 10, price: 3 }, { credits: 30, price: 8 }],
  GBP: [{ credits: 10, price: 2.5 }, { credits: 30, price: 7 }],
  AED: [{ credits: 10, price: 11 }, { credits: 30, price: 30 }],
};

const toMinor = (price) => Math.round(price * 100);

// Server decides amount and credits from the pack list; the browser only sends an index.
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

// Decide what a captured payment is worth. Returns { uid, credits } or { error }.
// Credits are granted only if the paid amount matches a real pack for that currency,
// so edited notes can never mint extra credits.
function creditsForPayment(entity) {
  const { uid, credits } = entity?.notes || {};
  const n = Number(credits);
  if (!uid || !n) return { error: 'no notes' };
  const pack = (PACKS[entity.currency] || []).find((p) => p.credits === n && toMinor(p.price) === entity.amount);
  if (!pack) return { error: 'amount does not match a pack' };
  return { uid, credits: pack.credits };
}

// Idempotent ledger write. `tx` is a Firestore-like transaction; `refs` are doc refs; `inc` adds credits.
// Returns true if credits were added, false if this payment was already processed.
async function recordPayment(tx, { payRef, userRef, ledgerRef, inc }, entity, credits, uid, now = Date.now()) {
  if ((await tx.get(payRef)).exists) return false;
  const user = await tx.get(userRef);
  if (!user.exists) throw new Error('user missing');
  tx.set(payRef, { uid, credits, amount: entity.amount, currency: entity.currency, orderId: entity.order_id || null, at: now });
  tx.set(ledgerRef, { uid, delta: credits, reason: 'purchase', paymentId: entity.id, at: now });
  tx.update(userRef, { credits: inc(credits) });
  return true;
}

module.exports = { PACKS, packFor, verifyWebhookSignature, creditsForPayment, recordPayment };
