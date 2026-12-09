// R28 updates (docs/sdlc/adr/0006-updates.md): "new" counts and at most one grouped email a day.
// All database and network access is injected, so the rules run in unit tests without a project or a real email.
// Never logged: addresses, bodies, tokens or provider errors. Logs hold counts and short codes only.
'use strict';
const crypto = require('crypto');
const { emailHashOf, claimEmail, ready, todayIST, isHeld, REPLY_TO } = require('./imports');
const mailcap = require('./mailcap');

const DAY = 864e5;
const KINDS = ['jobs', 'invites', 'status'];
const FROM = 'SerioHire <updates@notify.seriohire.com>';
const SUBJECT = 'You have updates on SerioHire';
const LINES = { jobs: 'New applications on your jobs', invites: 'New invitations to apply', status: 'Status changes on your applications' };
const LIMITS = { batch: 500, staleDays: 3, gapMs: 600 };
const GENERIC_LINK = 'This link does not work.';

// Called inside the transaction of the action itself, with no reads. `to` is the id stored on the record: a held (unclaimed)
// post has no account behind it, so the account that added it is never counted or emailed.
// Status changes are kept per application, so one application changed several times still counts once.
function record(tx, { db, inc, queue, now = Date.now() }, { to, kind, actor, id }) {
  if (!to || to === actor || isHeld(to)) return;
  tx.set(db.doc(`notices/${to}`), { [kind]: kind === 'status' ? { [id]: true } : inc(1) }, { merge: true });
  if (queue) tx.set(db.doc(`emailQueue/${to}`), { [kind]: true, at: now }, { merge: true });
}
const unseen = (notice, kind) => (kind === 'status' ? Object.keys((notice && notice.status) || {}).length : Number(notice && notice[kind]) || 0);

// The stop link: derived from the account id and the server key, so nothing secret is stored and it keeps working.
const stopToken = (key, uid) => crypto.createHmac('sha256', key).update(`updates-stop:${uid}`).digest('base64url');
const parseRef = (ref) => { const m = typeof ref === 'string' && ref.length < 200 ? /^([A-Za-z0-9_-]{1,128})\.([A-Za-z0-9_-]{43})$/.exec(ref) : null; return m ? { uid: m[1], token: m[2] } : null; };

// Fixed subject and lines. Nothing a member wrote, no name and no job title: the only values are our own links.
function digest(kinds, siteUrl, ref) {
  return { subject: SUBJECT, text: [
    'There is something new for you:', '',
    ...KINDS.filter((k) => kinds.includes(k)).map((k) => `- ${LINES[k]}`), '',
    'To see it, open SerioHire and sign in:', `${siteUrl}/`, '',
    'We send at most one of these emails a day. To stop them, open this link (no sign-in needed):', `${siteUrl}/#/stop-email/${ref}`, '',
    `Questions: ${REPLY_TO}`, '', 'SerioHire'].join('\n') };
}

function createUpdates({ db, FieldValue, HttpsError, config, send, getUser, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const queueRef = (uid) => db.doc(`emailQueue/${uid}`);
  const done = (ref) => ref.update({ at: FieldValue.delete(), jobs: false, invites: false, status: false });
  const switchedOn = (c) => c.enabled === true && ready(c.resendKey, 8) && ready(c.hashKey, 32);

  // Who may be emailed right now, or null. Reads: user, notice, suppression (plus one free Auth lookup).
  async function recipient(c, uid, q, t) {
    if (t - q.at > LIMITS.staleDays * DAY) return null;
    const user = (await db.doc(`users/${uid}`).get()).data();
    if (!user || user.deleted === true || user.blocked === true || user.emailOff === true) return null;
    const notice = (await db.doc(`notices/${uid}`).get()).data();
    if (!KINDS.some((k) => q[k] === true && unseen(notice, k) > 0)) return null; // already opened on the site
    let account;
    try { account = await getUser(uid); } catch (e) { if (e && e.code === 'auth/user-not-found') return null; throw e; }
    if (!account || !account.email || account.emailVerified !== true || account.disabled === true) return null;
    const owners = String(c.owners || '').split(/[,\s;]+/).filter((e) => e.includes('@')).map(claimEmail);
    if (c.anyone !== true && !owners.includes(claimEmail(account.email))) return null;
    if ((await db.doc(`emailSuppressions/${emailHashOf(c.hashKey, account.email)}`).get()).exists) return null; // R26: that address said stop
    return { email: account.email, notice };
  }

  // Marks the day and takes the budget slot before anything is sent, so a second run on the same day sends nothing.
  function reserve(uid, notice, t) {
    return db.runTransaction(async (tx) => {
      const [qs, budget] = await Promise.all([tx.get(queueRef(uid)), tx.get(db.doc(mailcap.BUDGET))]);
      const q = qs.data();
      if (!q || !q.at || q.sentDay === todayIST(t)) return { skip: true };
      const kinds = KINDS.filter((k) => q[k] === true && unseen(notice, k) > 0);
      if (!kinds.length) return { skip: true };
      const next = mailcap.reserve(budget.data(), t, 'updates');
      if (!next) return { full: true };
      tx.set(db.doc(mailcap.BUDGET), next);
      tx.set(queueRef(uid), { sentDay: todayIST(t) });
      return { kinds, at: q.at };
    });
  }

  // Once a day. Does nothing, and reads nothing, while the switch is off or a secret is missing.
  async function run() {
    const c = config();
    const out = { sent: 0, failed: 0, dropped: 0 };
    if (!switchedOn(c)) return out;
    const due = await db.collection('emailQueue').where('at', '>', 0).orderBy('at').limit(LIMITS.batch).get();
    for (const d of due.docs) {
      const uid = d.id; const q = d.data(); const t = now();
      if (q.sentDay === todayIST(t)) continue;
      try {
        const who = await recipient(c, uid, q, t);
        if (!who) { await done(d.ref); out.dropped++; continue; }
        const slot = await reserve(uid, who.notice, t);
        if (slot.full) break; // the rest wait for tomorrow
        if (slot.skip) continue;
        const msg = digest(slot.kinds, c.siteUrl, `${uid}.${stopToken(c.hashKey, uid)}`);
        const r = await send({ apiKey: c.resendKey, to: who.email, from: FROM, ...msg, idempotencyKey: `updates/${uid}/${todayIST(t)}` });
        if (r.ok) out.sent++;
        else {
          out.failed++; console.warn('update email not sent', r.code);
          // Certainly not accepted: try again tomorrow. After a timeout it may have arrived, so it is not repeated.
          if (r.definite) await queueRef(uid).set({ ...Object.fromEntries(slot.kinds.map((k) => [k, true])), at: slot.at }, { merge: true });
          if (r.code === 'http_429') break;
        }
        await sleep(LIMITS.gapMs); // stays under the provider's request rate
      } catch (e) { out.failed++; console.error('UPDATE EMAIL FAILED'); }
    }
    return out;
  }

  // No sign-in: the token is the proof. Works whatever the switches say. Only ever turns emails off.
  async function stopByLink(ref) {
    const bad = () => new HttpsError('not-found', GENERIC_LINK);
    const p = parseRef(ref); const key = config().hashKey;
    if (!p || !ready(key, 32)) throw bad();
    const want = Buffer.from(stopToken(key, p.uid)); const have = Buffer.from(p.token);
    if (want.length !== have.length || !crypto.timingSafeEqual(want, have)) throw bad();
    const userRef = db.doc(`users/${p.uid}`);
    if ((await userRef.get()).exists) await userRef.update({ emailOff: true });
    return { ok: true };
  }

  return { run, stopByLink };
}

module.exports = { createUpdates, record, digest, stopToken, parseRef, unseen, KINDS, FROM, SUBJECT, LINES, LIMITS };
