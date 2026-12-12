import test from 'node:test';
import assert from 'node:assert/strict';
// Needs the loader hook: `node --import ./tests/stubs/register.mjs` (npm test does this).
const { createStore } = await import('../../public/js/store-firebase.js');
globalThis.location = { href: 'http://localhost/', origin: 'http://localhost', pathname: '/' };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const job = (id, title, extra = {}) => ({ id, exists: () => true, data: () => ({ title, description: '', location: 'Pune', created: Number(id.slice(1)), ...extra }) });
function setup({ credits = 5, signedIn = true, jobs = [], callables = {}, creditsSeq } = {}) {
  let n = 0;
  const fb = globalThis.__fb = {
    auth: { currentUser: signedIn ? { uid: 'u1', email: 'u@x.com' } : null, authStateReady: async () => {} },
    callables,
    getDoc: async (r) => r.path.startsWith('users/') && signedIn
      ? { exists: () => true, data: () => ({ name: 'U', role: 'seeker', credits: creditsSeq ? creditsSeq(n++) : credits }) }
      : { exists: () => false },
    getDocs: async () => ({ docs: jobs }),
  };
  return { store: createStore({ storageBucket: 'b' }), fb };
}

test('call: server messages pass through, internal errors are generic', async () => {
  const a = setup({ callables: { reportJob: async () => { throw Object.assign(new Error('You already reported this job.'), { code: 'functions/already-exists' }); } } });
  await a.store.init();
  await assert.rejects(() => a.store.reportJob('j'), /already reported/);
  const b = setup({ callables: { reportJob: async () => { throw Object.assign(new Error('internal'), { code: 'functions/internal' }); } } });
  await b.store.init();
  await assert.rejects(() => b.store.reportJob('j'), (e) => e.message === 'Something went wrong.');
  const c = setup({ callables: { reportJob: async () => { throw new Error(''); } } });
  await c.store.init();
  await assert.rejects(() => c.store.reportJob('j'), (e) => e.message === 'Something went wrong.');
});

test('R9 listJobs falls back to keyword when searchJobs throws', async () => {
  const jobs = [job('j1', 'Backend Dev'), job('j2', 'Chef')];
  const { store } = setup({ jobs, callables: { searchJobs: async () => { throw new Error('boom'); } } }); await store.init();
  assert.deepEqual((await store.listJobs({ q: 'chef' })).map(j => j.id), ['j2']);
});

test('R9 listJobs falls back to keyword when searchJobs returns nothing usable', async () => {
  const jobs = [job('j1', 'Backend Dev'), job('j2', 'Chef')];
  const { store } = setup({ jobs, callables: { searchJobs: async () => ({ ids: ['unknown'] }) } }); await store.init();
  assert.deepEqual((await store.listJobs({ q: 'backend' })).map(j => j.id), ['j1']);
  const e = setup({ jobs, callables: { searchJobs: async () => ({ ids: [] }) } }); await e.store.init();
  assert.deepEqual((await e.store.listJobs({ q: 'backend' })).map(j => j.id), ['j1']);
});

test('R9 listJobs uses the server ranking for signed-in users', async () => {
  const jobs = [job('j1', 'Backend Dev'), job('j2', 'Chef')];
  const { store } = setup({ jobs, callables: { searchJobs: async () => ({ ids: ['j2', 'j1'] }) } }); await store.init();
  assert.deepEqual((await store.listJobs({ q: 'cook' })).map(j => j.id), ['j2', 'j1']);
});

test('R9 anonymous users get keyword search and never call searchJobs', async () => {
  let called = 0; const jobs = [job('j1', 'Backend Dev'), job('j2', 'Chef')];
  const { store } = setup({ signedIn: false, jobs, callables: { searchJobs: async () => { called++; return { ids: ['j2'] }; } } }); await store.init();
  assert.deepEqual((await store.listJobs({ q: 'backend' })).map(j => j.id), ['j1']);
  assert.equal(called, 0);
});

test('getJob returns undefined on permission errors and missing docs', async () => {
  const { store, fb } = setup(); await store.init();
  fb.getDoc = async () => { throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); };
  assert.equal(await store.getJob('x'), undefined);
  fb.getDoc = async () => ({ exists: () => false });
  assert.equal(await store.getJob('x'), undefined);
});

// ---- checkout ----
class FakeRazorpay {
  static last; handlers = {};
  constructor(o) { this.o = o; FakeRazorpay.last = this; }
  on(ev, fn) { this.handlers[ev] = fn; }
  open() { FakeRazorpay.script?.(this); }
}
const order = async () => ({ orderId: 'order_1', keyId: 'fake-key-id', amount: 1000, currency: 'INR' });
async function withFastTimers(fn) {
  const real = globalThis.setTimeout; globalThis.setTimeout = (f) => real(f, 0);
  try { return await fn(); } finally { globalThis.setTimeout = real; }
}

test('R4 checkout resolves once credits arrive (polls the profile)', async () => {
  globalThis.window = { Razorpay: FakeRazorpay };
  FakeRazorpay.script = (rz) => setImmediate(() => rz.o.handler({}));
  const { store } = setup({ callables: { createOrder: order }, creditsSeq: (n) => (n < 4 ? 0 : 1) }); await store.init();
  assert.equal(await withFastTimers(() => store.checkout('INR', 0)), 1);
  assert.equal(FakeRazorpay.last.o.order_id, 'order_1');
});

test('R4 closing the payment window rejects with a not-charged message', async () => {
  globalThis.window = { Razorpay: FakeRazorpay };
  FakeRazorpay.script = (rz) => setImmediate(() => rz.o.modal.ondismiss());
  const { store } = setup({ callables: { createOrder: order } }); await store.init();
  await assert.rejects(() => store.checkout('INR', 0), /not charged/);
});

test('R4 payment.failed does not reject: the user can retry in the same window', async () => {
  globalThis.window = { Razorpay: FakeRazorpay };
  let settled = false;
  FakeRazorpay.script = (rz) => setImmediate(async () => {
    rz.handlers['payment.failed']({ error: { description: 'declined' } });
    await new Promise(r => setTimeout(r, 20)); settled = 'after-fail'; // still pending here
    rz.o.handler({});
  });
  const { store } = setup({ callables: { createOrder: order }, creditsSeq: (n) => (n < 2 ? 0 : 1) }); await store.init();
  const p = store.checkout('INR', 0).then(v => { assert.equal(settled, 'after-fail'); return v; });
  assert.equal(await p, 1);
});

test('R4 slow webhook: polling timeout tells the truth instead of hanging', async () => {
  globalThis.window = { Razorpay: FakeRazorpay };
  FakeRazorpay.script = (rz) => setImmediate(() => rz.o.handler({}));
  const { store } = setup({ callables: { createOrder: order }, credits: 0 }); await store.init();
  await assert.rejects(() => withFastTimers(() => store.checkout('INR', 0)), /Credits can take a minute/);
});

test('R2 apply rejects without credits before uploading', async () => {
  const { store } = setup({ credits: 0 }); await store.init();
  await assert.rejects(() => store.apply('j1', { type: 'application/pdf', size: 1, name: 'r.pdf' }), /NO_CREDITS/);
});

test('R13 an invited application with a free one left does not need a balance', async () => {
  let sent = null;
  const { store, fb } = setup({ credits: 0, callables: { applyToJob: async (d) => { sent = d; return {}; } } });
  fb.getDocs = async () => ({ docs: [{ id: 'i1', data: () => ({ jobId: 'j1', created: 1 }) }] });
  await store.init();
  const pdf = { type: 'application/pdf', size: 1, name: 'r.pdf' };
  await assert.rejects(() => store.apply('j2', pdf), /NO_CREDITS/, 'not invited to this job');
  await store.apply('j1', pdf);
  assert.equal(sent.jobId, 'j1');
});

test('sign-in link opened in another browser asks for the email, then signs in', async () => {
  globalThis.history = { replaceState() {} };
  const { store, fb } = setup({ signedIn: false });
  fb.emailLink = { user: { uid: 'u9' } };
  await store.init();
  assert.equal(store.linkNeedsEmail(), true, 'no saved email: ask for it instead of doing nothing');
  await store.completeLink({ email: 'Me@X.com', name: 'Me' });
  assert.equal(store.linkNeedsEmail(), false);
  fb.emailLink = null;
});

test('R18 Google and phone sign-in create the profile once and map errors to plain words', async () => {
  const { store, fb } = setup({ signedIn: false, callables: {} });
  fb.popup = { user: { uid: 'g1', email: 'g@x.com', displayName: 'Gita' } };
  fb.setDoc = fb.setDoc || (async () => {});
  await store.init();
  await store.signInGoogle();
  fb.popup = null; // simulate the SDK throwing for a closed window
  fb.popup = Promise.reject(Object.assign(new Error('x'), { code: 'auth/popup-closed-by-user' })).catch((e) => { throw e; });
  await assert.rejects(() => store.signInGoogle(), /cancelled/);
  await assert.rejects(() => store.phoneStart('12'), /Indian mobile/);
  await assert.rejects(() => store.phoneVerify({ code: '123456' }), /Request a code/);
  fb.phoneConfirmation = { confirm: async () => { throw Object.assign(new Error('bad'), { code: 'auth/invalid-verification-code' }); } };
  assert.deepEqual(await store.phoneStart('9876543210'), { phone: '+919876543210' });
  await assert.rejects(() => store.phoneVerify({ code: 'abc' }), /6-digit/);
  await assert.rejects(() => store.phoneVerify({ code: '123456' }), /not right/);
});

test('R14 R18: email sign-in link is sent when the name is blank (name is optional), and remembers the blank name', async () => {
  const { store, fb } = setup({ signedIn: false }); fb.sent = [];
  const saved = {}; const prev = globalThis.localStorage; globalThis.localStorage = { getItem: () => null, setItem: (k, v) => { saved[k] = v; }, removeItem() {} };
  try {
    await store.init();
    assert.deepEqual(await store.signIn({ email: ' New@X.com ', name: '', role: 'member' }), { pending: true, email: 'new@x.com' });
    assert.equal(fb.sent.length, 1); assert.equal(fb.sent[0][1], 'new@x.com');
    assert.deepEqual(JSON.parse(saved.jb_pending), { email: 'new@x.com', name: '', role: 'member' });
  } finally { globalThis.localStorage = prev; }
});
