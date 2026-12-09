// R26 owner import (docs/sdlc/adr/0004-owner-import.md), first slice: publish by hand, notice email, removal, housekeeping.
// All database and network access is injected, so the rules run in unit tests without a project or a real email.
// Never logged: addresses, message bodies, tokens, provider errors. Logs hold post ids and short codes only.
'use strict';
const crypto = require('crypto');
const { OWNER_POSTS_PER_DAY } = require('./owner');

const DAY = 864e5;
const LIMITS = { emailsPerDay: 90, perAddressDays30: 3, resends: 3, skillsPerDay: 10, postDays: 30, pendingDays: 7, claimDays: 90, tokenDays: 90, keepDays: 365, heldDays: 10, reportsToHide: 3, batch: 500 };
const HOW = ['email', 'message', 'phone', 'in-person'];
const STATEMENT_VERSION = 'r26-v1';
const REMOVED = 'Removed post';
const FROM = 'SerioHire <posts@notify.seriohire.com>';
const REPLY_TO = 'support@seriohire.com';
const GENERIC_LINK = 'This link does not work.';
const heldId = (postId) => `unclaimed:${postId}`;
const isHeld = (v) => typeof v === 'string' && v.startsWith('unclaimed:');

// --- address rules (keep identical in public/js/import-rules.js) ---
const ADDRESS = /^[a-z0-9._%+-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
// One ASCII address, an allow pattern with exactly one "@" (N6). ASCII is checked before lower-casing, so look-alike letters never fold in.
function cleanAddress(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (t.length > 254 || !/^[\x21-\x7e]+$/.test(t)) return null;
  const s = t.toLowerCase();
  if (!ADDRESS.test(s)) return null;
  const local = s.split('@')[0];
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..') || !claimEmail(s).split('@')[0]) return null;
  return s;
}
// The one canonical form for claim, suppression and email limits.
function claimEmail(address) {
  let [local, domain] = String(address).trim().toLowerCase().split('@');
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.split('+')[0].replace(/\./g, '');
  return `${local}@${domain}`;
}
const TYPOS = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.con': 'outlook.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'rediffmai.com': 'rediffmail.com', 'icloud.con': 'icloud.com' };
function suggestAddress(address) {
  const [local, domain] = String(address).split('@');
  return Object.prototype.hasOwnProperty.call(TYPOS, domain) ? `${local}@${TYPOS[domain]}` : '';
}
// --- end address rules ---

const ready = (v, min) => typeof v === 'string' && v.length >= min && v !== 'unset-placeholder';
const hmac = (key, text) => crypto.createHmac('sha256', key).update(text);
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const emailHashOf = (key, address) => hmac(key, `email:${claimEmail(address)}`).digest('hex');
// The token is derived from a random nonce and the server key, so a retry after a timeout sends the identical body
// (the provider's idempotency key then stops a second delivery). Only the nonce and the token's hash are stored.
const tokenFor = (key, postId, nonce) => hmac(key, `remove:${postId}:${nonce}`).digest('base64url');
const parseRef = (ref) => { const m = typeof ref === 'string' && ref.length < 100 ? /^([A-Za-z0-9]{1,40})\.([A-Za-z0-9_-]{43})$/.exec(ref) : null; return m ? { id: m[1], token: m[2] } : null; };
const maskAddress = (a) => (a ? `${a[0]}***@${a.split('@')[1]}` : '');
const todayIST = (now) => new Date(now + 5.5 * 36e5).toISOString().slice(0, 10);

// Same length limits and screening as createJob and createTalent; a field that fails is refused, never replaced or cut.
function cleanFields(kind, d, { screenPost, cleanSkills }) {
  const text = (v, max, label, required = true) => {
    const s = typeof v === 'string' ? v.trim() : '';
    if (required && !s) return { error: `${label} is required.` };
    if (s.length > max) return { error: `${label} is limited to ${max} characters.` };
    if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(s)) return { error: `${label} has characters that are not allowed.` };
    return { s };
  };
  const spec = kind === 'job'
    ? [['ownerName', 60, 'Employer name'], ['title', 80, 'Job title'], ['location', 80, 'Location'], ['description', 280, 'Description', false]]
    : [['ownerName', 60, 'Name'], ['headline', 80, 'Role wanted'], ['location', 80, 'Location'], ['about', 280, 'About', false]];
  const f = {};
  for (const [key, max, label, required] of spec) { const r = text(d[key], max, label, required !== false); if (r.error) return { error: r.error }; f[key] = r.s; }
  if (kind === 'talent') { f.skills = cleanSkills(d.skills); if (!f.skills.length) return { error: 'Add at least one skill.' }; }
  const expected = d.expected === '' || d.expected == null ? 0 : Number(d.expected);
  if (!Number.isFinite(expected) || expected < 0 || expected > 1e10) return { error: 'Check the expected package.' };
  f.expected = expected;
  const bad = screenPost(f.ownerName) || screenPost(kind === 'job' ? `${f.title} ${f.location} ${f.description}` : `${f.headline} ${f.location} ${f.about} ${f.skills.join(' ')}`);
  return bad ? { error: bad } : { fields: f };
}

// Fixed subjects and bodies. Nothing from the post, an applicant or an inviter is ever inserted: the only value is our own link.
function liveNotice(kind, link) {
  const what = kind === 'job' ? 'job post' : 'skills post';
  return { subject: `A ${what} was added for you on SerioHire`, text: [
    `SerioHire added a ${what} for this email address, with your agreement.`, '',
    'To see the post, remove it, or stop these emails, open this link:', link, '',
    'The link works for 90 days. You do not need to sign in to use it.',
    `If you did not agree to this, use the link to remove the post, or write to ${REPLY_TO}.`, '', 'SerioHire'].join('\n') };
}

// One REST call to Resend (no SDK). definite = the provider certainly did not accept the message.
async function resendSend({ apiKey, to, subject, text, idempotencyKey, fetchImpl = fetch }) {
  let res;
  try {
    res = await fetchImpl('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject, text }) });
  } catch (e) { return { ok: false, code: e && e.name === 'TimeoutError' ? 'timeout' : 'network', definite: false }; }
  if (res.ok) return { ok: true };
  return { ok: false, code: `http_${res.status}`, definite: res.status >= 400 && res.status < 500 && res.status !== 409 };
}

function createImports({ db, FieldValue, HttpsError, deleteFile, screenPost, cleanSkills, countJob, afterLive = async () => {}, config, send, now = Date.now }) {
  const err = (message, code = 'failed-precondition') => new HttpsError(code, message);
  const impRef = (id) => db.doc(`imports/${id}`);
  const consentRef = (id) => db.doc(`importConsents/${id}`);
  const suppressRef = (hash) => db.doc(`emailSuppressions/${hash}`);
  const useRef = (hash) => db.doc(`emailAddressUse/${hash}`);
  const dayRef = (day) => db.doc(`importUsage/${day}`);
  const aiRef = (id) => db.doc(`importAiRecords/${id}`);
  const AI_GONE = 'The AI fill is no longer valid for this post. Fill it again or clear it.';
  const checkAiRecord = (snap, uid, kind, t) => { const r = snap.exists ? snap.data() : null; if (!r || r.ownerUid !== uid || r.kind !== kind || r.used === true || t - r.at > 24 * 36e5) throw err(AI_GONE, 'invalid-argument'); };
  const postRef = (kind, id) => db.doc(`${kind === 'job' ? 'jobs' : 'talent'}/${id}`);
  const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
  const validId = (id) => { if (typeof id !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(id)) throw err('Unknown post.', 'invalid-argument'); return id; };

  function switchedOn() {
    const c = config();
    if (c.enabled !== true) throw err('Import is switched off.');
    if (c.emailEnabled !== true) throw err('Email is switched off, so nothing can be published.');
    if (!ready(c.resendKey, 8) || !ready(c.hashKey, 32)) throw err('Email is not set up yet. See the runbook.');
    return c;
  }
  const allowed = (c, address) => c.anyone === true || String(c.owners || '').split(/[,\s;]+/).filter((e) => e.includes('@')).map(claimEmail).includes(claimEmail(address));
  const NOT_ALLOWED = 'On this site, email can go only to owner addresses.';

  // Email limits: 90 a day in total, and per address 1 a day and 3 in 30 days. Resends count (N5).
  function takeSlot(use, usage, t) {
    const times = ((use && use.times) || []).filter((x) => t - x < 30 * DAY);
    if (times.some((x) => t - x < DAY)) throw err('Only one notice a day can go to this address. Try tomorrow.', 'resource-exhausted');
    if (times.length >= LIMITS.perAddressDays30) throw err('This address already had 3 notices in 30 days.', 'resource-exhausted');
    if (((usage && usage.live) || 0) >= LIMITS.emailsPerDay) throw err('Today’s email limit is used up. Try tomorrow.', 'resource-exhausted');
    return { use: { times: [...times, t], last: t }, live: ((usage && usage.live) || 0) + 1 };
  }
  const newSend = (key, id, t) => {
    const nonce = crypto.randomBytes(24).toString('base64url');
    return { pending: { nonce, at: t, day: dayOf(t) }, token: { hash: sha256(tokenFor(key, id, nonce)), expires: t + LIMITS.tokenDays * DAY, scope: 'remove' } };
  };

  async function create(uid, d = {}) {
    const c = switchedOn();
    const kind = d.kind;
    if (kind !== 'job' && kind !== 'talent') throw err('Choose a post type.', 'invalid-argument');
    // Owner decision 2026-12-09: launch is job posts only. A skills post for a person needs its own switch, checked here so a changed client cannot bypass the screen.
    if (kind === 'talent' && c.peopleEnabled !== true) throw err('Posts for people are switched off. Only job posts can be added.');
    const email = cleanAddress(d.email);
    if (!email) throw err('Enter one email address, with no spaces or other characters.', 'invalid-argument');
    if (cleanAddress(d.emailAgain) !== email) throw err('The two email addresses do not match.', 'invalid-argument');
    const better = suggestAddress(email);
    if (better && d.typoOk !== true) throw err(`Check the address. Did you mean ${better}?`, 'invalid-argument');
    if (!allowed(c, email)) throw err(NOT_ALLOWED);
    const t = now();
    if (!HOW.includes(d.how)) throw err('Choose how they agreed.', 'invalid-argument');
    const on = typeof d.agreedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.agreedOn) && !Number.isNaN(Date.parse(d.agreedOn)) && new Date(d.agreedOn).toISOString().startsWith(d.agreedOn);
    if (!on || d.agreedOn > todayIST(t)) throw err('Enter the date they agreed. It cannot be in the future.', 'invalid-argument');
    if (d.agreedPublish !== true || d.agreedEmail !== true) throw err('Tick both boxes. Publish only with their agreement.', 'invalid-argument');
    const r = cleanFields(kind, d, { screenPost, cleanSkills });
    if (r.error) throw err(r.error, 'invalid-argument');
    const f = r.fields;
    // Added jobs count in the account's daily job limit (R17).
    if (kind === 'job') {
      const posted = (await db.collection('jobs').where('owner', '==', uid).where('created', '>', t - DAY).count().get()).data().count;
      if (posted >= OWNER_POSTS_PER_DAY) throw err(`Daily limit reached: ${OWNER_POSTS_PER_DAY} job posts per 24 hours.`, 'resource-exhausted');
    }

    // R26 part 2: aiUsed is derived from a server record (same owner and kind, within 24 h, used once), never from a browser flag.
    const aiId = d.aiRecordId == null || d.aiRecordId === '' ? '' : String(d.aiRecordId);
    if (aiId && !/^[A-Za-z0-9]{1,40}$/.test(aiId)) throw err(AI_GONE, 'invalid-argument');
    const ref = db.collection(kind === 'job' ? 'jobs' : 'talent').doc();
    const id = ref.id; const emailHash = emailHashOf(c.hashKey, email); const s = newSend(c.hashKey, id, t);
    const base = { owner: uid, addedByOwner: true, unclaimed: true, ownerFree: true, currency: 'INR', open: false, created: t, expires: t + LIMITS.postDays * DAY };
    const post = kind === 'job' ? { ...base, ...f, current: 0, jdPath: null, reporters: [] } : { ...base, ...f, laidOff: false };
    await db.runTransaction(async (tx) => {
      const [user, stop, use, usage, ai] = await Promise.all([tx.get(db.doc(`users/${uid}`)), tx.get(suppressRef(emailHash)), tx.get(useRef(emailHash)), tx.get(dayRef(dayOf(t))), aiId ? tx.get(aiRef(aiId)) : null]);
      if (!user.exists || user.data().blocked === true || user.data().deleted === true) throw err('Your account cannot publish.', 'permission-denied');
      if (stop.exists) throw err('That address asked us not to email it.');
      if (aiId) checkAiRecord(ai, uid, kind, t);
      const skills = (usage.data() && usage.data().skills) || 0;
      if (kind === 'talent' && skills >= LIMITS.skillsPerDay) throw err(`Daily limit reached: ${LIMITS.skillsPerDay} skills posts.`, 'resource-exhausted');
      const slot = takeSlot(use.data(), usage.data(), t);
      tx.set(ref, post);
      tx.set(impRef(id), { kind, status: 'pending', email, emailHash, tokens: [s.token], pendingSend: s.pending, createdBy: uid, created: t, claimEndsAt: t + LIMITS.claimDays * DAY,
        sends: 0, resends: 0, lastSentAt: 0, stopEmails: false, lastEmailError: '', endedAt: 0, nextCheck: t + LIMITS.pendingDays * DAY });
      // The consent record is written once; only endedAt is added later.
      tx.set(consentRef(id), { ownerUid: uid, kind, emailHash, fieldsHash: sha256(JSON.stringify(f, Object.keys(f).sort())), agreedPublish: true, agreedEmail: true, agreedAi: !!aiId,
        how: d.how, agreedOn: d.agreedOn, statementVersion: STATEMENT_VERSION, recordedAt: t });
      if (aiId) tx.update(aiRef(aiId), { used: true, postId: id }); // R26 part 2: an AI record is used once
      tx.set(useRef(emailHash), slot.use);
      tx.set(dayRef(dayOf(t)), { live: slot.live, skills: kind === 'talent' ? skills + 1 : skills, at: t });
    });
    return { id, ...(await transmit(id)) };
  }

  // Sends the reserved notice, then records the result. Only an accepted send can open a pending post.
  async function transmit(id) {
    const c = config();
    const imp = (await impRef(id).get()).data();
    if (!imp || !imp.pendingSend || !imp.email) return { sent: false, live: !!imp && imp.status === 'unclaimed' };
    const { nonce } = imp.pendingSend;
    const msg = liveNotice(imp.kind, `${c.siteUrl}/#/remove/${id}.${tokenFor(c.hashKey, id, nonce)}`);
    const r = await send({ apiKey: c.resendKey, to: imp.email, ...msg, idempotencyKey: `import/${id}/${nonce}` });
    if (!r.ok) {
      console.warn('import email not sent', id, r.code);
      await failed(id, nonce, r);
      return { sent: false, live: imp.status === 'unclaimed' };
    }
    const done = await accept(id, nonce);
    if (done.opened && imp.kind === 'job') await afterLive(postRef('job', id));
    return { sent: true, live: done.live };
  }

  // N1: this is the only place that sets open: true, and only while the import is still pending, in the same transaction.
  async function accept(id, nonce) {
    return db.runTransaction(async (tx) => {
      const imp = (await tx.get(impRef(id))).data();
      if (!imp || !imp.pendingSend || imp.pendingSend.nonce !== nonce) return { opened: false, live: !!imp && imp.status === 'unclaimed' };
      const [stop, post] = await Promise.all([tx.get(suppressRef(imp.emailHash)), tx.get(postRef(imp.kind, id))]);
      const t = now();
      const open = imp.status === 'pending' && !stop.exists && !imp.stopEmails && post.exists && (post.data().reporters || []).length < LIMITS.reportsToHide;
      tx.update(impRef(id), { sends: imp.sends + 1, lastSentAt: t, pendingSend: null, lastEmailError: '', ...(open ? { status: 'unclaimed', claimEndsAt: t + LIMITS.claimDays * DAY, nextCheck: t + DAY } : {}) });
      if (open) {
        tx.update(postRef(imp.kind, id), { open: true, created: t, expires: t + LIMITS.postDays * DAY });
        if (imp.kind === 'job') countJob(tx); // R23: counted once, when it goes live
      }
      return { opened: open, live: open || imp.status === 'unclaimed' };
    });
  }

  // A refused message gives its slot back. After a timeout or server error the slot and nonce stay, so a retry cannot deliver twice.
  async function failed(id, nonce, r) {
    await db.runTransaction(async (tx) => {
      const imp = (await tx.get(impRef(id))).data();
      if (!imp || !imp.pendingSend || imp.pendingSend.nonce !== nonce) return;
      if (!r.definite) { tx.update(impRef(id), { lastEmailError: r.code }); return; }
      const [use, usage] = await Promise.all([tx.get(useRef(imp.emailHash)), tx.get(dayRef(imp.pendingSend.day))]);
      tx.update(impRef(id), { lastEmailError: r.code, pendingSend: null });
      const times = ((use.data() && use.data().times) || []).filter((x) => x !== imp.pendingSend.at);
      tx.set(useRef(imp.emailHash), { times, last: times.length ? Math.max(...times) : 0 });
      if (usage.exists) tx.update(dayRef(imp.pendingSend.day), { live: Math.max(0, (usage.data().live || 0) - 1) });
    });
  }

  async function resend(id) {
    validId(id);
    const c = switchedOn();
    await db.runTransaction(async (tx) => {
      const imp = (await tx.get(impRef(id))).data();
      if (!imp || (imp.status !== 'pending' && imp.status !== 'unclaimed') || !imp.email) throw err('This post cannot be emailed again.');
      if (!allowed(c, imp.email)) throw err(NOT_ALLOWED);
      const stop = await tx.get(suppressRef(imp.emailHash));
      if (stop.exists || imp.stopEmails) throw err('That address asked us not to email it.');
      if (imp.resends >= LIMITS.resends) throw err(`This post was already sent again ${LIMITS.resends} times.`, 'resource-exhausted');
      const t = now();
      // A recent unfinished send is retried as it was (same idempotency key; the provider keeps keys for 24 hours).
      if (imp.pendingSend && t - imp.pendingSend.at < 23 * 36e5) { tx.update(impRef(id), { resends: imp.resends + 1 }); return; }
      const [use, usage] = await Promise.all([tx.get(useRef(imp.emailHash)), tx.get(dayRef(dayOf(t)))]);
      const slot = takeSlot(use.data(), usage.data(), t); const s = newSend(c.hashKey, id, t);
      tx.update(impRef(id), { resends: imp.resends + 1, pendingSend: s.pending, tokens: [...(imp.tokens || []).filter((k) => k.expires > t), s.token] });
      tx.set(useRef(imp.emailHash), slot.use);
      tx.set(dayRef(dayOf(t)), { live: slot.live, skills: (usage.data() && usage.data().skills) || 0, at: t });
    });
    return transmit(id);
  }

  // Removal is "removing" then "removed": safe to run again, finished by the daily task if interrupted, never touches a claimed post.
  async function remove(id, { suppress = false, reason = 'removed' } = {}) {
    const kind = await db.runTransaction(async (tx) => {
      const imp = (await tx.get(impRef(id))).data();
      if (!imp) throw err('Unknown post.', 'not-found');
      if (imp.status === 'claimed') throw err('This post has been taken over and cannot be removed here.');
      const post = imp.status === 'removed' ? null : await tx.get(postRef(imp.kind, id));
      const t = now();
      if (suppress) tx.set(suppressRef(imp.emailHash), { at: t, reason });
      if (imp.status === 'removed') return null;
      tx.update(impRef(id), { status: 'removing', pendingSend: null, nextCheck: t });
      if (post.exists) tx.update(postRef(imp.kind, id), { open: false }); // closed in the same transaction, so nobody can apply or invite now
      return imp.kind;
    });
    if (kind) await finishRemoval(id, kind);
    return { ok: true };
  }

  // A held application: credit back once if it was paid, resume and note deleted. The bare record stays.
  async function dropHeldApplication(docRef) {
    const path = await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef); if (!snap.exists) return null;
      const a = snap.data();
      if (!isHeld(a.jobOwner)) { tx.update(docRef, { jobTitle: REMOVED }); return null; }
      const ledger = db.doc(`ledger/unclaimed_${snap.id}`); const userRef = db.doc(`users/${a.applicant}`);
      const [row, user] = await Promise.all([tx.get(ledger), tx.get(userRef)]);
      const pay = a.free !== true && a.refunded !== true && !row.exists && user.exists && user.data().deleted !== true;
      if (pay) {
        tx.update(userRef, { credits: FieldValue.increment(1) });
        tx.set(ledger, { uid: a.applicant, delta: 1, reason: 'unclaimed-job-refund', at: now() });
      }
      // Marked expired before the file is deleted (N3), so a claim can never receive it.
      tx.update(docRef, { jobTitle: REMOVED, note: '', expired: true, refundDueAt: null, ...(pay ? { refunded: true } : {}) });
      return a.resumePath || null;
    });
    if (path) { await deleteFile(path); await docRef.update({ resumePath: null }); } // a failed delete throws and is retried
  }

  async function finishRemoval(id, kind) {
    const ref = postRef(kind, id);
    if (kind === 'job') {
      const post = (await ref.get()).data();
      if (post) {
        if (post.jdPath) await deleteFile(post.jdPath);
        await ref.update({ open: false, title: REMOVED, location: '', ownerName: '', description: '', expected: 0, current: 0, jdPath: null, embedding: FieldValue.delete(), closedAt: post.closedAt || now() });
      }
      const apps = await db.collection('applications').where('jobId', '==', id).get();
      for (const d of apps.docs) await dropHeldApplication(d.ref);
    } else {
      const invites = await db.collection('invites').where('talentId', '==', id).get();
      for (const d of invites.docs) await d.ref.delete();
      await ref.delete();
    }
    await db.runTransaction(async (tx) => {
      const [imp, consent] = await Promise.all([tx.get(impRef(id)), tx.get(consentRef(id))]);
      if (!imp.exists || imp.data().status !== 'removing') return;
      const t = now(); const ended = imp.data().endedAt || t;
      tx.update(impRef(id), { status: 'removed', email: FieldValue.delete(), endedAt: ended, nextCheck: ended + LIMITS.keepDays * DAY });
      if (consent.exists && !consent.data().endedAt) tx.update(consentRef(id), { endedAt: ended });
    });
  }

  async function list() {
    const snap = await db.collection('imports').orderBy('created', 'desc').limit(100).get();
    const rows = await Promise.all(snap.docs.map(async (d) => {
      const i = d.data(); const p = (await postRef(i.kind, d.id).get()).data();
      const gone = i.status === 'removed' || i.status === 'removing';
      return { id: d.id, kind: i.kind, status: i.status, title: gone || !p ? REMOVED : (p.title || p.headline), name: gone || !p ? '' : p.ownerName, email: maskAddress(i.email),
        created: i.created, live: !!p && p.open === true && p.expires > now(), error: i.lastEmailError || '', stopped: i.stopEmails === true,
        canResend: (i.status === 'pending' || i.status === 'unclaimed') && !i.stopEmails && !!i.email && i.resends < LIMITS.resends };
    }));
    return { imports: rows.sort((a, b) => b.created - a.created) };
  }

  const revoke = (id, { suppress = false } = {}) => remove(validId(id), { suppress, reason: 'asked' });
  const bounced = (id) => remove(validId(id), { suppress: true, reason: 'bounced' });

  // Remove link. Shape checked before any read, hashes compared in constant time, one generic error.
  async function byLink(ref) {
    const bad = () => err(GENERIC_LINK, 'not-found');
    const p = parseRef(ref); if (!p) throw bad();
    const imp = (await impRef(p.id).get()).data(); if (!imp) throw bad();
    const want = Buffer.from(sha256(p.token));
    let hit = null;
    for (const k of imp.tokens || []) { const have = Buffer.from(String(k.hash)); if (have.length === want.length && crypto.timingSafeEqual(have, want)) hit = k; }
    if (!hit || !(hit.expires > now())) throw bad();
    return { id: p.id, imp, token: hit };
  }
  async function preview(ref) {
    const { id, imp } = await byLink(ref);
    const status = imp.status === 'removing' ? 'removed' : imp.status;
    const base = { status, kind: imp.kind, stopped: imp.stopEmails === true };
    if (status !== 'pending' && status !== 'unclaimed') return base;
    const p = (await postRef(imp.kind, id).get()).data();
    if (!p) return { ...base, status: 'removed' };
    return { ...base, post: { name: p.ownerName, title: p.title || p.headline, location: p.location, text: p.description || p.about || '', skills: p.skills || [], expected: p.expected || 0, currency: p.currency || 'INR' } };
  }
  async function removeByLink(ref) {
    const { id, imp, token } = await byLink(ref);
    if (token.scope !== 'remove' || imp.status === 'claimed') throw err('This post has been taken over. You can only stop the emails.');
    return remove(id, { suppress: true, reason: 'link' });
  }
  async function stopByLink(ref) {
    const { id, imp } = await byLink(ref);
    await db.runTransaction(async (tx) => {
      tx.set(suppressRef(imp.emailHash), { at: now(), reason: 'stop' });
      tx.update(impRef(id), { stopEmails: true });
    });
    return { ok: true };
  }

  // Deleting the account that added posts removes its pending and unclaimed imports first, so nothing is stranded.
  async function removeAllFor(uid) {
    const snap = await db.collection('imports').where('createdBy', '==', uid).get();
    let n = 0;
    for (const d of snap.docs) if (['pending', 'unclaimed', 'removing'].includes(d.data().status)) { await remove(d.id); n++; }
    return n;
  }

  async function tend(d) {
    const id = d.id; const i = d.data(); const t = now();
    if (i.status === 'removing') return finishRemoval(id, i.kind);
    if (i.status === 'pending') {
      if (t - i.created >= LIMITS.pendingDays * DAY) return remove(id);
      return d.ref.update({ nextCheck: i.created + LIMITS.pendingDays * DAY });
    }
    if (i.endedAt && t - i.endedAt >= LIMITS.keepDays * DAY) {
      await consentRef(id).delete(); await d.ref.delete(); return null;
    }
    const post = (await postRef(i.kind, id).get()).data();
    let ended = i.endedAt || 0;
    if (!ended && (!post || post.open !== true || post.expires < t)) ended = Math.min(t, (post && (post.closedAt || post.expires)) || t);
    const patch = {};
    if (ended && !i.endedAt) {
      patch.endedAt = ended;
      if ((await consentRef(id).get()).exists) await consentRef(id).update({ endedAt: ended });
    }
    const windowOver = t >= i.claimEndsAt;
    if (windowOver) {
      if (i.email) patch.email = FieldValue.delete();
      const invites = await db.collection('invites').where('talentOwner', '==', heldId(id)).get();
      for (const x of invites.docs) await x.ref.delete();
    }
    patch.nextCheck = ended && windowOver ? ended + LIMITS.keepDays * DAY : t + DAY;
    return d.ref.update(patch);
  }
  // Daily, inside cleanOrphanFiles. Works whatever the switches say. Needs no secret.
  async function housekeeping() {
    const t = now(); let done = 0, failures = 0;
    const due = await db.collection('imports').where('nextCheck', '<', t + 1).orderBy('nextCheck').limit(LIMITS.batch).get();
    for (const d of due.docs) { try { await tend(d); done++; } catch (e) { failures++; console.error('IMPORT HOUSEKEEPING FAILED', d.id); } }
    for (const [col, field, age] of [['emailAddressUse', 'last', 30], ['importUsage', 'at', 7]]) {
      const old = await db.collection(col).where(field, '<', t - age * DAY).limit(LIMITS.batch).get();
      for (const d of old.docs) await d.ref.delete();
    }
    return { done, failures };
  }

  return { create, resend, list, revoke, bounced, preview, removeByLink, stopByLink, removeAllFor, housekeeping };
}

module.exports = { createImports, resendSend, liveNotice, cleanAddress, claimEmail, suggestAddress, cleanFields, parseRef, tokenFor, emailHashOf, maskAddress, todayIST, ready, heldId, isHeld,
  LIMITS, HOW, STATEMENT_VERSION, REMOVED, FROM, REPLY_TO };
