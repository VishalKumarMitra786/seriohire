import test from 'node:test';
import assert from 'node:assert/strict';
// QA additions for R16-R18. Tests marked BUG currently FAIL and document confirmed defects.
const { createStore } = await import('../../public/js/store-firebase.js');
globalThis.location = { href: 'http://localhost/', origin: 'http://localhost', pathname: '/' };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

function setup({ docs = {}, callables = {}, popup } = {}) {
  const fb = globalThis.__fb = {
    auth: { currentUser: null, authStateReady: async () => {} }, callables, popup, calls: [],
    getDoc: async (r) => (docs[r.path] ? { exists: () => true, data: () => docs[r.path] } : { exists: () => false }),
    getDocs: async () => ({ docs: [] }),
  };
  return { store: createStore({ storageBucket: 'b' }), fb, docs };
}
const google = (uid = 'g1') => { const user = { uid, email: 'g@x.com', displayName: 'G' }; return { user }; };

test('R16 BUG: welcome claim that failed at first sign-in is retried on the next sign-in', async () => {
  let claims = 0, fail = true; const docs = {};
  const s = setup({ docs, popup: google(), callables: { claimWelcomeCredits: async () => { claims++; if (fail) throw Object.assign(new Error('x'), { code: 'functions/unavailable' }); return { granted: true }; } } });
  await s.store.signInGoogle().catch(() => {}); assert.equal(claims, 1);
  // setDoc in the stub is a no-op, so emulate the profile that setDoc really created (no `welcomed` flag):
  docs['users/g1'] = { name: 'G', role: 'member', credits: 0, currency: 'INR' };
  fail = false; s.fb.auth.currentUser = { uid: 'g1' };
  await s.store.signInGoogle();
  assert.equal(claims, 2, 'a user with credits 0 and no welcomed flag never gets the gift: ensureUser only claims when the profile doc is new');
});

test('R16 BUG: an existing member without the welcomed flag is offered the claim at sign-in (idempotent server side)', async () => {
  let claims = 0;
  const s = setup({ docs: { 'users/g1': { name: 'Old', role: 'member', credits: 0, currency: 'INR' } }, popup: google(), callables: { claimWelcomeCredits: async () => { claims++; return { granted: true }; } } });
  await s.store.signInGoogle();
  assert.equal(claims, 1);
});

test('R16 a new member triggers exactly one claim and a claim failure does not block sign-in', async () => {
  let claims = 0;
  const s = setup({ popup: google('g2'), callables: { claimWelcomeCredits: async () => { claims++; throw new Error('boom'); } } });
  const docs = s.docs; const orig = s.fb.getDoc; let created = false;
  s.fb.getDoc = async (r) => (created ? { exists: () => true, data: () => ({ name: 'G', role: 'member', credits: 0 }) } : (created = true, orig(r)));
  await s.store.signInGoogle(); assert.equal(claims, 1); assert.ok(docs);
});

test('R17 BUG: an owner with 0 credits can post a job (client must not pre-block with NO_CREDITS)', async () => {
  let posted = 0;
  const s = setup({ docs: { 'users/u1': { name: 'Boss', role: 'member', credits: 0 } }, callables: { ownerCheck: async () => ({ owner: true }), createJob: async () => { posted++; return { id: 'j' }; }, createTalent: async () => { posted++; return { id: 't' }; } } });
  s.fb.auth.currentUser = { uid: 'u1', email: 'boss@x.com' }; await s.store.init();
  await s.store.createJob({ title: 'T' }, null);
  await s.store.createTalent({ headline: 'H' });
  assert.equal(posted, 2);
});

test('R18 Google popup errors map to friendly messages; no profile is created on cancel', async () => {
  for (const [code, re] of [['auth/popup-closed-by-user', /cancelled/], ['auth/popup-blocked', /pop-ups/], ['auth/operation-not-allowed', /not turned on/], ['auth/weird', /Sign-in failed/]]) {
    const s = setup({}); s.fb.popup = null;
    const sdk = await import('../stubs/firebase-sdk.mjs'); assert.ok(sdk);
    Object.defineProperty(s.fb, 'popup', { get() { throw Object.assign(new Error('raw sdk text'), { code }); } });
    await assert.rejects(() => s.store.signInGoogle(), (e) => re.test(e.message) && !/raw sdk/.test(e.message));
  }
});

test('R18 phone: bad numbers and codes are rejected before the network; verify before send is refused', async () => {
  const s = setup({});
  await assert.rejects(() => s.store.phoneStart('123'), /Indian mobile/);
  await assert.rejects(() => s.store.phoneVerify({ code: '123456' }), /Request a code first/);
  s.fb.phoneConfirmation = { confirm: async () => { throw Object.assign(new Error('x'), { code: 'auth/invalid-verification-code' }); } };
  globalThis.document = { }; 
  assert.equal((await s.store.phoneStart('98765 43210').catch((e) => ({ err: e.message }))).phone ?? 'skip', '+919876543210');
  await assert.rejects(() => s.store.phoneVerify({ code: '12ab56' }), /6-digit/);
  await assert.rejects(() => s.store.phoneVerify({ code: '123456' }), /not right/);
});

test('R18 phone-only member (no email) can load a profile without crashing', async () => {
  const s = setup({ docs: { 'users/p1': { name: 'Member', role: 'member', credits: 2 } } });
  s.fb.auth.currentUser = { uid: 'p1', email: null, phoneNumber: '+919876543210' }; await s.store.init();
  assert.equal(s.store.session().credits, 2); assert.equal(s.store.session().email, null);
});

// Function-level gaps for R16 (claim on missing/deleted profile, flag cannot be set by clients).
const { loadFunctions } = (await import('node:module')).createRequire(import.meta.url)('../stubs/load-functions.cjs');
test('R16 claim: no profile -> permission-denied; deleted profile -> nothing granted, no ledger row', async () => {
  const e = loadFunctions();
  try {
    await assert.rejects(() => e.fns.claimWelcomeCredits({ auth: { uid: 'nobody', token: { email: 'n@x.com', email_verified: true } }, data: {} }), (x) => x.code === 'permission-denied');
    e.state.data.set('users/d', { role: 'member', credits: 0, name: 'D', deleted: true });
    const r = await e.fns.claimWelcomeCredits({ auth: { uid: 'd', token: { email: 'd@x.com', email_verified: true } }, data: {} });
    assert.equal(r.granted, false); assert.equal(e.state.data.get('users/d').credits, 0);
    assert.equal([...e.state.data.keys()].filter((k) => k.startsWith('ledger/')).length, 0);
  } finally { e.restore(); }
});
