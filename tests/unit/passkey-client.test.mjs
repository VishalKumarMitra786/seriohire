import test from 'node:test';
import assert from 'node:assert/strict';
// Needs the loader hook (npm test). Covers the browser side of R25: helpers, availability rules, the demo ceremony and the Firebase store calls.
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
globalThis.location = { href: 'http://localhost/', origin: 'http://localhost', pathname: '/', hostname: 'localhost' };
const pk = await import('../../public/js/passkey.js');
const { store: demo } = await import('../../public/js/store.js');
const { createStore } = await import('../../public/js/store-firebase.js');

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const cred = (id, cd, extra = {}) => ({ id, response: { clientDataJSON: b64(cd), ...extra } });
const GENERIC = 'That did not work. Try again, or send yourself a sign-in link.';

test('R25 base64url helpers round trip and use the URL alphabet', () => {
  const bytes = Uint8Array.from([251, 255, 0, 1, 2, 250]); const s = pk.toB64(bytes);
  assert.doesNotMatch(s, /[+/=]/); assert.deepEqual([...new Uint8Array(pk.toBuf(s))], [...bytes]);
});

test('R25 passkey UI is available only when listed, supported, and (on Firebase) on the server origin', () => {
  const had = globalThis.PublicKeyCredential; const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { credentials: {} }, configurable: true });
  try {
    delete globalThis.PublicKeyCredential;
    assert.equal(pk.passkeyAvailable({ methods: ['email', 'passkey'], mode: 'demo' }), false); // browser cannot
    globalThis.PublicKeyCredential = class {};
    assert.equal(pk.passkeyAvailable({ methods: ['email'], mode: 'demo' }), false); // not in the flag
    assert.equal(pk.passkeyAvailable({ methods: ['email', 'passkey'], mode: 'demo' }), true);
    assert.equal(pk.passkeyAvailable({ methods: ['passkey'], mode: 'firebase', origin: '', here: 'https://x.web.app' }), false);
    assert.equal(pk.passkeyAvailable({ methods: ['passkey'], mode: 'firebase', origin: 'https://y.com', here: 'https://x.web.app' }), false);
    assert.equal(pk.passkeyAvailable({ methods: ['passkey'], mode: 'firebase', origin: 'https://x.web.app', here: 'https://x.web.app' }), true);
  } finally { if (had) globalThis.PublicKeyCredential = had; else delete globalThis.PublicKeyCredential; if (nav) Object.defineProperty(globalThis, 'navigator', nav); }
});

test('R25 browser refusals map to plain kinds', () => {
  assert.equal(pk.kindOf({ name: 'NotAllowedError' }), 'cancelled'); assert.equal(pk.kindOf({ name: 'InvalidStateError' }), 'exists');
  assert.equal(pk.kindOf({ name: 'NotSupportedError' }), 'unsupported'); assert.equal(pk.kindOf({ name: 'AbortError' }), 'aborted'); assert.equal(pk.kindOf(new Error('x')), 'error');
});

test('R25 demo store: add, list, sign in, remove; a challenge works once; wrong origin and stale challenge fail', () => {
  demo.signOut(); demo.signIn({ email: 'a@x.com', name: 'A', role: 'member' });
  const r = demo.passkeyRegisterOptions(); assert.equal(r.options.authenticatorSelection.residentKey, 'required');
  const mk = (type, ch, origin = 'http://localhost') => ({ type, challenge: ch, origin });
  assert.throws(() => demo.passkeyRegisterVerify({ ceremonyId: r.ceremonyId, response: cred('cid1', mk('webauthn.create', r.options.challenge, 'https://evil.example')) }), new RegExp(GENERIC));
  assert.throws(() => demo.passkeyRegisterVerify({ ceremonyId: r.ceremonyId, response: cred('cid1', mk('webauthn.create', r.options.challenge)) }), new RegExp(GENERIC)); // burned by the failed try
  const r2 = demo.passkeyRegisterOptions(); const row = demo.passkeyRegisterVerify({ ceremonyId: r2.ceremonyId, response: cred('cid1', mk('webauthn.create', r2.options.challenge)), name: '  ' });
  assert.equal(row.name, 'Passkey 1'); assert.equal(demo.listPasskeys().length, 1);
  assert.deepEqual(Object.keys(demo.listPasskeys()[0]).sort(), ['createdAt', 'id', 'lastUsedAt', 'name', 'synced']);
  demo.signOut(); assert.equal(demo.session(), null);
  const a = demo.passkeyAuthOptions(); const resp = cred('cid1', mk('webauthn.get', a.options.challenge), { userHandle: r2.options.user.id });
  assert.equal(demo.passkeySignIn({ ceremonyId: a.ceremonyId, response: resp }).email, 'a@x.com'); assert.equal(sessionStorage.getItem('jb_by'), 'passkey');
  assert.throws(() => demo.passkeySignIn({ ceremonyId: a.ceremonyId, response: resp }), new RegExp(GENERIC)); // replay
  const b = demo.passkeyAuthOptions(); assert.throws(() => demo.passkeySignIn({ ceremonyId: b.ceremonyId, response: cred('unknown', mk('webauthn.get', b.options.challenge)) }), new RegExp(GENERIC));
  const c = demo.passkeyAuthOptions(); const real = Date.now; Date.now = () => real() + 5 * 60e3 + 1;
  try { assert.throws(() => demo.passkeySignIn({ ceremonyId: c.ceremonyId, response: cred('cid1', mk('webauthn.get', c.options.challenge)) }), new RegExp(GENERIC)); } finally { Date.now = real; }
  demo.removePasskey({ id: 'cid1' }); assert.equal(demo.listPasskeys().length, 0); assert.throws(() => demo.removePasskey({ id: 'cid1' }), /not found/);
});

test('R25 demo store: at most 10 passkeys', () => {
  demo.signOut(); demo.signIn({ email: 'ten@x.com', name: 'T', role: 'member' });
  for (let i = 0; i < 10; i++) { const r = demo.passkeyRegisterOptions(); demo.passkeyRegisterVerify({ ceremonyId: r.ceremonyId, response: cred('t' + i, { type: 'webauthn.create', challenge: r.options.challenge, origin: 'http://localhost' }) }); }
  assert.throws(() => demo.passkeyRegisterOptions(), /most passkeys/);
});

test('R25 Firebase store: sign-in calls the server, uses the custom token, never creates a profile or asks for welcome credits', async () => {
  const calls = []; let signedOut = 0;
  const fb = globalThis.__fb = { auth: { currentUser: null, authStateReady: async () => {} }, customTokens: [], customUser: { uid: 'u1', email: 'u@x.com' },
    callables: { passkeyAuthVerify: async (d) => { calls.push(['verify', d]); return { token: 'T1' }; }, claimWelcomeCredits: async () => { calls.push(['claim']); return {}; } },
    getDoc: async () => ({ exists: () => true, data: () => ({ name: 'U', credits: 3, welcomed: true }) }), getDocs: async () => ({ docs: [] }) };
  const store = createStore({ storageBucket: 'b' }); await store.init();
  await store.passkeySignIn({ ceremonyId: 'c', response: { id: 'x' } });
  assert.deepEqual(fb.customTokens, ['T1']); assert.equal(store.session().uid, 'u1'); assert.deepEqual(calls.map((c) => c[0]), ['verify']);
  assert.equal(sessionStorage.getItem('jb_by'), 'passkey'); await store.signOut(); assert.equal(sessionStorage.getItem('jb_by'), null);
  // a token for an account with no profile: signed out again, plain error, nothing created
  fb.auth.currentUser = null; fb.getDoc = async () => ({ exists: () => false });
  await assert.rejects(() => store.passkeySignIn({ ceremonyId: 'c', response: { id: 'x' } }), (e) => e.message === GENERIC);
  assert.equal(fb.auth.currentUser, null); void signedOut;
});

test('R25 Firebase store: server messages for the passkey callables pass through plainly; internals do not', async () => {
  globalThis.__fb = { auth: { currentUser: { uid: 'u1' }, authStateReady: async () => {} }, getDoc: async () => ({ exists: () => true, data: () => ({ name: 'U', credits: 1 }) }), getDocs: async () => ({ docs: [] }),
    callables: { listPasskeys: async () => ({ passkeys: [{ id: 'a', name: 'P' }] }), removePasskey: async (d) => { if (d.id === 'bad') throw Object.assign(new Error('internal'), { code: 'functions/internal' }); return { ok: true, d }; } } };
  const store = createStore({ storageBucket: 'b' }); await store.init();
  assert.deepEqual(await store.listPasskeys(), [{ id: 'a', name: 'P' }]);
  assert.equal((await store.removePasskey({ id: 'a', signOutEverywhere: 'yes' })).d.signOutEverywhere, false); // only a real true counts
  await assert.rejects(() => store.removePasskey({ id: 'bad' }), (e) => e.message === 'Something went wrong.');
});
