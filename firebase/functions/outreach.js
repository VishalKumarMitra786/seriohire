'use strict';
// R22 automated employer outreach (ADR 0007). Logic only; index.js wires the schedule and the owner-only callables.
// Refuses by default: four independent switches (env flag, approved template hash, paused flag, code cap).
// Delivery is at-most-once: a slot and a claim are taken before the send, and an unknown outcome is never resent.
// Addresses live only in Firestore and the mailbox. Nothing here logs an address, a company, a message id or an error text.
const imports = require('./imports');
const cap = require('./outreachcap');
const tpl = require('./outreach-templates');

const DAY = 864e5;
const LIMITS = {
  dailyDefault: 10, hardDaily: cap.CAPS.day, batchMax: 20, batchGapDays: 7, staleMs: 36e5, maxAttempts: 3, gapMs: 5000,
  keepDays: 90, scrubBatch: 200, spikeWindow: 20, spikeBounces: 3, failedRunsToPause: 2,
};
const STATE = 'outreachState/main';
const FREE_MAIL = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.in', 'ymail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'aol.com',
  'icloud.com', 'me.com', 'rediffmail.com', 'proton.me', 'protonmail.com', 'zoho.com', 'gmx.com', 'mail.com', 'yandex.com']);
// Public business role addresses only; anything that looks like a person's name is refused.
const ROLE_LOCALS = new Set(['info', 'hr', 'careers', 'career', 'jobs', 'contact', 'hello', 'recruitment', 'recruit', 'recruiter', 'admin', 'support', 'office', 'enquiry', 'enquiries', 'talent', 'hiring']);
const POLICY_BLOCK = /policy|blocked|block list|blocklist|spam|reputation|rate limit|too many|suspicious/i;
const MAX_COMPANY = 100;
const RECIPIENT_FULL = /over quota|mailbox (is )?full|mailbox quota|quota exceeded|insufficient storage/i; // the recipient's mailbox, not our limit: a soft failure for that contact
const QUOTA = /5\.4\.5|daily (user )?sending (quota|limit)/i; // Google's own limit on us: nothing to do with the recipient

const sha = (t) => require('crypto').createHash('sha256').update(t).digest('hex');
const ist = (t) => new Date(t + 5.5 * 36e5);
const isWeekdayIST = (t) => { const d = ist(t).getUTCDay(); return d >= 1 && d <= 5; };
const placeholder = (v, min) => typeof v === 'string' && v.length >= min && v !== 'unset-placeholder';
const short = (hash) => String(hash).slice(0, 8); // the only contact reference that may reach a log

// Company text goes into a plain-text body and nowhere else: no control characters (so no header injection), no line breaks, bounded.
function cleanCompany(v) {
  if (typeof v !== 'string') return null;
  if (/[\x00-\x1f\x7f\u2028\u2029]/.test(v)) return null;
  const s = v.replace(/\s+/g, ' ').trim();
  return s.length >= 1 && s.length <= MAX_COMPANY ? s : null;
}

function roleAddress(address) {
  const [local, domain] = String(address).split('@');
  if (!ROLE_LOCALS.has(local)) return 'role';
  if (FREE_MAIL.has(domain)) return 'freemail';
  return '';
}

// The full plain-text message for one contact. The company is the only substitution and is cleaned before it gets here.
// The recipient is one plain address that passes cleanAddress unchanged: never a list, never empty, never anything with a quote, space, comma, angle bracket, semicolon or line break.
function recipientOf(address) {
  const a = typeof address === 'string' ? imports.cleanAddress(address) : null;
  return a && a === address ? a : null;
}
function buildMessage(contactCompany, mailbox, to, t = tpl.TEMPLATE) {
  const rcpt = recipientOf(to);
  if (!rcpt) throw new Error('no valid recipient');
  const company = cleanCompany(contactCompany) || 'there';
  const text = `${t.body.replace(/\{\{company\}\}/g, () => company)}\n\n${t.optOut}\n`;
  return {
    from: { name: t.senderName, address: mailbox }, replyTo: mailbox, to: rcpt, subject: t.subject, text,
    headers: { 'List-Unsubscribe': `<mailto:${mailbox}?subject=unsubscribe>` }, disableFileAccess: true, disableUrlAccess: true,
  };
}

// deps: { db, HttpsError, config(), makeTransport(cfg), sleep(ms), now() }
function createOutreach(deps) {
  const { db, HttpsError } = deps;
  const now = deps.now || (() => Date.now());
  const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const stateRef = () => db.doc(STATE);
  const capRef = () => db.doc(cap.BUDGET);
  const contactRef = (h) => db.doc(`outreachContacts/${h}`);
  const stopRef = (h) => db.doc(`emailSuppressions/${h}`);
  const hashKeyOrThrow = () => {
    const k = deps.config().hashKey;
    if (!imports.ready(k, 32)) throw new HttpsError('failed-precondition', 'Outreach is not set up: the hash key is missing.');
    return k;
  };
  const addr = (v) => { const a = imports.cleanAddress(v); if (!a) throw new HttpsError('invalid-argument', 'That is not a valid email address.'); return a; };

  // ---- owner callables (index.js has already checked the owner) ----
  async function importBatch(data) {
    const rows = data && data.rows;
    if (!Array.isArray(rows) || rows.length < 1) throw new HttpsError('invalid-argument', 'Send a list of rows.');
    if (rows.length > LIMITS.batchMax) throw new HttpsError('invalid-argument', `At most ${LIMITS.batchMax} companies in a batch.`);
    const key = hashKeyOrThrow();
    const counts = { received: rows.length, accepted: 0, invalid: 0, notRole: 0, freeMail: 0, company: 0, duplicate: 0, suppressed: 0 };
    const t = now();
    const candidates = []; const seen = new Set();
    for (const r of rows) {
      const email = imports.cleanAddress(r && r.email);
      if (!email) { counts.invalid++; continue; }
      const company = cleanCompany(r.company);
      if (!company) { counts.company++; continue; }
      const why = roleAddress(email);
      if (why === 'freemail') { counts.freeMail++; continue; }
      if (why === 'role') { counts.notRole++; continue; }
      const hash = imports.emailHashOf(key, email);
      if (seen.has(hash)) { counts.duplicate++; continue; }
      seen.add(hash);
      const [c, s] = await Promise.all([contactRef(hash).get(), stopRef(hash).get()]);
      if (c.exists) { counts.duplicate++; continue; }
      if (s.exists) { counts.suppressed++; continue; }
      candidates.push({ hash, email, company });
    }
    if (!candidates.length) return counts;
    const batchRef = db.collection('outreachBatches').doc();
    // One batch a week: take the week first, inside a transaction, so two calls cannot both pass.
    await db.runTransaction(async (tx) => {
      const s = await tx.get(stateRef());
      const last = s.exists ? s.data().lastBatchAt : 0;
      if (typeof last === 'number' && t - last < LIMITS.batchGapDays * DAY) throw new HttpsError('failed-precondition', 'Only one batch a week. Try again later.');
      tx.set(stateRef(), { lastBatchAt: t }, { merge: true });
      tx.set(batchRef, { created: t, size: candidates.length, status: 'queued' });
    });
    for (const c of candidates) {
      const made = await db.runTransaction(async (tx) => {
        const [cs, ss] = await Promise.all([tx.get(contactRef(c.hash)), tx.get(stopRef(c.hash))]);
        if (cs.exists || ss.exists) return false;
        tx.set(contactRef(c.hash), { email: c.email, company: c.company, batchId: batchRef.id, templateId: tpl.TEMPLATE.id, status: 'queued', attempts: 0, created: t });
        return true;
      });
      if (made) counts.accepted++; else counts.duplicate++;
    }
    return counts;
  }

  // Opt-outs, bounces and complaints: suppression first (it wins every race), then the contact, then the pause rules.
  async function mark(data, kind) {
    const key = hashKeyOrThrow();
    const hash = imports.emailHashOf(key, addr(data && data.email));
    const t = now();
    const status = kind === 'bounce' ? 'bounced' : 'optout';
    const found = await db.runTransaction(async (tx) => {
      const [cs, st] = await Promise.all([tx.get(contactRef(hash)), tx.get(stateRef())]);
      tx.set(stopRef(hash), { at: t, reason: kind });
      if (cs.exists) tx.update(contactRef(hash), { status, markedAt: t, reason: kind });
      const s = st.exists ? st.data() : {};
      const patch = {};
      if (kind === 'bounce') {
        const recent = [...(Array.isArray(s.recent) ? s.recent : []), 'bounce'].slice(-LIMITS.spikeWindow);
        patch.recent = recent;
        if (recent.filter((x) => x === 'bounce').length >= LIMITS.spikeBounces && s.paused !== true) Object.assign(patch, { paused: true, pausedReason: 'bounce spike', pausedAt: t });
      }
      if (kind === 'complaint' && s.paused !== true) Object.assign(patch, { paused: true, pausedReason: 'complaint', pausedAt: t });
      if (Object.keys(patch).length) tx.set(stateRef(), patch, { merge: true });
      return cs.exists;
    });
    return { ok: true, found };
  }
  const markOptOut = (d) => mark(d, 'optout');
  const markBounce = (d) => mark(d, 'bounce');
  const markComplaint = (d) => mark(d, 'complaint');

  async function setApproval(data) {
    const h = data && data.templatesHash;
    if (typeof h !== 'string' || !/^[0-9a-f]{64}$/.test(h)) throw new HttpsError('invalid-argument', 'Send the 64-character templates hash.');
    if (h !== tpl.templatesHash()) throw new HttpsError('failed-precondition', 'That is not the hash of the templates in this deploy.');
    await stateRef().set({ approvedTemplatesHash: h, approvedAt: now() }, { merge: true });
    return { ok: true };
  }
  async function setPaused(data) {
    const p = data && data.paused;
    if (typeof p !== 'boolean') throw new HttpsError('invalid-argument', 'Send paused as true or false.');
    // Unpausing starts a fresh spike window and failure count: the owner has checked the mailbox.
    await stateRef().set(p ? { paused: true, pausedReason: 'owner', pausedAt: now() } : { paused: false, pausedReason: '', recent: [], failedRuns: 0 }, { merge: true });
    return { ok: true };
  }

  // Counts only, for the owner and the weekly report. Never an address, a company or a message id.
  async function status() {
    const [s, snap] = await Promise.all([stateRef().get(), db.collection('outreachContacts').get()]);
    const d = s.exists ? s.data() : {};
    const by = {};
    snap.forEach((x) => { const k = x.data().status || 'unknown'; by[k] = (by[k] || 0) + 1; });
    return { templatesHash: tpl.templatesHash(), templateId: tpl.TEMPLATE.id, approved: !!d.approvedTemplatesHash && d.approvedTemplatesHash === tpl.templatesHash(), paused: d.paused === true, pausedReason: d.pausedReason || '',
      dailyCap: Math.min(LIMITS.hardDaily, Number.isInteger(d.dailyCap) && d.dailyCap > 0 ? d.dailyCap : LIMITS.dailyDefault), counts: by, lastRun: d.lastRun || null };
  }

  // ---- the scheduled sender ----
  async function pause(reason, extra = {}) { await stateRef().set({ paused: true, pausedReason: reason, pausedAt: now(), ...extra }, { merge: true }); } // pause only; this code never unpauses or approves
  async function outcome(kind) { // records one send result; pauses on a spike
    return db.runTransaction(async (tx) => {
      const st = await tx.get(stateRef()); const s = st.data() || {};
      const recent = [...(Array.isArray(s.recent) ? s.recent : []), kind].slice(-LIMITS.spikeWindow);
      const spike = recent.filter((x) => x === 'bounce').length >= LIMITS.spikeBounces;
      tx.set(stateRef(), spike && s.paused !== true ? { recent, paused: true, pausedReason: 'bounce spike', pausedAt: now() } : { recent }, { merge: true });
      return spike;
    });
  }

  async function sweepStale(t) {
    const snap = await db.collection('outreachContacts').where('status', '==', 'sending').get();
    let n = 0;
    for (const d of snap.docs) {
      const ok = await db.runTransaction(async (tx) => {
        const c = await tx.get(d.ref); const v = c.data();
        if (!c.exists || v.status !== 'sending' || !(t - v.claimedAt > LIMITS.staleMs)) return false;
        tx.update(d.ref, { status: 'unknown' }); return true; // never resent: a lost send is acceptable, a double send is not
      });
      if (ok) n++;
    }
    return n;
  }

  async function claim(hash, dailyLimit) {
    return db.runTransaction(async (tx) => {
      const [cs, ss, bs, st] = await Promise.all([tx.get(contactRef(hash)), tx.get(stopRef(hash)), tx.get(capRef()), tx.get(stateRef())]);
      if (!cs.exists || cs.data().status !== 'queued') return { skip: true };
      if ((st.data() || {}).paused === true) return { stop: 'paused' };
      if (ss.exists) { tx.update(contactRef(hash), { status: (ss.data().reason === 'bounce') ? 'bounced' : 'optout' }); return { skip: true }; } // opt-out wins every race
      const next = cap.reserve(bs.exists ? bs.data() : null, now(), dailyLimit);
      if (!next) return { stop: 'cap' };
      tx.set(capRef(), next);
      tx.update(contactRef(hash), { status: 'sending', claimedAt: now() });
      return { contact: cs.data() };
    });
  }

  async function run() {
    const c = deps.config();
    const skip = (reason) => { console.log(`outreach skipped: ${reason}`); return { skipped: true, reason }; };
    if (c.enabled !== true) return skip('switch off');
    const st = await stateRef().get();
    if (!st.exists) return skip('no state');
    const s = st.data();
    const finish = async (r) => { // counts only
      try { await stateRef().set({ lastRun: { at: now(), sent: r.sent || 0, bounced: r.bounced || 0, skipped: Number(r.skipped) || 0, reason: r.reason || '' } }, { merge: true }); } catch { console.error('outreach: lastRun not saved'); }
      return r;
    };
    if (s.paused === true) return finish(skip('paused'));
    if (s.deferredDay === cap.dayOf(now())) return finish(skip('deferred today')); // Google's daily limit was hit earlier today
    const approved = typeof s.approvedTemplatesHash === 'string' ? s.approvedTemplatesHash : '';
    if (!approved || approved !== tpl.templatesHash()) return finish(skip('templates not approved'));
    const t = now();
    if (!isWeekdayIST(t)) return finish(skip('weekend'));
    if (!placeholder(c.smtpUser, 3) || !placeholder(c.smtpPassword, 8) || !imports.ready(c.hashKey, 32)) return finish(skip('secrets missing'));
    const dailyLimit = Math.min(LIMITS.hardDaily, Number.isInteger(s.dailyCap) && s.dailyCap > 0 ? s.dailyCap : (s.dailyCap === undefined ? LIMITS.dailyDefault : 0));
    const bs = await capRef().get();
    const allowed = dailyLimit - cap.usedToday(bs.exists ? bs.data() : null, t);
    if (allowed <= 0) return finish(skip('daily cap'));

    await sweepStale(t);
    const queue = await db.collection('outreachContacts').where('status', '==', 'queued').limit(allowed).get();
    if (!queue.docs.length) return finish(skip('nothing queued'));

    const transport = deps.makeTransport(c);
    try { if (transport.verify) await transport.verify(); } catch (e) { // nothing is claimed yet, so a failed connection costs no slot
      const failed = (Number(s.failedRuns) || 0) + 1;
      await stateRef().set({ failedRuns: failed }, { merge: true });
      if (failed >= LIMITS.failedRunsToPause) await pause('smtp failures');
      console.error(`outreach: smtp check failed (code ${e && (e.code || e.responseCode) || 'none'})`);
      return finish({ skipped: true, reason: 'smtp failed' });
    }
    const r = { sent: 0, bounced: 0, skipped: 0, reason: '' };
    const docs = queue.docs.slice(0, allowed); let first = true;
    for (const d of docs) {
      const hash = d.id;
      const k = await claim(hash, dailyLimit);
      if (k.stop) { r.reason = k.stop; break; }
      if (k.skip) { r.skipped++; continue; }
      if (!first) await sleep(LIMITS.gapMs);
      first = false;
      const contact = k.contact; const to = recipientOf(contact.email);
      if (!to) { await contactRef(hash).update({ status: 'failed' }); r.skipped++; continue; } // scrubbed or malformed: never sent
      let verdict = 'sent'; let info = null; let code = 0;
      try { info = await transport.sendMail(buildMessage(contact.company, c.smtpUser, to)); }
      catch (e) { code = Number(e && e.responseCode) || 0; verdict = classify(e, code); }
      try {
        if (verdict === 'sent') {
          await contactRef(hash).update({ status: 'sent', sentAt: now(), messageId: (info && info.messageId) || '' });
          r.sent++; if (s.failedRuns) await stateRef().set({ failedRuns: 0 }, { merge: true });
          if (await outcome('ok')) { r.reason = 'bounce spike'; break; }
        } else if (verdict === 'bounce') {
          await db.runTransaction(async (tx) => { tx.update(contactRef(hash), { status: 'bounced', markedAt: now() }); tx.set(stopRef(hash), { at: now(), reason: 'bounce' }); });
          r.bounced++;
          if (await outcome('bounce')) { r.reason = 'bounce spike'; break; }
        } else if (verdict === 'deferred') { // our own daily sending limit: the contact goes back in the queue untouched, and we stop for the rest of the day (not a pause: it clears itself)
          await contactRef(hash).update({ status: 'queued' });
          await stateRef().set({ deferredDay: cap.dayOf(now()) }, { merge: true }); r.reason = 'deferred'; break;
        } else if (verdict === 'policy') {
          const tries = (contact.attempts || 0) + 1; // a 421 is temporary: the contact may try again later; a 5xx policy block is not retried
          await contactRef(hash).update(code === 421 ? { status: tries >= LIMITS.maxAttempts ? 'failed' : 'queued', attempts: tries } : { status: 'failed' });
          await pause('policy block'); r.reason = 'policy block'; break;
        } else if (verdict === 'retry') {
          const attempts = (contact.attempts || 0) + 1;
          await contactRef(hash).update({ status: attempts >= LIMITS.maxAttempts ? 'failed' : 'queued', attempts });
          r.skipped++;
        } else { // ambiguous (timeout or lost connection after the message was handed over): never resent
          await contactRef(hash).update({ status: 'unknown' }); r.skipped++;
        }
      } catch { console.error(`outreach: could not record a result for ${short(hash)}`); r.reason = 'record failed'; break; }
    }
    console.log(`outreach run: sent ${r.sent}, bounced ${r.bounced}, skipped ${r.skipped}${r.reason ? `, stopped: ${r.reason}` : ''}`);
    return finish(r);
  }

  // sent | deferred (our daily sending limit) | bounce (5xx on the recipient) | policy (421 or a 5xx that is about us) | retry (a 4xx or no connection: refused before the message left) | unknown
  function classify(e, code) {
    const text = String((e && (e.response || e.message)) || '');
    if (QUOTA.test(text)) return 'deferred'; // before the 5xx rule, so Google's limit never suppresses a company
    // Only failures before anything was handed over are safe to retry. A dropped connection (ECONNECTION, 'Connection closed') or any error with no SMTP reply
    // may come after the body but before the 250, so it could already be delivered: unknown, never resent.
    if (e && (e.code === 'EAUTH' || e.code === 'EDNS' || e.code === 'ECONNREFUSED')) return 'retry';
    if (RECIPIENT_FULL.test(text)) return 'retry'; // the recipient's mailbox is full: a soft failure for that contact, not a bounce and not our limit
    if (code === 421) return 'policy';
    if (code >= 500 && code < 600) return POLICY_BLOCK.test(text) ? 'policy' : 'bounce';
    if (code >= 400 && code < 500) return 'retry';
    return 'unknown';
  }

  // Retention: after 90 days the plain address and company are blanked. The keyed-hash id and status stay, so "one contact doc per address, ever" still holds.
  async function housekeeping() {
    const cutoff = now() - LIMITS.keepDays * DAY;
    const snap = await db.collection('outreachContacts').where('created', '<', cutoff).limit(LIMITS.scrubBatch).get();
    let n = 0;
    for (const d of snap.docs) {
      const v = d.data();
      if (!v.email || v.status === 'queued' || v.status === 'sending') continue;
      await d.ref.update({ email: '', company: '', scrubbedAt: now() }); n++;
    }
    if (n) console.log(`outreach housekeeping: scrubbed ${n}`);
    return { scrubbed: n };
  }

  return { housekeeping, importBatch, markOptOut, markBounce, markComplaint, setApproval, setPaused, status, run };
}

module.exports = { createOutreach, buildMessage, recipientOf, cleanCompany, roleAddress, LIMITS, STATE, ROLE_LOCALS, FREE_MAIL, isWeekdayIST };
