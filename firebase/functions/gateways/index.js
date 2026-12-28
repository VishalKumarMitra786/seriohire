// Payment providers. One module per provider; the shared crediting core (payflow.js) never knows which one it is talking to.
// Provider interface (ADR 0008 section 2): name, secretNames, webhookSecretNames, createOrder, verifyWebhook, parseEvent, fetchPayment (optional).
const MODULES = { razorpay: () => require('./razorpay'), cashfree: () => require('./cashfree') };
const SELECTABLE = ['razorpay', 'cashfree', 'payu', 'none']; // payu arrives in PR2: selecting it now fails closed in forName
const ENVS = ['sandbox', 'live'];

function forName(name) {
  const load = Object.prototype.hasOwnProperty.call(MODULES, name) && MODULES[name];
  if (!load) throw new Error('unknown payment provider');
  return load();
}
const webhookProviders = () => Object.keys(MODULES);

module.exports = { forName, webhookProviders, SELECTABLE, ENVS };
