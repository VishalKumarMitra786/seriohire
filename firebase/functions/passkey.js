'use strict';
// R25 passkey sign-in (ADR 0003). Our own WebAuthn relying party. Pure logic with the store, the WebAuthn library, Firebase Auth
// and the config injected, so it is unit tested without emulators. NOTHING in this file touches credits, the welcome gift,
// welcomeClaims or the ledger: a passkey is only another way to become an existing, verified member.
const crypto = require('crypto');

const GENERIC = 'That did not work. Try again, or send yourself a sign-in link.';
const OFF = 'Passkeys are not available right now.';
const HOUR = 36e5, DAY = 864e5;
const LIMITS = {
  maxPasskeys: 10, ceremonyMs: 5 * 60e3, recentMs: 15 * 60e3, nameMax: 40, timeoutMs: 300000,
  ipOptionsPerHour: 30, ipFailsPerHour: 10, credFailsPerDay: 20, regOptionsPerHour: 10, removalsPerDay: 20, globalOptionsPerDay: 5000,
  usageTtlMs: 2 * DAY, bodyMax: 16384,
};
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const ms = (v) => (typeof v === 'number' ? v : v && typeof v.toMillis === 'function' ? v.toMillis() : 0);
const CRED_ID = /^[A-Za-z0-9_-]{1,1024}$/, CEREMONY_ID = /^[A-Za-z0-9_-]{16,64}$/, DOC_ID = /^[0-9a-f]{64}$/;

// The address Google's front end saw is the LAST x-forwarded-for entry; earlier entries are client supplied (confirm on staging).
function clientIp(raw) {
  const xff = String((raw && raw.headers && raw.headers['x-forwarded-for']) || '').split(',').map((s) => s.trim()).filter(Boolean);
  return xff.length ? xff[xff.length - 1] : String((raw && (raw.ip || (raw.socket && raw.socket.remoteAddress))) || 'unknown');
}
// rpId and origin must be set for the environment; anything missing means the feature is off (fail closed).
function configUsable(c) { return !!c && c.enabled === true && typeof c.rpId === 'string' && c.rpId !== '' && /^https:\/\/[^/\s]+$|^http:\/\/localhost(:\d+)?$/.test(c.origin || ''); }
function cleanName(v) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, LIMITS.nameMax) : ''; }
const sizeOk = (o) => { try { return JSON.stringify(o).length <= LIMITS.bodyMax; } catch { return false; } };

function createPasskey({ store, lib, auth, config, HttpsError, now = Date.now, log = console, random = crypto.randomBytes }) {
  const generic = () => new HttpsError('unauthenticated', GENERIC);
  const bad = () => new HttpsError('invalid-argument', GENERIC);
  const cfgOrNull = () => { try { const c = config(); return configUsable(c) ? c : null; } catch { return null; } };
  const needUser = (req) => { if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); return req.auth.uid; };
  const needOn = () => { const c = cfgOrNull(); if (!c) throw new HttpsError('failed-precondition', OFF); return c; };
  const needVerified = (req) => { const t = req.auth.token || {}; if (t.email_verified !== true || !t.email) throw new HttpsError('failed-precondition', 'Verify your email first.'); return t; };
  const needRecent = (req, t) => { const at = Number((req.auth.token || {}).auth_time) * 1000; if (!(at > 0) || t - at > LIMITS.recentMs) throw new HttpsError('failed-precondition', 'For your safety, sign in again first.'); };
  const memberDoc = async (uid) => { const u = await store.getUser(uid); if (!u || u.deleted === true) throw new HttpsError('failed-precondition', 'Account not found.'); return u; };
  const usage = (id, t, max, field = 'n') => ({ id, field, max, expiresAt: t + LIMITS.usageTtlMs });
  const day = (t) => new Date(t).toISOString().slice(0, 10), hour = (t) => Math.floor(t / HOUR);
  const ipKey = (req, t) => sha(clientIp(req.rawRequest) + day(t)).slice(0, 24);
  const challengeOk = (ch, type, cfg, t) => !!ch && ch.type === type && ms(ch.expiresAt) > t && t - ch.created < LIMITS.ceremonyMs && ch.rpId === cfg.rpId && ch.origin === cfg.origin;
  const newChallenge = (options, type, uid, cfg, t) => ({ challenge: options.challenge, type, uid, rpId: cfg.rpId, origin: cfg.origin, created: t, expiresAt: t + LIMITS.ceremonyMs });

  // ---- sign in ----
  async function authOptions(req) {
    const cfg = cfgOrNull(); if (!cfg) throw generic();
    const t = now(); const id = b64u(random(16));
    const options = await lib.generateAuthenticationOptions({ rpID: cfg.rpId, allowCredentials: [], userVerification: 'required', timeout: LIMITS.timeoutMs });
    const r = await store.createChallenge(id, newChallenge(options, 'auth', null, cfg, t), [
      usage(`ipopt_${ipKey(req, t)}_${hour(t)}`, t, LIMITS.ipOptionsPerHour), usage(`global_authopts_${day(t)}`, t, LIMITS.globalOptionsPerDay)]);
    if (!r.ok) { if (/^global_/.test(r.limit)) log.error('PASSKEY DAILY CAP'); throw generic(); }
    return { ceremonyId: id, options };
  }

  async function mintFor(uid, t) {
    let rec, mem;
    try { rec = await auth.getUser(uid); mem = await store.getUser(uid); } catch { return null; }
    if (!rec || rec.disabled === true || !rec.email || rec.emailVerified !== true || !mem || mem.deleted === true) return null;
    try { return await auth.createCustomToken(uid, { passkey: true }); } catch (e) { log.error('PASSKEY MINT FAILED', e && e.code); return null; }
  }

  async function authVerify(req) {
    const cfg = cfgOrNull(); if (!cfg) throw generic();
    const d = req.data || {}; const response = d.response;
    if (typeof d.ceremonyId !== 'string' || !CEREMONY_ID.test(d.ceremonyId) || !response || typeof response !== 'object' || typeof response.id !== 'string' || !CRED_ID.test(response.id) || !sizeOk(response)) throw generic();
    const t = now(); const ipFail = usage(`ipfail_${ipKey(req, t)}_${hour(t)}`, t, LIMITS.ipFailsPerHour, 'fails');
    if ((await store.count(ipFail.id, 'fails')) >= ipFail.max) throw generic(); // no crypto once the cap is hit
    const hash = sha(response.id); let known = false;
    const fail = async () => {
      await store.bump(ipFail.id, 'fails', ipFail.expiresAt);
      if (known) { const n = await store.bump(`credfail_${hash}_${day(t)}`, 'fails', t + LIMITS.usageTtlMs); if (n >= LIMITS.credFailsPerDay) await store.updateCredential(hash, { disabledAt: t }); }
      throw generic();
    };
    try {
      const ch = await store.consumeChallenge(d.ceremonyId); // burned before the signature is checked
      if (!challengeOk(ch, 'auth', cfg, t)) return await fail();
      const cred = await store.getCredential(hash);
      if (!cred || cred.disabledAt || cred.rpId !== cfg.rpId || cred.credentialId !== response.id) return await fail();
      known = true;
      const uh = response.response && response.response.userHandle;
      if (uh && uh !== (await store.getHandle(cred.uid))) return await fail();
      const v = await lib.verifyAuthenticationResponse({ response, expectedChallenge: ch.challenge, expectedOrigin: cfg.origin, expectedRPID: cfg.rpId,
        credential: { id: cred.credentialId, publicKey: cred.publicKey, counter: 0, transports: cred.transports || [] }, requireUserVerification: true }); // counter policy below is ours
      if (!v || v.verified !== true) return await fail();
      const info = v.authenticationInfo || {}; const n = Number(info.newCounter);
      if (!Number.isInteger(n) || n < 0) return await fail();
      if (cred.counter > 0 && n <= cred.counter) {
        log.error('PASSKEY CLONE SUSPECTED', hash.slice(0, 12), cred.uid);
        await store.updateCredential(hash, { suspectAt: t, disabledAt: t }); return await fail();
      }
      await store.updateCredential(hash, { counter: n, lastUsedAt: t, backedUp: info.credentialBackedUp === true });
      const token = await mintFor(cred.uid, t);
      if (!token) return await fail();
      return { token };
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      log.error('PASSKEY VERIFY ERROR', e && e.name); return fail();
    }
  }

  // ---- add, list, remove (signed in) ----
  async function registerOptions(req) {
    const uid = needUser(req); const cfg = needOn(); const tok = needVerified(req); const t = now(); needRecent(req, t);
    const mem = await memberDoc(uid);
    const existing = await store.listCredentials(uid);
    if (existing.length >= LIMITS.maxPasskeys) throw new HttpsError('failed-precondition', 'You have the most passkeys allowed (10). Remove one first.');
    const handle = await store.ensureHandle(uid, b64u(random(32)));
    const options = await lib.generateRegistrationOptions({ rpName: 'SerioHire', rpID: cfg.rpId, userName: String(tok.email), userDisplayName: String(mem.name || tok.email).slice(0, 60),
      userID: Buffer.from(handle, 'base64url'), attestationType: 'none', timeout: LIMITS.timeoutMs, supportedAlgorithmIDs: [-7, -257],
      excludeCredentials: existing.map((c) => ({ id: c.credentialId, transports: c.transports || [] })),
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' } });
    const id = b64u(random(16));
    const r = await store.createChallenge(id, newChallenge(options, 'reg', uid, cfg, t), [usage(`reg_${sha(uid).slice(0, 24)}_${hour(t)}`, t, LIMITS.regOptionsPerHour)]);
    if (!r.ok) throw new HttpsError('resource-exhausted', 'Too many tries. Wait a while and try again.');
    return { ceremonyId: id, options };
  }

  async function registerVerify(req) {
    const uid = needUser(req); const cfg = needOn(); needVerified(req); const t = now();
    const d = req.data || {}; const response = d.response;
    if (typeof d.ceremonyId !== 'string' || !CEREMONY_ID.test(d.ceremonyId) || !response || typeof response !== 'object' || !sizeOk(response)) throw bad();
    await memberDoc(uid);
    const ch = await store.consumeChallenge(d.ceremonyId); // burned first, even if the check below fails
    if (!challengeOk(ch, 'reg', cfg, t) || ch.uid !== uid) throw bad();
    let v;
    try { v = await lib.verifyRegistrationResponse({ response, expectedChallenge: ch.challenge, expectedOrigin: cfg.origin, expectedRPID: cfg.rpId, requireUserVerification: true }); }
    catch (e) { log.error('PASSKEY REGISTER ERROR', e && e.name); throw bad(); }
    const c = v && v.verified === true && v.registrationInfo && v.registrationInfo.credential; if (!c || !CRED_ID.test(String(c.id))) throw bad();
    const existing = await store.listCredentials(uid);
    if (existing.length >= LIMITS.maxPasskeys) throw new HttpsError('failed-precondition', 'You have the most passkeys allowed (10). Remove one first.');
    const taken = new Set(existing.map((x) => x.name));
    let name = cleanName(d.name); if (!name) { let n = 1; while (taken.has(`Passkey ${n}`)) n++; name = `Passkey ${n}`; }
    const hash = sha(c.id);
    const doc = { uid, credentialId: c.id, publicKey: Buffer.from(c.publicKey), counter: Number(c.counter) || 0, transports: Array.isArray(c.transports) ? c.transports.slice(0, 6).map(String) : [],
      deviceType: v.registrationInfo.credentialDeviceType === 'multiDevice' ? 'multiDevice' : 'singleDevice', backedUp: v.registrationInfo.credentialBackedUp === true,
      name, rpId: cfg.rpId, createdAt: t, lastUsedAt: null, disabledAt: null, suspectAt: null };
    if (!(await store.putCredential(hash, doc))) throw bad(); // already registered
    return { id: hash, name, createdAt: t };
  }

  async function list(req) {
    const uid = needUser(req); needOn();
    const rows = await store.listCredentials(uid);
    return { passkeys: rows.sort((a, b) => a.createdAt - b.createdAt).map((c) => ({ id: c.id, name: c.name, createdAt: c.createdAt, lastUsedAt: c.lastUsedAt || null, synced: c.deviceType === 'multiDevice' })) };
  }

  async function remove(req) {
    const uid = needUser(req); needOn(); const t = now(); needRecent(req, t);
    const d = req.data || {}; if (typeof d.id !== 'string' || !DOC_ID.test(d.id)) throw new HttpsError('not-found', 'Passkey not found.');
    const r = await store.createChallengeless(usage(`rm_${sha(uid).slice(0, 24)}_${day(t)}`, t, LIMITS.removalsPerDay));
    if (!r.ok) throw new HttpsError('resource-exhausted', 'Too many tries. Wait a while and try again.');
    const c = await store.getCredential(d.id);
    if (!c || c.uid !== uid) throw new HttpsError('not-found', 'Passkey not found.');
    await store.deleteCredential(d.id);
    if (d.signOutEverywhere === true) await auth.revokeRefreshTokens(uid);
    return { ok: true };
  }

  return { authOptions, authVerify, registerOptions, registerVerify, list, remove, deleteUserData: (uid) => store.deleteUserData(uid) };
}

// ---- Firestore store. Collections are server only (rules: deny all). `db` is an Admin SDK Firestore, `Timestamp` its Timestamp class. ----
function firestoreStore(db, Timestamp) {
  const usageRef = (id) => db.doc(`passkeyUsage/${id}`);
  const checkLimits = async (tx, limits) => {
    const snaps = await Promise.all(limits.map((l) => tx.get(usageRef(l.id))));
    const hit = limits.findIndex((l, i) => snaps[i].exists && (snaps[i].data()[l.field] || 0) >= l.max);
    return { hit, snaps };
  };
  const writeLimits = (tx, limits, snaps) => limits.forEach((l, i) => tx.set(usageRef(l.id), { [l.field]: (snaps[i].exists ? snaps[i].data()[l.field] || 0 : 0) + 1, expiresAt: Timestamp.fromMillis(l.expiresAt) }, { merge: true }));
  return {
    async getUser(uid) { const s = await db.doc(`users/${uid}`).get(); return s.exists ? s.data() : null; },
    async getCredential(h) { const s = await db.doc(`passkeys/${h}`).get(); return s.exists ? s.data() : null; },
    async listCredentials(uid) { const s = await db.collection('passkeys').where('uid', '==', uid).limit(LIMITS.maxPasskeys).get(); return s.docs.map((d) => ({ id: d.id, ...d.data() })); },
    async putCredential(h, doc) {
      return db.runTransaction(async (tx) => { const ref = db.doc(`passkeys/${h}`); if ((await tx.get(ref)).exists) return false; tx.set(ref, doc); return true; });
    },
    async updateCredential(h, patch) { await db.doc(`passkeys/${h}`).update(patch); },
    async deleteCredential(h) { await db.doc(`passkeys/${h}`).delete(); },
    async getHandle(uid) { const s = await db.doc(`passkeyUsers/${uid}`).get(); return s.exists ? s.data().handle : null; },
    async ensureHandle(uid, candidate) {
      return db.runTransaction(async (tx) => { const ref = db.doc(`passkeyUsers/${uid}`); const s = await tx.get(ref); if (s.exists) return s.data().handle; tx.set(ref, { handle: candidate, created: Date.now() }); return candidate; });
    },
    // One transaction: check every limit, then write the challenge and bump every counter. Returns { ok } or { ok: false, limit }.
    async createChallenge(id, doc, limits) {
      return db.runTransaction(async (tx) => {
        const { hit, snaps } = await checkLimits(tx, limits); if (hit >= 0) return { ok: false, limit: limits[hit].id };
        tx.set(db.doc(`passkeyChallenges/${id}`), { ...doc, expiresAt: Timestamp.fromMillis(doc.expiresAt) }); writeLimits(tx, limits, snaps); return { ok: true };
      });
    },
    async createChallengeless(limit) {
      return db.runTransaction(async (tx) => { const { hit, snaps } = await checkLimits(tx, [limit]); if (hit >= 0) return { ok: false, limit: limit.id }; writeLimits(tx, [limit], snaps); return { ok: true }; });
    },
    async consumeChallenge(id) {
      return db.runTransaction(async (tx) => { const ref = db.doc(`passkeyChallenges/${id}`); const s = await tx.get(ref); if (!s.exists) return null; tx.delete(ref); return s.data(); });
    },
    async count(id, field) { const s = await usageRef(id).get(); return s.exists ? s.data()[field] || 0 : 0; },
    async bump(id, field, expiresAt) {
      return db.runTransaction(async (tx) => { const s = await tx.get(usageRef(id)); const n = (s.exists ? s.data()[field] || 0 : 0) + 1; tx.set(usageRef(id), { [field]: n, expiresAt: Timestamp.fromMillis(expiresAt) }, { merge: true }); return n; });
    },
    async deleteUserData(uid) {
      const s = await db.collection('passkeys').where('uid', '==', uid).get();
      for (const d of s.docs) await d.ref.delete();
      await db.doc(`passkeyUsers/${uid}`).delete();
    },
  };
}

module.exports = { createPasskey, firestoreStore, clientIp, configUsable, GENERIC, OFF, LIMITS, sha };
