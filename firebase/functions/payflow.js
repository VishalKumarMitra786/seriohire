// Provider-neutral payment flow (ADR 0008): create an order, take a signed webhook, credit once, reconcile a lost webhook.
// Provider modules only translate; every amount, credit and price decision is made here and in payments.js, on the server.
const crypto = require('crypto');
const { currencyAllowed, packFor, creditsForPayment, recordPayment } = require('./payments');
const life = require('./lifecycle');

const ORDER_CAP_PER_DAY = 20; // order creations per user per day (new providers), so one account cannot spam a provider's order API
const RECONCILE_AFTER_MS = 60 * 1000, CHECK_EVERY_MS = 10 * 1000, EXPIRE_AFTER_MS = 24 * 60 * 60 * 1000;
const UNSET = 'unset-placeholder'; // what the set-secrets workflows store for an optional secret nobody has provided
const NOT_OPEN = 'Payments are not open yet.';
const ORDER_ID = /^[A-Za-z0-9_-]{3,45}$/;
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// Our own order id for new providers: SH + 20 random base32 characters (22 chars: fits Cashfree 45 and PayU 25).
const newOrderId = () => 'SH' + Array.from({ length: 20 }, () => B32[crypto.randomInt(32)]).join('');
const paymentDocId = (provider, id) => (provider === 'razorpay' ? String(id) : `${provider}_${id}`);

function createPayflow({ db, FieldValue, HttpsError, gateways, config, secretValues, spend, now = () => Date.now(), makeOrderId = newOrderId, fetch: fetchFn }) {
  const inc = (n) => FieldValue.increment(n);
  // A secret is configured only if it holds a real value: empty or the workflow's 'unset-placeholder' means not configured.
  const missing = (names) => { const v = secretValues(names); return names.some((n) => !v[n] || v[n] === UNSET) ? null : v; };

  // What the browser may know: whether orders can be created and whether this is a sandbox. No secrets.
  function info() {
    const c = config(); let open = false;
    try { gateways.forName(c.provider); open = c.provider !== 'none' && gateways.ENVS.includes(c.env); } catch { open = false; }
    return { open, sandbox: c.env === 'sandbox' };
  }

  async function dailyCap(uid) {
    const t = now(); const ref = db.doc(`orderUsage/${uid}_${new Date(t).toISOString().slice(0, 10)}`);
    const over = await db.runTransaction(async (tx) => { const n = (await tx.get(ref)).data()?.n || 0; if (n >= ORDER_CAP_PER_DAY) return true; tx.set(ref, { n: n + 1, at: t }); return false; });
    if (over) throw new HttpsError('resource-exhausted', 'Too many payment attempts today. Try again tomorrow.');
  }

  // Only `currency` and `packIndex` are read from the browser. Price, credits, provider and environment come from the server.
  async function createOrder({ uid, token }, data) {
    const { currency, packIndex } = data || {};
    await spend.assertOpen(); // no new orders; an order made earlier can still be paid and is credited by the webhook
    const c = config(); let prov;
    try { prov = c.provider === 'none' ? null : gateways.forName(c.provider); } catch { prov = null; }
    if (!prov || !gateways.ENVS.includes(c.env)) throw new HttpsError('failed-precondition', NOT_OPEN);
    if (!currencyAllowed(currency) || (prov.name !== 'razorpay' && currency !== 'INR')) throw new HttpsError('invalid-argument', 'Payments are in Indian rupees (INR) only.');
    const pack = packFor(currency, packIndex); if (!pack) throw new HttpsError('invalid-argument', 'Unknown pack.');
    const userSnap = await db.doc(`users/${uid}`).get();
    if (!userSnap.exists) throw new HttpsError('failed-precondition', 'Finish sign-up first.');
    const secrets = missing(prov.orderSecretNames); if (!secrets) { console.error('PAYMENT SECRETS MISSING', prov.name); throw new HttpsError('failed-precondition', NOT_OPEN); }
    if (prov.name === 'razorpay') return razorpayOrder(prov, { uid, pack, secrets });
    await dailyCap(uid);
    const orderId = makeOrderId();
    // Server-only record, written BEFORE the provider call so a webhook that outruns the response still finds it.
    const orderRef = db.doc(`orders/${orderId}`);
    await orderRef.set({ uid, credits: pack.credits, amount: pack.amount, currency, created: now(), provider: prov.name, providerOrderId: null, status: 'created', creditedPaymentId: null, env: c.env });
    try {
      const u = userSnap.data() || {};
      const out = await prov.createOrder({ orderId, pack, user: { uid, email: token && token.email, name: u.name }, env: c.env, returnUrl: `${c.siteUrl}/#/wallet?order=${orderId}`, secrets, fetch: fetchFn });
      await orderRef.update({ providerOrderId: out.providerOrderId });
      return { provider: prov.name, orderId, client: out.client };
    } catch (e) {
      console.error('ORDER CREATE FAILED', prov.name, String(e && e.message).slice(0, 80));
      await orderRef.update({ status: 'failed' });
      throw new HttpsError('unavailable', 'Could not start the payment. You were not charged. Try again in a moment.');
    }
  }

  // Unchanged Razorpay behaviour: the provider order id is our order id, written after the provider call, with the same fields as before.
  async function razorpayOrder(prov, { uid, pack, secrets }) {
    const out = await prov.createOrder({ pack, uid, secrets });
    await db.doc(`orders/${out.providerOrderId}`).set({ uid, credits: pack.credits, amount: pack.amount, currency: pack.currency, created: now() });
    return { provider: 'razorpay', orderId: out.providerOrderId, keyId: out.client.keyId, amount: out.client.amount, currency: pack.currency, client: out.client };
  }

  // The one crediting path, used by the webhook and by order reconciliation. Idempotent: the payment record is the guard.
  async function creditPayment(providerName, pay) {
    const razor = providerName === 'razorpay';
    const order = pay.orderId ? (await db.doc(`orders/${pay.orderId}`).get()).data() : null;
    const docId = paymentDocId(providerName, pay.id);
    let r = creditsForPayment({ amount: pay.amount, currency: pay.currency }, order);
    if (!r.error && !razor && order.provider !== providerName) r = { error: 'order belongs to another provider' };
    if (r.error) { // paid but not creditable: keep a record to reconcile by hand, and shout in the logs
      console.error('UNMATCHED PAYMENT', pay.id, r.error);
      await db.doc(`payments/${docId}`).set({ status: 'unmatched', reason: r.error, amount: pay.amount, currency: pay.currency, orderId: pay.orderId || null, at: now(), ...(razor ? {} : { provider: providerName }) }, { merge: true });
      return { outcome: 'unmatched', error: r.error };
    }
    const refs = { payRef: db.doc(`payments/${docId}`), userRef: db.doc(`users/${r.uid}`), inc,
      ledgerRef: razor ? db.collection('ledger').doc() : db.collection('ledger').doc(`purchase_${providerName}_${pay.id}`), ...(razor ? {} : { orderRef: db.doc(`orders/${pay.orderId}`) }) };
    const entity = { id: pay.id, amount: pay.amount, currency: pay.currency, order_id: pay.orderId };
    let done;
    try { done = await db.runTransaction((tx) => recordPayment(tx, refs, entity, r.credits, r.uid, now(), razor ? null : { provider: providerName, providerPaymentId: pay.id })); }
    catch (e) { console.error('PAYMENT NOT CREDITED', pay.id, e.message); throw e; } // 500 so the provider retries
    if (done === 'duplicate-paid') { console.error('DUPLICATE PAYMENT', providerName, pay.id, pay.orderId); return { outcome: 'duplicate' }; }
    return { outcome: done ? 'credited' : 'already' };
  }

  // Refunds and disputes take back the credits that purchase granted. Idempotent per refund/dispute id.
  async function reverse(providerName, rev, res) {
    try {
      const r = await db.runTransaction((tx) => life.reversePayment(tx, {
        refRef: db.doc(`refunds/${paymentDocId(providerName, rev.id)}`), payRef: db.doc(`payments/${paymentDocId(providerName, rev.paymentId)}`),
        userRefFor: (uid) => db.doc(`users/${uid}`), ledgerRef: db.collection('ledger').doc(), inc }, rev));
      if (r.retry) { console.error('REVERSAL BEFORE CAPTURE, will retry', rev.kind, rev.id, rev.paymentId); return res.status(503).send(r.skipped); }
      if (r.blocked) console.error('USER BLOCKED after', rev.kind, rev.id, rev.paymentId);
      return res.send(r.skipped || 'ok');
    } catch (e) { console.error('REVERSAL FAILED', rev.id, e.message); throw e; } // 500 so the provider retries
  }

  // Credits are added here, from the provider's signed webhook, so closing the browser mid-payment never loses a purchase.
  // Always deployed and always verifying, whatever PAYMENT_PROVIDER says: an order made before a switch must still be credited.
  async function webhook(providerName, req, res) {
    if (req.method !== 'POST') return res.status(405).send('POST only');
    const prov = gateways.forName(providerName);
    const secrets = missing(prov.webhookSecretNames); if (!secrets) { console.error('WEBHOOK SECRETS MISSING', providerName); return res.status(503).send('not configured'); }
    const headers = { get: (k) => req.get(k) };
    if (!prov.verifyWebhook({ rawBody: req.rawBody, headers, secrets })) return res.status(400).send('bad signature');
    const ev = prov.parseEvent({ headers, body: req.body });
    if (ev.type === 'reversal') return reverse(providerName, ev.reversal, res);
    if (ev.type !== 'payment' || ev.payment.status !== 'success') return res.send('ignored');
    const r = await creditPayment(providerName, ev.payment);
    return res.send(r.error || 'ok');
  }

  // The Credits page polls this after a redirect checkout. Reads our own records; asks the provider at most once per 10 s, only after 60 s.
  async function orderStatus({ uid }, data) {
    const id = data && data.orderId;
    if (typeof id !== 'string' || !ORDER_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown order.');
    const ref = db.doc(`orders/${id}`); const o = (await ref.get()).data();
    if (!o || o.uid !== uid) throw new HttpsError('not-found', 'Unknown order.');
    if (o.creditedPaymentId) return { state: 'credited' };
    if (o.status === 'failed' || o.status === 'expired') return { state: 'not-completed' };
    const t = now(); const prov = o.provider && o.provider !== 'razorpay' ? gateways.forName(o.provider) : null;
    if (prov && prov.fetchPayment && t - o.created >= RECONCILE_AFTER_MS && !(o.lastCheck && t - o.lastCheck < CHECK_EVERY_MS)) {
      await ref.update({ lastCheck: t });
      const secrets = missing(prov.orderSecretNames);
      const pay = secrets ? await prov.fetchPayment({ orderId: id, env: o.env, secrets, fetch: fetchFn }).catch(() => null) : null;
      if (pay && pay.status === 'success') { const r = await creditPayment(prov.name, { ...pay, orderId: id }); if (r.outcome === 'credited' || r.outcome === 'already') return { state: 'credited' }; }
    }
    if (t - o.created > EXPIRE_AFTER_MS) { await ref.update({ status: 'expired' }); return { state: 'not-completed' }; }
    return { state: 'pending' };
  }

  return { info, createOrder, webhook, orderStatus, creditPayment };
}

module.exports = { createPayflow, newOrderId, paymentDocId, ORDER_CAP_PER_DAY, NOT_OPEN };
