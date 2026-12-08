import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { makeAuthenticator, FLAGS } from '../helpers/soft-authenticator.mjs';
import { fakeFirestore, Timestamp } from '../helpers/fake-firestore.mjs';

const req = createRequire(new URL('../../firebase/functions/passkey.js', import.meta.url));
const pkmod = req('./passkey.js');
const realLib = req('@simplewebauthn/server');
const { createPasskey, firestoreStore, GENERIC, clientIp, configUsable } = pkmod;

class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const RP = 'seriohire-staging.web.app', ORIGIN = 'https://seriohire-staging.web.app';

function world({ enabled = true, rpId = RP, origin = ORIGIN } = {}) {
  const db = fakeFirestore(); const clock = { t: Date.UTC(2026, 11, 7, 10, 0, 0) };
  const calls = { verifyAuth: 0, minted: [], revoked: [], errors: [] };
  const records = { u1: { email: 'a@example.com', emailVerified: true, disabled: false }, u2: { email: 'b@example.com', emailVerified: true, disabled: false } };
  db.doc('users/u1').set({ name: 'Asha', role: 'member', credits: 3, welcomed: true, currency: 'INR' });
  db.doc('users/u2').set({ name: 'Bo', role: 'member', credits: 0, welcomed: true, currency: 'INR' });
  const auth = { getUser: async (uid) => { if (!records[uid]) throw new Error('auth/user-not-found'); return records[uid]; },
    createCustomToken: async (uid, claims) => { calls.minted.push([uid, claims]); return `token-for-${uid}`; }, revokeRefreshTokens: async (uid) => { calls.revoked.push(uid); } };
  const lib = { ...realLib, verifyAuthenticationResponse: (...a) => { calls.verifyAuth++; return realLib.verifyAuthenticationResponse(...a); } };
  const log = { error: (...a) => calls.errors.push(a.join(' ')) };
  const pk = createPasskey({ store: firestoreStore(db, Timestamp), lib, auth, HttpsError, now: () => clock.t, log, config: () => ({ enabled, rpId, origin }) });
  const as = (uid, extra = {}) => ({ auth: { uid, token: { email: records[uid]?.email, email_verified: true, auth_time: Math.floor(clock.t / 1000), ...extra } }, rawRequest: { headers: { 'x-forwarded-for': '203.0.113.9' } } });
  const anon = (ip = '203.0.113.9') => ({ auth: null, rawRequest: { headers: { 'x-forwarded-for': ip } } });
  // Adds one passkey for uid with a fresh software authenticator; returns the authenticator.
  const enroll = async (uid = 'u1', name) => {
    const a = makeAuthenticator(); const { ceremonyId, options } = await pk.registerOptions(as(uid));
    await pk.registerVerify({ ...as(uid), data: { ceremonyId, response: a.create(options), name } }); return a;
  };
  const signIn = async (a, opts, ip) => { const { ceremonyId, options } = await pk.authOptions(anon(ip)); return pk.authVerify({ ...anon(ip), data: { ceremonyId, response: a.get(options, opts) } }); };
  return { pk, db, auth, calls, clock, as, anon, enroll, signIn, records };
}
const rejects = (p, code) => assert.rejects(p, (e) => e instanceof HttpsError && (!code || e.code === code));
const outside = (db) => JSON.stringify([...db.data].filter(([k]) => !/^passkey/.test(k)));

test('R25 register then sign in: the token is minted for the credential owner only, with the passkey claim', async () => {
  const w = await world(); const a = await w.enroll('u1', 'My phone');
  const r = await w.signIn(a);
  assert.deepEqual(r, { token: 'token-for-u1' });
  assert.deepEqual(w.calls.minted, [['u1', { passkey: true }]]);
});

test('R25 passkey code never touches users, welcomeClaims, welcomeDaily or ledger', async () => {
  const w = await world(); const before = outside(w.db);
  const a = await w.enroll('u1'); await w.signIn(a); await w.pk.list(w.as('u1'));
  const [{ id }] = (await w.pk.list(w.as('u1'))).passkeys; await w.pk.remove({ ...w.as('u1'), data: { id } });
  assert.equal(outside(w.db), before);
  for (const k of w.db.data.keys()) assert.doesNotMatch(k, /^(welcomeClaims|welcomeDaily|ledger)\//);
});

test('R25 list shows name, dates and synced flag but never the key, credential id or counter', async () => {
  const w = await world(); await w.enroll('u1', 'Work phone'); await w.enroll('u1');
  const { passkeys } = await w.pk.list(w.as('u1'));
  assert.deepEqual(passkeys.map((p) => p.name), ['Work phone', 'Passkey 1']);
  for (const p of passkeys) assert.deepEqual(Object.keys(p).sort(), ['createdAt', 'id', 'lastUsedAt', 'name', 'synced']);
  assert.equal(passkeys[0].synced, true); assert.equal(passkeys[0].lastUsedAt, null);
  assert.deepEqual((await w.pk.list(w.as('u2'))).passkeys, []); // another member sees nothing
});

test('R25 names are cleaned: control characters and angle brackets dropped, 40 characters max, blank gets the next free number', async () => {
  const w = await world(); await w.enroll('u1', '  <b>x</b>\u0007' + 'y'.repeat(60)); await w.enroll('u1', '   ');
  const names = (await w.pk.list(w.as('u1'))).passkeys.map((p) => p.name);
  assert.equal(names[0].length, 40); assert.doesNotMatch(names[0], /[<>\u0007]/); assert.equal(names[1], 'Passkey 1');
});

test('R25 a challenge works once: a replay of the same assertion fails', async () => {
  const w = await world(); const a = await w.enroll();
  const { ceremonyId, options } = await w.pk.authOptions(w.anon()); const response = a.get(options);
  await w.pk.authVerify({ ...w.anon(), data: { ceremonyId, response } });
  await rejects(w.pk.authVerify({ ...w.anon(), data: { ceremonyId, response } }), 'unauthenticated');
});

test('R25 a challenge older than 5 minutes is refused', async () => {
  const w = await world(); const a = await w.enroll();
  const { ceremonyId, options } = await w.pk.authOptions(w.anon()); const response = a.get(options);
  w.clock.t += 5 * 60e3 + 1;
  await rejects(w.pk.authVerify({ ...w.anon(), data: { ceremonyId, response } }), 'unauthenticated');
});

test('R25 a failed check still burns the challenge, so a stolen ceremony id cannot be retried', async () => {
  const w = await world(); const a = await w.enroll();
  const { ceremonyId, options } = await w.pk.authOptions(w.anon());
  await rejects(w.pk.authVerify({ ...w.anon(), data: { ceremonyId, response: a.get(options, { badSig: true }) } }), 'unauthenticated');
  await rejects(w.pk.authVerify({ ...w.anon(), data: { ceremonyId, response: a.get(options) } }), 'unauthenticated');
  assert.equal(w.calls.minted.length, 0);
});

test('R25 a registration challenge cannot sign in, and cannot be used by a different member', async () => {
  const w = await world(); const a = await w.enroll();
  const reg = await w.pk.registerOptions(w.as('u1'));
  await rejects(w.pk.authVerify({ ...w.anon(), data: { ceremonyId: reg.ceremonyId, response: a.get({ challenge: reg.options.challenge, rpId: RP }) } }), 'unauthenticated');
  const reg2 = await w.pk.registerOptions(w.as('u1')); const b = makeAuthenticator();
  await rejects(w.pk.registerVerify({ ...w.as('u2'), data: { ceremonyId: reg2.ceremonyId, response: b.create(reg2.options) } }));
  assert.equal((await w.pk.list(w.as('u2'))).passkeys.length, 0);
});

test('R25 wrong origin, wrong rpId, missing user verification and a bad signature all fail with the same generic error', async () => {
  const w = await world(); const a = await w.enroll(); const msgs = new Set();
  for (const o of [{ origin: 'https://seriohire.com' }, { rpId: 'seriohire.com' }, { flags: FLAGS.UP }, { badSig: true }]) {
    await assert.rejects(w.signIn(a, o), (e) => { msgs.add(e.code + e.message); return e instanceof HttpsError; });
  }
  assert.deepEqual([...msgs], ['unauthenticated' + GENERIC]); assert.equal(w.calls.minted.length, 0);
});

test('R25 registering with the wrong origin or without user verification is refused', async () => {
  const w = await world();
  for (const o of [{ origin: 'https://seriohire.com' }, { flags: FLAGS.UP | FLAGS.AT }]) {
    const { ceremonyId, options } = await w.pk.registerOptions(w.as('u1'));
    await rejects(w.pk.registerVerify({ ...w.as('u1'), data: { ceremonyId, response: makeAuthenticator().create(options, o) } }), 'invalid-argument');
  }
  assert.equal((await w.pk.list(w.as('u1'))).passkeys.length, 0);
});

test('R25 unknown credential, bad signature and disabled credential give the identical error', async () => {
  const w = await world(); const a = await w.enroll(); const stranger = makeAuthenticator();
  const errs = [];
  await assert.rejects(w.signIn(stranger), (e) => { errs.push([e.code, e.message]); return true; });
  await assert.rejects(w.signIn(a, { badSig: true }), (e) => { errs.push([e.code, e.message]); return true; });
  const key = [...w.db.data.keys()].find((k) => k.startsWith('passkeys/')); w.db.data.get(key).disabledAt = 1;
  await assert.rejects(w.signIn(a), (e) => { errs.push([e.code, e.message]); return true; });
  assert.equal(new Set(errs.map(String)).size, 1); assert.deepEqual(errs[0], ['unauthenticated', GENERIC]);
});

test('R25 a user handle that is not the owner\'s is refused', async () => {
  const w = await world(); const a = await w.enroll();
  await rejects(w.signIn(a, { userHandle: Buffer.from('someone else').toString('base64url') }), 'unauthenticated');
});

test('R25 counters: an increase is stored; a rollback disables the credential and is logged', async () => {
  const w = await world(); const a = await w.enroll();
  await w.signIn(a, { counter: 5 });
  const key = [...w.db.data.keys()].find((k) => k.startsWith('passkeys/')); assert.equal(w.db.data.get(key).counter, 5);
  await rejects(w.signIn(a, { counter: 3 }), 'unauthenticated');
  assert.ok(w.db.data.get(key).disabledAt > 0 && w.db.data.get(key).suspectAt > 0);
  assert.ok(w.calls.errors.some((l) => l.startsWith('PASSKEY CLONE SUSPECTED')));
  await rejects(w.signIn(a, { counter: 9 }), 'unauthenticated'); // stays disabled
});

test('R25 authenticators that always report counter 0 keep working', async () => {
  const w = await world(); const a = await w.enroll();
  await w.signIn(a, { counter: 0 }); await w.signIn(a, { counter: 0 }); assert.equal(w.calls.minted.length, 2);
});

test('R25 no token is minted for an unverified, disabled, deleted or unknown account', async () => {
  const w = await world(); const a = await w.enroll();
  w.records.u1.emailVerified = false; await rejects(w.signIn(a), 'unauthenticated'); w.records.u1.emailVerified = true;
  w.records.u1.disabled = true; await rejects(w.signIn(a), 'unauthenticated'); w.records.u1.disabled = false;
  w.db.data.get('users/u1').deleted = true; await rejects(w.signIn(a), 'unauthenticated'); delete w.db.data.get('users/u1').deleted;
  delete w.records.u1; await rejects(w.signIn(a), 'unauthenticated');
  assert.equal(w.calls.minted.length, 0);
  const b = await world(); const c = await b.enroll(); b.db.data.delete('users/u1'); await rejects(b.signIn(c), 'unauthenticated'); assert.equal(b.calls.minted.length, 0);
});

test('R25 a failing token signer (IAM not set up) gives the generic error and a log line', async () => {
  const w = await world(); const a = await w.enroll(); w.auth.createCustomToken = async () => { throw Object.assign(new Error('x'), { code: 'auth/insufficient-permission' }); };
  await rejects(w.signIn(a), 'unauthenticated'); assert.ok(w.calls.errors.some((l) => l.startsWith('PASSKEY MINT FAILED')));
});

test('R25 at most 10 passkeys per member', async () => {
  const w = await world(); for (let i = 0; i < 10; i++) await w.enroll('u1');
  await rejects(w.pk.registerOptions(w.as('u1')), 'failed-precondition');
});

test('R25 adding needs a verified email, a recent sign-in and a live account', async () => {
  const w = await world();
  await rejects(w.pk.registerOptions(w.anon()), 'unauthenticated');
  await rejects(w.pk.registerOptions(w.as('u1', { email_verified: false })), 'failed-precondition');
  await rejects(w.pk.registerOptions({ ...w.as('u1'), auth: { uid: 'u1', token: { email: 'a@example.com', email_verified: true } } }), 'failed-precondition');
  await rejects(w.pk.registerOptions(w.as('u1', { auth_time: Math.floor(w.clock.t / 1000) - 16 * 60 })), 'failed-precondition');
  await w.pk.registerOptions(w.as('u1', { auth_time: Math.floor(w.clock.t / 1000) - 14 * 60 }));
  w.db.data.get('users/u2').deleted = true; await rejects(w.pk.registerOptions(w.as('u2')), 'failed-precondition');
});

test('R25 registration options ask for a resident key with user verification, no attestation, and hide the uid and email in the handle', async () => {
  const w = await world(); const { options } = await w.pk.registerOptions(w.as('u1'));
  assert.equal(options.attestation, 'none'); assert.equal(options.authenticatorSelection.residentKey, 'required'); assert.equal(options.authenticatorSelection.userVerification, 'required');
  assert.equal(options.rp.id, RP); assert.deepEqual(options.pubKeyCredParams.map((p) => p.alg), [-7, -257]);
  assert.equal(Buffer.from(options.user.id, 'base64url').length, 32);
  const again = await w.pk.registerOptions(w.as('u1')); assert.equal(again.options.user.id, options.user.id); // same handle every time
  // A short uid such as "u1" turns up in random text by chance, so look for a long uid and email that cannot.
  const uid = 'member-uid-hidden-from-handle', email = 'hidden-from-handle@example.com';
  w.records[uid] = { email, emailVerified: true, disabled: false };
  w.db.doc(`users/${uid}`).set({ name: 'Chi', role: 'member', credits: 0, welcomed: true, currency: 'INR' });
  const { options: own } = await w.pk.registerOptions(w.as(uid));
  for (const text of [own.user.id, Buffer.from(own.user.id, 'base64url').toString('latin1')]) for (const secret of [uid, email, 'example']) assert.ok(!text.includes(secret), secret);
  // The same member in a fresh database gets a different handle, so it is random, not a hash of the uid or email.
  const other = await world(); assert.notEqual((await other.pk.registerOptions(other.as('u1'))).options.user.id, options.user.id);
});

test('R25 already-registered authenticators are excluded and a duplicate registration is refused', async () => {
  const w = await world(); const a = await w.enroll(); const { ceremonyId, options } = await w.pk.registerOptions(w.as('u1'));
  assert.equal(options.excludeCredentials[0].id, a.id);
  await rejects(w.pk.registerVerify({ ...w.as('u1'), data: { ceremonyId, response: a.create(options) } }), 'invalid-argument');
});

test('R25 sign-in options are the same for everyone and ask for no email', async () => {
  const w = await world(); await w.enroll(); const { options } = await w.pk.authOptions(w.anon());
  assert.deepEqual(options.allowCredentials, []); assert.equal(options.userVerification, 'required'); assert.equal(options.rpId, RP);
});

test('R25 rate limits: per-IP option requests, per-IP failures (no crypto after the cap), the global daily cap', async () => {
  const w = await world();
  for (let i = 0; i < 30; i++) await w.pk.authOptions(w.anon('198.51.100.1'));
  await rejects(w.pk.authOptions(w.anon('198.51.100.1')), 'unauthenticated'); await w.pk.authOptions(w.anon('198.51.100.2')); // another address is fine
  const a = await w.enroll();
  for (let i = 0; i < 10; i++) await assert.rejects(w.signIn(a, { badSig: true }, '198.51.100.7'));
  const before = w.calls.verifyAuth; await rejects(w.signIn(a, {}, '198.51.100.7'), 'unauthenticated'); assert.equal(w.calls.verifyAuth, before);
  const g = await world(); const day = new Date(g.clock.t).toISOString().slice(0, 10);
  g.db.data.set(`passkeyUsage/global_authopts_${day}`, { n: 5000 });
  await rejects(g.pk.authOptions(g.anon()), 'unauthenticated'); assert.ok(g.calls.errors.includes('PASSKEY DAILY CAP'));
});

test('R25 20 failed tries on one credential in a day disable it', async () => {
  const w = await world(); const a = await w.enroll();
  for (let i = 0; i < 20; i++) await assert.rejects(w.signIn(a, { badSig: true }, `192.0.2.${i + 1}`));
  const key = [...w.db.data.keys()].find((k) => k.startsWith('passkeys/')); assert.ok(w.db.data.get(key).disabledAt > 0);
});

test('R25 registration options are limited to 10 an hour per member', async () => {
  const w = await world(); for (let i = 0; i < 10; i++) await w.pk.registerOptions(w.as('u1'));
  await rejects(w.pk.registerOptions(w.as('u1')), 'resource-exhausted');
});

test('R25 remove: only the owner, needs a recent sign-in, ends passkey sign-in at once, can end other sessions', async () => {
  const w = await world(); const a = await w.enroll('u1'); const [{ id }] = (await w.pk.list(w.as('u1'))).passkeys;
  await rejects(w.pk.remove({ ...w.as('u2'), data: { id } }), 'not-found');
  await rejects(w.pk.remove({ ...w.as('u1'), data: { id: '../x' } }), 'not-found');
  await rejects(w.pk.remove({ ...w.as('u1', { auth_time: 1 }), data: { id } }), 'failed-precondition');
  assert.equal((await w.pk.list(w.as('u1'))).passkeys.length, 1);
  await w.pk.remove({ ...w.as('u1'), data: { id, signOutEverywhere: true } });
  assert.deepEqual(w.calls.revoked, ['u1']); assert.equal((await w.pk.list(w.as('u1'))).passkeys.length, 0);
  await rejects(w.signIn(a), 'unauthenticated');
  await w.enroll('u1'); const [{ id: id2 }] = (await w.pk.list(w.as('u1'))).passkeys;
  await w.pk.remove({ ...w.as('u1'), data: { id: id2 } }); assert.deepEqual(w.calls.revoked, ['u1']); // not asked: no revoke
});

test('R25 flag off or no rpId or origin: every callable refuses (fails closed)', async () => {
  for (const o of [{ enabled: false }, { rpId: '' }, { origin: '' }, { origin: 'http://seriohire.com' }]) {
    const w = world(o);
    await rejects(w.pk.authOptions(w.anon()), 'unauthenticated'); await rejects(w.pk.authVerify({ ...w.anon(), data: {} }), 'unauthenticated');
    for (const f of ['registerOptions', 'registerVerify', 'list', 'remove']) await rejects(w.pk[f](w.as('u1')), 'failed-precondition');
  }
  assert.equal(configUsable(undefined), false); assert.equal(configUsable({ enabled: 'true', rpId: 'x', origin: 'https://x' }), false);
});

test('R25 garbage input is refused without a crash', async () => {
  const w = await world();
  for (const data of [undefined, {}, { ceremonyId: 5 }, { ceremonyId: 'a/b', response: {} }, { ceremonyId: 'AAAAAAAAAAAAAAAAAAAA', response: { id: '../x' } },
    { ceremonyId: 'AAAAAAAAAAAAAAAAAAAA', response: { id: 'abc', pad: 'x'.repeat(20000) } }]) await rejects(w.pk.authVerify({ ...w.anon(), data }), 'unauthenticated');
  await rejects(w.pk.registerVerify({ ...w.as('u1'), data: { ceremonyId: 'AAAAAAAAAAAAAAAAAAAA', response: 'x' } }), 'invalid-argument');
});

test('R25 deleting the account removes passkeys and the user handle', async () => {
  const w = await world(); await w.enroll('u1'); await w.enroll('u2'); await w.pk.deleteUserData('u1');
  assert.equal((await w.pk.list(w.as('u1'))).passkeys.length, 0); assert.equal((await w.pk.list(w.as('u2'))).passkeys.length, 1);
  assert.equal(w.db.data.has('passkeyUsers/u1'), false); assert.equal(w.db.data.has('passkeyUsers/u2'), true);
});

test('R25 client IP: the last forwarded address wins, never a client supplied first one', () => {
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 203.0.113.9' } }), '203.0.113.9');
  assert.equal(clientIp({ ip: '10.0.0.1', headers: {} }), '10.0.0.1'); assert.equal(clientIp(undefined), 'unknown');
});

test('R25 per-environment settings: staging and production templates never name each other\'s hosts; local values stay local', () => {
  const read = (n) => fs.readFileSync(new URL(`../../firebase/functions/env/${n}.env`, import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  const staging = read('staging').join('\n'), prod = read('production').join('\n'), local = read('local').join('\n');
  assert.doesNotMatch(staging, /seriohire\.com|localhost|seriohire\.(web\.app|firebaseapp\.com)/); assert.match(staging, /PASSKEY_RP_ID=seriohire-staging\.web\.app/);
  assert.doesNotMatch(prod, /web\.app|firebaseapp|staging|localhost/); assert.match(prod, /PASSKEY_ORIGIN=https:\/\/seriohire\.com\n/); assert.match(prod, /PASSKEY_ENABLED=false/);
  assert.match(local, /localhost/); assert.doesNotMatch(staging + prod, /localhost/);
});

test('R25 an assertion made for the other environment is not accepted', async () => {
  const w = await world({ rpId: 'seriohire.com', origin: 'https://seriohire.com' }); const a = await w.enroll();
  await rejects(w.signIn(a, { rpId: RP, origin: ORIGIN }), 'unauthenticated');
  assert.ok((await w.signIn(a)).token);
});

test('R25 index.js exposes the six callables, and with the flag off the sign-in ones refuse (loader)', async () => {
  const { loadFunctions } = req('../../tests/stubs/load-functions.cjs');
  const e = loadFunctions();
  try {
    for (const n of ['passkeyRegisterOptions', 'passkeyRegisterVerify', 'passkeyAuthOptions', 'passkeyAuthVerify', 'listPasskeys', 'removePasskey']) assert.equal(typeof e.fns[n], 'function');
    await assert.rejects(() => e.fns.passkeyAuthOptions({ auth: null, data: {} }), (x) => x.code === 'unauthenticated' && x.message === GENERIC);
    await assert.rejects(() => e.fns.passkeyRegisterOptions({ auth: { uid: 'u', token: {} }, data: {} }), (x) => x.code === 'failed-precondition');
  } finally { e.restore(); }
});
