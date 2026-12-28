// Razorpay provider. A pure move of the code that used to live in index.js and payments.js: same SDK call, same signature check,
// same event mapping. Kept selectable (PAYMENT_PROVIDER=razorpay) in case an appeal succeeds. Never touches Firestore.
const { verifyWebhookSignature } = require('../payments');
const life = require('../lifecycle');

const name = 'razorpay';
const secretNames = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'];
const webhookSecretNames = ['RAZORPAY_WEBHOOK_SECRET'];
const orderSecretNames = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'];

// Same call as before the move. `secrets` holds the values by secret name.
async function createOrder({ pack, uid, secrets }) {
  const Razorpay = require('razorpay'); const rz = new Razorpay({ key_id: secrets.RAZORPAY_KEY_ID, key_secret: secrets.RAZORPAY_KEY_SECRET });
  const order = await rz.orders.create({ amount: pack.amount, currency: pack.currency, notes: { uid, credits: String(pack.credits) } });
  return { providerOrderId: order.id, client: { keyId: secrets.RAZORPAY_KEY_ID, amount: order.amount, currency: pack.currency } };
}

function verifyWebhook({ rawBody, headers, secrets }) {
  return verifyWebhookSignature(rawBody, headers && headers.get('x-razorpay-signature'), secrets.RAZORPAY_WEBHOOK_SECRET);
}

// Razorpay event shape -> the neutral event. Called only after verifyWebhook is true.
function parseEvent({ body }) {
  const rev = life.reversalFromEvent(body);
  if (rev) return { type: 'reversal', reversal: rev };
  if (!body || body.event !== 'payment.captured') return { type: 'ignored' };
  const p = body.payload.payment.entity;
  return { type: 'payment', payment: { id: p.id, orderId: p.order_id || null, amount: p.amount, currency: p.currency, status: 'success' } };
}

module.exports = { name, secretNames, webhookSecretNames, orderSecretNames, createOrder, verifyWebhook, parseEvent };
