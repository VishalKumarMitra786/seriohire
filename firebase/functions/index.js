// Cloud Functions: all paid writes happen here so credits cannot be faked from the browser.
const { setGlobalOptions } = require('firebase-functions/v2');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
// next to the Mumbai Firestore: fewer milliseconds per database call. maxInstances is the default cost ceiling (R27); a function may set a lower one.
setGlobalOptions({ region: 'asia-south1', maxInstances: 10 });
const { defineSecret, defineString, defineBoolean, defineInt } = require('firebase-functions/params');
const admin = require('firebase-admin');
const crypto = require('crypto');
admin.initializeApp();
const db = admin.firestore();

const RZP_KEY_ID = defineSecret('RAZORPAY_KEY_ID');
const RZP_KEY_SECRET = defineSecret('RAZORPAY_KEY_SECRET');
const RZP_WEBHOOK_SECRET = defineSecret('RAZORPAY_WEBHOOK_SECRET');
const GEMINI_KEY = defineSecret('GEMINI_API_KEY');
const OWNER_EMAILS = defineSecret('OWNER_EMAILS');
// R26 owner import (ADR 0004). All three switches are off unless set for the project; both secrets may be placeholders.
const RESEND_KEY = defineSecret('RESEND_API_KEY');
const IMPORT_HASH_KEY = defineSecret('IMPORT_HASH_KEY');
const IMPORT_ENABLED = defineBoolean('OWNER_IMPORT_ENABLED', { default: false });
const IMPORT_EMAIL_ENABLED = defineBoolean('IMPORT_EMAIL_ENABLED', { default: false });
const IMPORT_EMAIL_ANYONE = defineBoolean('IMPORT_EMAIL_ANYONE', { default: false });
const imports = require('./imports');
// R26 part 2: AI fill. Two more switches, both off by default: IMPORT_AI_ENABLED (job posts) and IMPORT_AI_PEOPLE_ENABLED (resumes, until legal advice).
const GEMINI_IMPORT_KEY = defineSecret('GEMINI_IMPORT_API_KEY'); // billed-tier key, separate from GEMINI_API_KEY; a placeholder counts as missing
const IMPORT_AI_ENABLED = defineBoolean('IMPORT_AI_ENABLED', { default: false });
const IMPORT_AI_PEOPLE_ENABLED = defineBoolean('IMPORT_AI_PEOPLE_ENABLED', { default: false });
const owner = require('./owner');
const ownerOf = (req) => { try { return owner.isOwner(req.auth && req.auth.token, OWNER_EMAILS.value()); } catch { return false; } };

// R27: monthly spend pause. New paid actions, new payment orders and AI calls stop; the webhook, refunds and deletion never check it.
const spendLib = require('./spend');
const SPEND_LIMIT = defineString('SPEND_LIMIT_INR', { default: '5000' });
const spend = spendLib.createSpend({ db, HttpsError, limit: () => SPEND_LIMIT.value() });

const search = require('./search');
const life = require('./lifecycle');
const tal = require('./talent');
const stats = require('./stats');
const statsRef = () => db.doc('stats/public');
const statInc = (n) => admin.firestore.FieldValue.increment(n);
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onDocumentUpdated, onDocumentWritten, onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onMessagePublished } = require('firebase-functions/v2/pubsub');
const { currencyAllowed, packFor, verifyWebhookSignature, creditsForPayment, recordPayment } = require('./payments');
const need = (c) => { if (!c.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); return c.auth.uid; };
const DAY = 864e5, LIMITS = { postsPerDay: 5, appsPerDay: 20, jobDays: 30, reportsToHide: 3 };
// Same rules as public/js/store.js. Keep conversations on the platform: no links, emails or phone numbers.
function screenText(t) {
  t = String(t).slice(0, 2000);
  if (/https?:\/\/|www\.|\b[\w-]+\.(com|in|io|org|app|dev|xyz|me)\b/i.test(t)) return 'Links are not allowed. Describe the role in plain text or attach a JD file.';
  if (/[\w.+-]{1,64}@[\w-]{1,63}\.\w{2,24}/.test(t)) return 'Email addresses are not allowed.';
  if (/(\+?\d[\s-]?){10,}/.test(t)) return 'Phone numbers are not allowed.';
  return '';
}
// --- scam screen (job and skills text only; keep identical in public/js/store.js and firebase/functions/index.js) ---
const SCAM_MSG = 'This looks like a fee, a get-rich promise or a request to move to a chat app. Real jobs on SerioHire never ask applicants to pay or to leave the site.';
const squashText = (t) => String(t).normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '').slice(0, 2000);
const unNegate = (t) => t.replace(/\b(?:never|not|don'?t|do\s+not)\s+(?:ask|charge|require)\s+(?:you|applicants|candidates|anyone)?\s*(?:to\s+pay\s+|for\s+)?(?:(?:an?|any)\s+)?(?:[a-z]+\s+)?(?:fee|fees|deposit|charges?)\b|\b(?:no|not|never|without)\s+(?:(?!(?:but|and|then|however|except)\b)[a-z]+\s+){0,2}?(?:fee|fees|deposit|charges?)\b|\b(?:fee|fees|deposit|charges?)\s+(?:is\s+|are\s+)?(?:waived|not\s+(?:charged|required))\b/gi, ' ');
function screenPost(t) {
  const base = screenText(t); if (base) return base;
  const s = unNegate(squashText(t));
  if (/\b(?:registration|security|training|joining|processing|application|kit|uniform|laptop|refundable)[\s_-]+(?:fee|fees|deposit|charges?|amount)\b/i.test(s)) return SCAM_MSG;
  if (/\b(?:fee|fees|deposit)\s+(?:of\s+(?:\S+\s+){1,2})?(?:is\s+)?(?:required|needed|mandatory|payable)\b|\bpay\s+(?:an?\s+|the\s+)?(?:fee|deposit)\b|\bpay\s+(?:to\s+(?:apply|join|start)|(?:₹|rs\.?|inr|usd|\$)?\s*\d[\d,]*\s*(?:rs|rupees|inr)?\s+(?:to|for)\s+(?:apply|join|start|register|registration|kit|training))\b/i.test(s)) return SCAM_MSG;
  if (/\b(?:send|transfer|wire)\s+(?:us|me)\s+(?:money|(?:₹|rs\.?|inr|usd|\$)\s*\d+)/i.test(s) || /\b(?:buy|purchase|send)\s+(?:\w+\s+){0,2}gift\s*cards?\b/i.test(s)) return SCAM_MSG;
  if (/\b(?:contact|message|text|chat|reach|add|join|dm|apply|call|ping)\b[^.!?\n]{0,30}\b(?:whats\s*app|telegram|signal)\b|\b(?:whats\s*app|telegram)\s*(?:number|group|channel|id|only|link)\b/i.test(s)) return SCAM_MSG;
  if (/\bearn\s+(?:up\s+to\s+)?(?:₹|rs\.?|inr|usd|\$)?\s*\d[\d,]{2,}\s*(?:\/|per|a)\s*(?:day|week)\b|\bearn\s+(?:₹|rs\.?|inr|usd|\$)?\s*\d[\d,]*\s*daily\b/i.test(s)) return SCAM_MSG;
  if (/\bguaranteed\s+(?:placement|income|job\s+(?:after|offer))\b|\b100%\s+(?:placement|job\s+guarantee)\b|\bno\s+interview\s*(?:needed|required|process|,|\.|$)/i.test(s)) return SCAM_MSG;
  return '';
}
// --- end scam screen ---
const countSince = async (col, field, uid) => (await db.collection(col).where(field, '==', uid).where('created', '>', Date.now() - DAY).count().get()).data().count;
// Display names are copied onto public pages, so they get the same screening as other text.
const safeName = (n) => (screenText(String(n || '')) ? 'Member' : str(n, 60));
const str = (v, max) => String(v || '').trim().slice(0, max);

async function spendCredit(tx, uid, { free = false, owner: isOwner = false } = {}) {
  const ref = db.doc(`users/${uid}`); const snap = await tx.get(ref);
  if (!snap.exists) throw new HttpsError('permission-denied', 'Sign up first.');
  const blocked = life.spendBlock(snap.data());
  if (blocked === 'ACCOUNT_BLOCKED') throw new HttpsError('failed-precondition', 'ACCOUNT_BLOCKED: your account is blocked after a payment refund or dispute left a negative balance. Contact support.');
  if (blocked) throw new HttpsError('failed-precondition', blocked);
  if (isOwner) return snap.data(); // owner posts cost nothing
  if (free) { tx.update(ref, { freeInvitedApps: admin.firestore.FieldValue.increment(1) }); return snap.data(); }
  if (snap.data().credits < 1) throw new HttpsError('failed-precondition', 'NO_CREDITS');
  tx.update(ref, { credits: admin.firestore.FieldValue.increment(-1) });
  return snap.data();
}

exports.createJob = onCall({ secrets: [GEMINI_KEY, OWNER_EMAILS], maxInstances: 10 }, async (req) => {
  const uid = need(req); const d = req.data || {}; const isOwner = ownerOf(req);
  await spend.assertOpen();
  const title = str(d.title, 80), location = str(d.location, 80), description = str(d.description, 280);
  if (!title || !location) throw new HttpsError('invalid-argument', 'Title and location are required.');
  const bad = screenPost(`${title} ${location} ${description}`); if (bad) throw new HttpsError('invalid-argument', bad);
  const jobCap = isOwner ? owner.OWNER_POSTS_PER_DAY : LIMITS.postsPerDay;
  if (await countSince('jobs', 'owner', uid) >= jobCap) throw new HttpsError('resource-exhausted', `Daily limit reached: ${jobCap} job posts per 24 hours.`);
  const jdPath = d.jdPath && String(d.jdPath).startsWith(`jd/${uid}/`) ? String(d.jdPath) : null;
  const ref = db.collection('jobs').doc();
  await db.runTransaction(async (tx) => {
    const u = await spendCredit(tx, uid, { owner: isOwner });
    tx.set(ref, { owner: uid, ownerName: safeName(u.name), ...(isOwner ? { ownerFree: true } : {}), title, location, currency: str(d.currency, 3), current: Number(d.current) || 0,
      expected: Number(d.expected) || 0, description, jdPath, open: true, created: Date.now(), expires: Date.now() + LIMITS.jobDays * DAY, reporters: [] });
    stats.countJob(tx, statsRef(), statInc); // R23: same transaction as the post, so both or neither
  });
  await embedJob(ref);
  return { id: ref.id };
});

// Embed once, when a job goes live. Best effort: a failure never blocks or refunds a post; search falls back to keywords.
async function embedJob(ref) {
  try {
    if (await spend.paused()) return; // R27: no AI calls while paused
    const job = (await ref.get()).data();
    const vec = await search.geminiEmbed(search.jobText(job), GEMINI_KEY.value());
    await db.runTransaction(async (tx) => { // never writes search data back onto a job removed meanwhile (R26)
      const now = (await tx.get(ref)).data();
      if (now && now.title !== imports.REMOVED) tx.update(ref, { embedding: admin.firestore.FieldValue.vector(vec) });
    });
  } catch (e) { console.warn('embed skipped', ref.id, e.message); }
}

exports.applyToJob = onCall(async (req) => {
  const uid = need(req); const { jobId, resumePath, note } = req.data || {};
  await spend.assertOpen();
  if (!String(resumePath || '').startsWith(`resumes/${uid}/`)) throw new HttpsError('invalid-argument', 'Attach your resume.');
  const badNote = screenText(str(note, 200)); if (badNote) throw new HttpsError('invalid-argument', badNote);
  if (await countSince('applications', 'applicant', uid) >= LIMITS.appsPerDay) throw new HttpsError('resource-exhausted', `Daily limit reached: ${LIMITS.appsPerDay} applications per 24 hours.`);
  const jobRef = db.doc(`jobs/${jobId}`); const appRef = db.doc(`applications/${jobId}_${uid}`); // one application per job per user
  await db.runTransaction(async (tx) => {
    // Invites are stored under the skills post's id, not the seeker's, so look them up by their fields.
    const invites = db.collection('invites').where('jobId', '==', String(jobId)).where('talentOwner', '==', uid).limit(1);
    const [job, existing, invited, me] = await Promise.all([tx.get(jobRef), tx.get(appRef), tx.get(invites), tx.get(db.doc(`users/${uid}`))]);
    if (!job.exists || !job.data().open || job.data().expires < Date.now()) throw new HttpsError('failed-precondition', 'This job is no longer open.');
    if (job.data().owner === uid) throw new HttpsError('failed-precondition', 'You cannot apply to your own job.');
    if (existing.exists) throw new HttpsError('already-exists', 'You already applied to this job.');
    const free = tal.freeInviteAvailable(me.data(), invited.docs.length ? invited.docs[0].data() : null, uid); // invited: first 2 applications cost nothing
    const u = await spendCredit(tx, uid, { free });
    // R26: an application to an unclaimed imported job is held. No account has this id, so only the applicant can open it.
    const held = job.data().unclaimed === true;
    tx.set(appRef, { free, jobId, jobTitle: job.data().title, jobOwner: held ? imports.heldId(jobId) : job.data().owner, applicant: uid, applicantName: safeName(u.name),
      resumePath, note: str(note, 200), status: 'applied', refunded: false, created: Date.now(), updated: Date.now(),
      ...(held ? { refundDueAt: Date.now() + imports.LIMITS.heldDays * DAY } : {}) });
    stats.countApplicantOnce(tx, { userRef: db.doc(`users/${uid}`), statsRef: statsRef(), inc: statInc }, u); // R23: first application only, same transaction
    news(tx, { to: held ? imports.heldId(jobId) : job.data().owner, kind: 'jobs', actor: uid }); // R28: a held application tells nobody
  });
  return { ok: true };
});

// R23: the only way an application status changes (the browser can no longer write it). Poster of the job only.
exports.setApplicationStatus = onCall({ maxInstances: 10 }, async (req) => {
  const uid = need(req); const d = req.data || {};
  if (!stats.validAppId(d.applicationId)) throw new HttpsError('invalid-argument', 'Unknown application.');
  if (!stats.validStatus(d.status)) throw new HttpsError('invalid-argument', 'Unknown status.');
  const appRef = db.doc(`applications/${d.applicationId}`);
  const fail = (code, msg) => new HttpsError(code, msg);
  const r = await db.runTransaction(async (tx) => {
    const done = await stats.changeStatus(tx, { appRef, statsRef: statsRef(), inc: statInc, fail }, { uid, status: d.status });
    if (done.changed) news(tx, { to: done.applicant, kind: 'status', actor: uid, id: d.applicationId }); // R28
    return done;
  });
  return { ok: true, counted: r.counted };
});

// R23 owner-only, run once per environment after deploy (docs/sdlc/RUNBOOK.md). dryRun defaults to true and writes nothing.
exports.backfillPublicStats = onCall({ secrets: [OWNER_EMAILS], maxInstances: 1, timeoutSeconds: 540 }, async (req) => {
  need(req); if (!ownerOf(req)) throw new HttpsError('permission-denied', 'Owner only.');
  const d = req.data || {}; const cutoff = d.cutoffMs; const dryRun = d.dryRun !== false;
  if (!stats.validCutoff(cutoff)) throw new HttpsError('invalid-argument', 'cutoffMs must be a past time in milliseconds.');
  const markerRef = db.doc('statsMeta/backfill');
  const jobs = (await db.collection('jobs').where('created', '<', cutoff).count().get()).data().count;
  const markerExists = (await markerRef.get()).exists;
  const eachDoc = async (query, fn) => {
    for (let last = null; ;) {
      let q = query.orderBy('__name__').limit(stats.PAGE); if (last) q = q.startAfter(last);
      const page = await q.get();
      for (const doc of page.docs) await fn(doc);
      if (page.docs.length < stats.PAGE) return; last = page.docs[page.docs.length - 1];
    }
  };
  let offers = 0, applicants = 0; const seen = new Set();
  await eachDoc(db.collection('applications').where('status', '==', 'offered'), async (doc) => { // the flag makes each one exactly-once
    if (doc.data().offerCounted === true) return;
    if (dryRun) { offers++; return; }
    if (await db.runTransaction((tx) => stats.backfillOffer(tx, { appRef: doc.ref, statsRef: statsRef(), inc: statInc }))) offers++;
  });
  await eachDoc(db.collection('applications'), async (doc) => { // each person once; their flag guards live applies and re-runs
    const who = doc.data().applicant; if (!who || seen.has(who)) return; seen.add(who);
    const userRef = db.doc(`users/${who}`);
    if (dryRun) { const u = await userRef.get(); if (u.exists && u.data().applicantCounted !== true) applicants++; return; }
    if (await db.runTransaction((tx) => stats.backfillApplicant(tx, { userRef, statsRef: statsRef(), inc: statInc }))) applicants++;
  });
  let jobsApplied = false;
  if (!dryRun) {
    jobsApplied = await db.runTransaction((tx) => stats.backfillJobs(tx, { markerRef, statsRef: statsRef(), inc: statInc }, { jobs, cutoff }));
    await markerRef.set({ offers: admin.firestore.FieldValue.increment(offers), applicants: admin.firestore.FieldValue.increment(applicants) }, { merge: true });
  }
  console.log('backfillPublicStats', { dryRun, jobs, offers, applicants, markerExists, jobsApplied });
  return { dryRun, jobs, offers, applicants, markerExists, jobsApplied };
});

// ---- Seeker posts: "I am looking for work" (costs 1 credit) and poster invites (free, capped). Contact stays on the platform. ----
exports.createTalent = onCall({ secrets: [OWNER_EMAILS], maxInstances: 5 }, async (req) => {
  const uid = need(req); const d = req.data || {}; const isOwner = ownerOf(req);
  await spend.assertOpen();
  const headline = str(d.headline, 80), location = str(d.location, 80), about = str(d.about, 280); const skills = tal.cleanSkills(d.skills);
  if (!headline || !location) throw new HttpsError('invalid-argument', 'Role wanted and location are required.');
  if (!skills.length) throw new HttpsError('invalid-argument', 'Add at least one skill.');
  const bad = screenPost(`${headline} ${location} ${about} ${skills.join(' ')}`); if (bad) throw new HttpsError('invalid-argument', bad);
  if (await countSince('talent', 'owner', uid) >= tal.LIMITS.perDay) throw new HttpsError('resource-exhausted', `Daily limit reached: ${tal.LIMITS.perDay} posts per 24 hours.`);
  const ref = db.collection('talent').doc();
  await db.runTransaction(async (tx) => {
    const u = await spendCredit(tx, uid, { owner: isOwner });
    tx.set(ref, { owner: uid, ownerName: safeName(u.name), ...(isOwner ? { ownerFree: true } : {}), headline, location, skills, about, currency: str(d.currency, 3), expected: Number(d.expected) || 0,
      laidOff: d.laidOff === true, open: true, created: Date.now(), expires: Date.now() + tal.LIMITS.days * DAY });
  });
  return { id: ref.id };
});

// Only posters can browse seeker posts, and only through this function (the collection is not client-readable).
exports.listTalent = onCall({ maxInstances: 10 }, async (req) => {
  const uid = need(req);
  const me = (await db.doc(`users/${uid}`).get()).data();
  if (!me || me.deleted === true) throw new HttpsError('permission-denied', 'Sign up to browse people looking for work.');
  const q = str((req.data || {}).q, 80), loc = str((req.data || {}).location, 80);
  const snap = await db.collection('talent').where('open', '==', true).orderBy('created', 'desc').limit(tal.LIMITS.listMax).get();
  const rows = tal.visibleTalent(snap.docs.map((d) => ({ id: d.id, ...d.data() }))).filter((t) => tal.matchesTalent(t, q, loc));
  return { talent: rows.map((t) => tal.publicTalent(t.id, t)) };
});

// A poster invites a seeker to one of their open jobs. The seeker then chooses whether to apply (their first 2 invited applications are free).
exports.inviteSeeker = onCall({ maxInstances: 5 }, async (req) => {
  const uid = need(req); const { talentId, jobId } = req.data || {};
  await spend.assertOpen();
  if (await countSince('invites', 'jobOwner', uid) >= tal.LIMITS.invitesPerDay) throw new HttpsError('resource-exhausted', `Daily limit reached: ${tal.LIMITS.invitesPerDay} invitations per 24 hours.`);
  const me = (await db.doc(`users/${uid}`).get()).data();
  if (!me || me.blocked === true || me.deleted === true) throw new HttpsError('permission-denied', 'Your account cannot invite.');
  const invRef = db.doc(`invites/${jobId}_${talentId}`);
  await db.runTransaction(async (tx) => {
    const [job, t, inv] = await Promise.all([tx.get(db.doc(`jobs/${jobId}`)), tx.get(db.doc(`talent/${talentId}`)), tx.get(invRef)]);
    if (!job.exists || job.data().owner !== uid || !job.data().open || job.data().expires < Date.now()) throw new HttpsError('failed-precondition', 'Choose one of your open jobs.');
    // R26: the account that added a job must not act as its employer; an invitation to an added skills post is held.
    if (job.data().unclaimed === true) throw new HttpsError('failed-precondition', 'You cannot invite from a job added for someone else.');
    if (!t.exists || !t.data().open || t.data().expires < Date.now()) throw new HttpsError('failed-precondition', 'This post is no longer open.');
    if (inv.exists) throw new HttpsError('already-exists', 'You already invited this person to this job.');
    const to = t.data().unclaimed === true ? imports.heldId(talentId) : t.data().owner;
    tx.set(invRef, { jobId, jobTitle: job.data().title, jobOwner: uid, talentId, talentOwner: to, created: Date.now() });
    news(tx, { to, kind: 'invites', actor: uid }); // R28
  });
  return { ok: true };
});

// Short-lived signed link to a resume. Only the applicant or the job owner may ask.
exports.getFileUrl = onCall(async (req) => {
  const uid = need(req); const snap = await db.doc(`applications/${req.data?.applicationId}`).get();
  if (!snap.exists || ![snap.data().applicant, snap.data().jobOwner].includes(uid)) throw new HttpsError('permission-denied', 'Not allowed.');
  if (!snap.data().resumePath) throw new HttpsError('not-found', 'This file was deleted.');
  const [url] = await admin.storage().bucket().file(snap.data().resumePath).getSignedUrl({ action: 'read', expires: Date.now() + 10 * 60 * 1000 });
  return { url };
});

exports.createOrder = onCall({ secrets: [RZP_KEY_ID, RZP_KEY_SECRET], maxInstances: 5 }, async (req) => {
  const uid = need(req); const { currency, packIndex } = req.data || {};
  await spend.assertOpen(); // no new orders; an order made earlier can still be paid and is credited by the webhook
  if (!currencyAllowed(currency)) throw new HttpsError('invalid-argument', 'Payments are in Indian rupees (INR) only.');
  const pack = packFor(currency, packIndex); if (!pack) throw new HttpsError('invalid-argument', 'Unknown pack.');
  if (!(await db.doc(`users/${uid}`).get()).exists) throw new HttpsError('failed-precondition', 'Finish sign-up first.');
  const Razorpay = require('razorpay'); const rz = new Razorpay({ key_id: RZP_KEY_ID.value(), key_secret: RZP_KEY_SECRET.value() });
  const order = await rz.orders.create({ amount: pack.amount, currency, notes: { uid, credits: String(pack.credits) } });
  // Server-only record: the webhook reads who paid and for what from here, not from anything the browser can influence.
  await db.doc(`orders/${order.id}`).set({ uid, credits: pack.credits, amount: pack.amount, currency, created: Date.now() });
  return { orderId: order.id, keyId: RZP_KEY_ID.value(), amount: order.amount, currency };
});

// Refunds and disputes take back the credits that purchase granted. Idempotent per refund/dispute id (refunds/{id}).
async function handleReversal(rev, res) {
  const inc = (n) => admin.firestore.FieldValue.increment(n);
  try {
    const r = await db.runTransaction((tx) => life.reversePayment(tx, {
      refRef: db.doc(`refunds/${rev.id}`), payRef: db.doc(`payments/${rev.paymentId}`), userRefFor: (uid) => db.doc(`users/${uid}`), ledgerRef: db.collection('ledger').doc(), inc }, rev));
    if (r.retry) { console.error('REVERSAL BEFORE CAPTURE, will retry', rev.kind, rev.id, rev.paymentId); return res.status(503).send(r.skipped); }
    if (r.blocked) console.error('USER BLOCKED after', rev.kind, rev.id, rev.paymentId);
    return res.send(r.skipped || 'ok');
  } catch (e) { console.error('REVERSAL FAILED', rev.id, e.message); throw e; } // 500 so Razorpay retries
}

// Credits are added here, from Razorpay's signed webhook, so closing the browser mid-payment never loses a purchase.
exports.razorpayWebhook = onRequest({ secrets: [RZP_WEBHOOK_SECRET], maxInstances: 5 }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).send('POST only');
  if (!verifyWebhookSignature(req.rawBody, req.get('x-razorpay-signature'), RZP_WEBHOOK_SECRET.value())) return res.status(400).send('bad signature');
  const rev = life.reversalFromEvent(req.body);
  if (rev) return handleReversal(rev, res);
  if (req.body.event !== 'payment.captured') return res.send('ignored');
  const p = req.body.payload.payment.entity;
  const order = p.order_id ? (await db.doc(`orders/${p.order_id}`).get()).data() : null;
  const r = creditsForPayment(p, order);
  if (r.error) { // paid but not creditable: keep a record to reconcile by hand, and shout in the logs
    console.error('UNMATCHED PAYMENT', p.id, r.error);
    await db.doc(`payments/${p.id}`).set({ status: 'unmatched', reason: r.error, amount: p.amount, currency: p.currency, orderId: p.order_id || null, at: Date.now() }, { merge: true });
    return res.send(r.error);
  }
  const inc = (n) => admin.firestore.FieldValue.increment(n);
  try {
    await db.runTransaction((tx) => recordPayment(tx, {
      payRef: db.doc(`payments/${p.id}`), userRef: db.doc(`users/${r.uid}`), ledgerRef: db.collection('ledger').doc(), inc,
    }, p, r.credits, r.uid));
  } catch (e) { console.error('PAYMENT NOT CREDITED', p.id, e.message); throw e; } // 500 so Razorpay retries
  res.send('ok');
});

// Semantic search (signed-in users only, so cost is attributable). Returns job ids in ranked order.
// Query embeddings are cached; on any embedding failure we fall back to keyword ranking.
const SEARCHES_PER_DAY = 100;
exports.searchJobs = onCall({ secrets: [GEMINI_KEY], maxInstances: 10 }, async (req) => {
  const uid = need(req); const q = str(req.data?.q, 100); if (!search.tokens(q).length) return { ids: [], mode: 'empty' };
  if (await spend.paused()) return { ids: [], mode: 'paused' }; // R27: no AI call; the app shows its keyword results
  const now = Date.now();
  // Per-user daily cap so one account cannot run up embedding cost or fill the cache.
  const useRef = db.doc(`searchUsage/${uid}_${new Date(now).toISOString().slice(0, 10)}`);
  const over = await db.runTransaction(async (tx) => { const n = (await tx.get(useRef)).data()?.n || 0; if (n >= SEARCHES_PER_DAY) return true; tx.set(useRef, { n: n + 1, at: now }); return false; });
  if (over) throw new HttpsError('resource-exhausted', 'Daily search limit reached. Try again tomorrow.');
  try {
    const key = search.queryKey(q); const cref = db.doc(`queryCache/${key}`); const c = await cref.get();
    let vec = c.exists ? c.data().vec : null;
    if (!vec) { vec = await search.geminiEmbed(q, GEMINI_KEY.value()); await cref.set({ vec, at: now }); }
    const snap = await db.collection('jobs').where('open', '==', true)
      .findNearest({ vectorField: 'embedding', queryVector: admin.firestore.FieldValue.vector(vec), limit: 40, distanceMeasure: 'COSINE', distanceResultField: 'dist' }).get();
    const hits = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((h) => h.expires > now);
    return { ids: search.blend(q, hits).map((h) => h.id), mode: 'semantic' };
  } catch (e) {
    console.warn('semantic search fell back to keywords', e.message);
    const s2 = await live().orderBy('expires').limit(200).get();
    return { ids: search.keywordRank(q, s2.docs.map((d) => ({ id: d.id, ...d.data() }))).map((j) => j.id), mode: 'keyword' };
  }
});

// A job is hidden automatically once enough different people report it.
exports.reportJob = onCall(async (req) => {
  const uid = need(req); const ref = db.doc(`jobs/${req.data?.jobId}`);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw new HttpsError('not-found', 'Job not found.');
    const r = s.data().reporters || []; if (r.includes(uid)) throw new HttpsError('already-exists', 'You already reported this job.');
    tx.update(ref, { reporters: [...r, uid], ...(r.length + 1 >= LIMITS.reportsToHide ? { open: false } : {}) });
  });
  return { ok: true };
});

// ---- SEO: crawlable pages, served through Firebase Hosting rewrites and cached at the CDN ----
const seo = require('./seo');
const SITE_URL = defineString('SITE_URL', { default: seo.DEFAULT_SITE }); // staging.env sets the staging host (R22)
const live = () => db.collection('jobs').where('open', '==', true).where('expires', '>', Date.now());
const cache = (res) => res.set('Cache-Control', 'public, max-age=300, s-maxage=3600');
exports.jobPage = onRequest(async (req, res) => {
  const m = req.path.match(/^\/jobs\/([A-Za-z0-9]+)/); const snap = m && await db.doc(`jobs/${m[1]}`).get();
  const j = snap?.exists && { id: snap.id, ...snap.data() };
  if (!j || !j.open || j.expires < Date.now()) return res.status(410).send('This job is no longer available.'); // 410 tells Google to drop it
  cache(res); res.type('html').send(seo.renderJob(j, SITE_URL.value()));
});
exports.jobsIndex = onRequest(async (req, res) => {
  const s = await live().orderBy('expires').limit(100).get(); const jobs = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.created - a.created);
  cache(res); res.type('html').send(seo.renderIndex(jobs, SITE_URL.value()));
});
exports.sitemap = onRequest(async (req, res) => {
  const s = await live().orderBy('expires').limit(5000).get();
  cache(res); res.type('xml').send(seo.renderSitemap(s.docs.map(d => ({ id: d.id, ...d.data() })), SITE_URL.value()));
});

// ---- R10, R12 and cleanup: scheduled jobs (no paid services; Cloud Scheduler free tier covers 3 jobs, then about 10 paise each per month) ----
const inc = (n) => admin.firestore.FieldValue.increment(n);
const bucket = () => admin.storage().bucket();
const delFile = (path) => bucket().file(path).delete({ ignoreNotFound: true });

// R10 (PAUSED by owner decision until there is a strong user base): refund 1 credit when an application sat untouched for 14+ days.
// Set AUTO_REFUND to true to switch it back on; also restore the policy text in public/js/legal.js. Each refund is its own idempotent transaction.
const AUTO_REFUND = false;
// R28: the daily update emails go out from here too (09:00 India), so there is no extra scheduled job to pay for.
exports.refundUnanswered = onSchedule({ schedule: 'every day 09:00', timeZone: 'Asia/Kolkata', secrets: [RESEND_KEY, IMPORT_HASH_KEY, OWNER_EMAILS], maxInstances: 1, timeoutSeconds: 540 }, async () => {
  try { const r = await updates().run(); console.log('update emails sent', r.sent, 'failed', r.failed, 'dropped', r.dropped); } catch (e) { console.error('UPDATE EMAIL FAILED'); }
  if (!AUTO_REFUND) { console.log('refundUnanswered paused'); return; }
  const cutoff = Date.now() - life.POLICY.refundAfterDays * life.DAY; let n = 0;
  const snap = await db.collection('applications').where('status', '==', 'applied').where('created', '<', cutoff).limit(life.POLICY.batch).get();
  for (const d of snap.docs) {
    try {
      const ok = await db.runTransaction((tx) => life.refundApplication(tx, { appRef: d.ref, userRef: db.doc(`users/${d.data().applicant}`), ledgerRef: db.collection('ledger').doc(), inc }));
      if (ok) n++;
    } catch (e) { console.error('REFUND FAILED for application', d.id, e.message); }
  }
  console.log('refundUnanswered refunded', n, 'of', snap.size);
});

// Stamp closedAt when a job closes (owner, reports or admin) so retention can count 90 days from closure.
exports.stampJobClosed = onDocumentUpdated({ document: 'jobs/{id}', maxInstances: 5 }, async (e) => {
  if (life.shouldStampClosed(e.data.before.data(), e.data.after.data())) await e.data.after.ref.update({ closedAt: Date.now() });
  // R26: a job added for someone else that is closed, report-hidden or removed returns its held applications at once (nothing else reads the job).
  const after = e.data.after.data();
  if (after && after.unclaimed === true && e.data.before.data().open === true && after.open === false) await importer().closeHeld(e.params.id);
});

async function purgeApplication(d) {
  const path = d.data().resumePath; if (path) await delFile(path); // stored path, never a bucket scan
  await d.ref.delete();
}

// R12: delete resumes and applications 90 days after the job ended (earlier of expiry and closure).
exports.purgeExpiredApplications = onSchedule({ schedule: 'every 24 hours', maxInstances: 1, timeoutSeconds: 540 }, async () => {
  const snap = await db.collection('applications').where('created', '<', Date.now() - life.POLICY.retentionDays * life.DAY).orderBy('created').limit(life.POLICY.batch).get();
  const jobs = new Map(); let n = 0;
  for (const d of snap.docs) {
    const id = d.data().jobId; if (!jobs.has(id)) jobs.set(id, (await db.doc(`jobs/${id}`).get()).data() || null);
    if (life.retentionDue(jobs.get(id))) { try { await purgeApplication(d); n++; } catch (e) { console.error('PURGE FAILED for application', d.id, e.message); } }
  }
  console.log('purgeExpiredApplications deleted', n, 'of', snap.size);
});

// Welcome gift: 2 free credits, once per PERSON (verified email or phone), not once per account.
// Claimed identities are kept forever in `welcomeClaims` (server only, never deleted), so deleting an account and signing up again gets nothing.
const ident = require('./identity');
const WELCOME_CREDITS = 2;
const WELCOME_PER_DAY = defineInt('WELCOME_PER_DAY', { default: 100 }); // the daily cap is a circuit breaker against a farming run
const disposable = require('./disposable-domains');
exports.claimWelcomeCredits = onCall({ maxInstances: 5 }, async (req) => {
  const uid = need(req); const ref = db.doc(`users/${uid}`);
  const keys = ident.identityKeys(req.auth.token);
  if (!keys.length) throw new HttpsError('failed-precondition', 'Verify your email or phone number first.');
  // Disposable email domains get no gift. Decision: we write NOTHING for them (no welcomeClaims key, no welcomed flag, no ledger row),
  // so the person is not permanently burned: if they later verify a real email or phone on the same account, the next sign-in claims normally.
  // They can still sign in and use the site; the reason code lets a client explain it (the client ignores the result today).
  if (req.auth.token.email_verified === true && disposable.isDisposableEmail(req.auth.token.email)) return { granted: false, credits: 0, reason: 'disposable-email' };
  const day = new Date().toISOString().slice(0, 10); const dayRef = db.doc(`welcomeDaily/${day}`);
  const cap = WELCOME_PER_DAY.value(); let capHit = false;
  const granted = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('permission-denied', 'Sign up first.');
    const u = snap.data();
    if (u.welcomed === true || u.deleted === true) return false;
    const blocked = life.spendBlock(u); if (blocked) throw new HttpsError('failed-precondition', blocked);
    const claims = await Promise.all(keys.map((k) => tx.get(db.doc(`welcomeClaims/${k}`))));
    const used = claims.some((c) => c.exists);
    const dsnap = await tx.get(dayRef); const today = (dsnap.exists && dsnap.data().n) || 0;
    if (used) { tx.update(ref, { welcomed: true }); return false; } // this person already had the gift: mark done so it is not retried
    if (today >= cap) { capHit = true; return false; } // circuit breaker: do NOT mark, so a real user is retried at the next sign-in (tomorrow the cap is fresh)
    tx.update(ref, { credits: admin.firestore.FieldValue.increment(WELCOME_CREDITS), welcomed: true });
    keys.forEach((k) => tx.set(db.doc(`welcomeClaims/${k}`), { uid, at: Date.now() }));
    tx.set(dayRef, { n: today + 1 });
    tx.set(db.collection('ledger').doc(`welcome_${uid}`), { uid, delta: WELCOME_CREDITS, reason: 'welcome', at: Date.now() });
    return true;
  });
  if (capHit) console.warn('WELCOME_CAP_REACHED', JSON.stringify({ cap, grantedToday: cap })); // counts only, never emails; alert on this line
  return { granted, credits: granted ? WELCOME_CREDITS : 0, ...(capHit ? { reason: 'daily-cap' } : {}) };
});

// Lets the browser know it may skip its own "no credits" check (the server still decides).
// importEnabled (R26) is told to owners only, and only while the switch is on; it decides whether the import link shows.
exports.ownerCheck = onCall({ secrets: [OWNER_EMAILS], maxInstances: 5 }, async (req) => {
  need(req); const isOwner = ownerOf(req);
  if (!(isOwner && IMPORT_ENABLED.value() === true)) return { owner: isOwner };
  return { owner: true, importEnabled: true, aiEnabled: IMPORT_AI_ENABLED.value() === true, peopleEnabled: IMPORT_AI_PEOPLE_ENABLED.value() === true };
});

// My transaction history: purchases (paid, pending, not completed), credit use, refunds. Built only from my own records.
exports.myHistory = onCall({ maxInstances: 10 }, async (req) => {
  const uid = need(req);
  const mine = (col, field) => db.collection(col).where(field, '==', uid).limit(100).get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })));
  const [orders, payments, ledger, jobs, talent, apps] = await Promise.all([mine('orders', 'uid'), mine('payments', 'uid'), mine('ledger', 'uid'), mine('jobs', 'owner'), mine('talent', 'owner'), mine('applications', 'applicant')]);
  return { rows: require('./history').buildHistory({ orders, payments, ledger, jobs, talent, apps }) };
});

// Delete my data: resumes, applications, Auth user; the user doc stays as a deleted marker; ledger rows are kept, anonymised.
exports.deleteMyData = onCall({ maxInstances: 5, timeoutSeconds: 120 }, async (req) => {
  const uid = need(req);
  const me = (await db.doc(`users/${uid}`).get()).data();
  if (me && me.blocked === true) throw new HttpsError('failed-precondition', 'Your account is under review after a refund or dispute. Contact support to delete your data.');
  await importer().removeAllFor(uid); // R26: posts this account added for others, not yet taken over, go first
  const apps = await db.collection('applications').where('applicant', '==', uid).get();
  for (const d of apps.docs) await purgeApplication(d);
  await passkeys().deleteUserData(uid); // R25: passkeys die with the account
  for (const col of ['notices', 'emailQueue']) await db.doc(`${col}/${uid}`).delete(); // R28
  for (const col of ['talent', 'invites']) { // my seeker posts, and invitations sent to me
    const mine = await db.collection(col).where(col === 'talent' ? 'owner' : 'talentOwner', '==', uid).get();
    for (const r of mine.docs) await r.ref.delete();
  }
  for (const col of ['ledger', 'payments', 'orders']) {
    const rows = await db.collection(col).where('uid', '==', uid).get();
    for (const r of rows.docs) await r.ref.update({ uid: 'deleted' });
  }
  await db.doc(`users/${uid}`).set({ deleted: true, deletedAt: Date.now(), name: '', credits: 0 }, { merge: true });
  try { await admin.auth().deleteUser(uid); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
  return { ok: true, applicationsDeleted: apps.size };
});

// ---- R27 monthly spend pause (ADR 0005). The budget publishes several times a day; the next message repairs a lost one, so no retry. ----
exports.spendBudgetAlert = onMessagePublished({ topic: spendLib.TOPIC, maxInstances: 1 }, (e) => spend.onBudget(e.data.message.data));
exports.spendPauseMirror = onDocumentWritten({ document: spendLib.STATE, maxInstances: 1 }, () => spend.mirror());

// ---- R25 passkey sign-in (ADR 0003). Logic lives in passkey.js; these are thin callables. Off unless PASSKEY_ENABLED is true for this project. ----
const PK_ENABLED = defineBoolean('PASSKEY_ENABLED', { default: false });
const PK_RP_ID = defineString('PASSKEY_RP_ID', { default: '' });
const PK_ORIGIN = defineString('PASSKEY_ORIGIN', { default: '' });
const pk = require('./passkey');
let pkInstance = null;
const passkeys = () => pkInstance || (pkInstance = pk.createPasskey({
  store: pk.firestoreStore(db, admin.firestore.Timestamp), auth: admin.auth(), HttpsError,
  config: () => ({ enabled: PK_ENABLED.value() === true, rpId: PK_RP_ID.value(), origin: PK_ORIGIN.value() }),
  lib: new Proxy({}, { get: (_, name) => (...a) => require('@simplewebauthn/server')[name](...a) }), // loaded on first use only
}));
const PK_OPTS = { maxInstances: 5 };
exports.passkeyRegisterOptions = onCall(PK_OPTS, (req) => passkeys().registerOptions(req));
exports.passkeyRegisterVerify = onCall(PK_OPTS, (req) => passkeys().registerVerify(req));
exports.passkeyAuthOptions = onCall(PK_OPTS, (req) => passkeys().authOptions(req));
exports.passkeyAuthVerify = onCall(PK_OPTS, (req) => passkeys().authVerify(req));
exports.listPasskeys = onCall(PK_OPTS, (req) => passkeys().list(req));
exports.removePasskey = onCall(PK_OPTS, (req) => passkeys().remove(req));

// ---- R26 owner import (ADR 0004). Logic lives in imports.js. ----
let importerInstance = null;
const secretValue = (s) => { try { return s.value(); } catch { return ''; } }; // not every function declares every secret
const importer = () => importerInstance || (importerInstance = imports.createImports({
  db, FieldValue: admin.firestore.FieldValue, HttpsError, screenPost, cleanSkills: tal.cleanSkills,
  deleteFile: (path) => delFile(path), countJob: (tx) => stats.countJob(tx, statsRef(), statInc), afterLive: embedJob, send: imports.resendSend,
  config: () => ({ enabled: IMPORT_ENABLED.value() === true, emailEnabled: IMPORT_EMAIL_ENABLED.value() === true, anyone: IMPORT_EMAIL_ANYONE.value() === true,
    peopleEnabled: IMPORT_AI_PEOPLE_ENABLED.value() === true, owners: secretValue(OWNER_EMAILS), resendKey: secretValue(RESEND_KEY), hashKey: secretValue(IMPORT_HASH_KEY), siteUrl: seo.siteOf(SITE_URL.value()) }),
}));
let importAiInstance = null;
const importAi = () => importAiInstance || (importAiInstance = require('./import-ai').createImportAi({
  db, HttpsError, assertOpen: () => spend.assertOpen(), screenPost, cleanSkills: tal.cleanSkills,
  config: () => ({ enabled: IMPORT_ENABLED.value() === true, aiEnabled: IMPORT_AI_ENABLED.value() === true, peopleEnabled: IMPORT_AI_PEOPLE_ENABLED.value() === true, aiKey: secretValue(GEMINI_IMPORT_KEY) }),
}));
const needOwner = (req) => { const uid = need(req); if (!ownerOf(req)) throw new HttpsError('permission-denied', 'Owner only.'); return uid; };
const IMPORT_SEND = { secrets: [OWNER_EMAILS, RESEND_KEY, IMPORT_HASH_KEY, GEMINI_KEY], maxInstances: 5 };
const IMPORT_OWNER = { secrets: [OWNER_EMAILS], maxInstances: 5, timeoutSeconds: 120 };
const IMPORT_LINK = { maxInstances: 5, timeoutSeconds: 120 };
exports.createImport = onCall(IMPORT_SEND, async (req) => { const uid = needOwner(req); await spend.assertOpen(); return importer().create(uid, req.data || {}); });
exports.resendImportEmail = onCall(IMPORT_SEND, async (req) => { needOwner(req); await spend.assertOpen(); return importer().resend(req.data?.id); }); // can publish a post
exports.extractImport = onCall({ secrets: [OWNER_EMAILS, GEMINI_IMPORT_KEY], maxInstances: 3, timeoutSeconds: 90 }, async (req) => { const uid = needOwner(req); return importAi().extract(uid, req.data || {}); });
exports.listImports = onCall(IMPORT_OWNER, async (req) => { needOwner(req); return importer().list(req.data || {}); });
exports.revokeImport = onCall(IMPORT_OWNER, async (req) => { needOwner(req); return importer().revoke(req.data?.id, { suppress: req.data?.suppress === true }); });
exports.markImportBounced = onCall(IMPORT_OWNER, async (req) => { needOwner(req); return importer().bounced(req.data?.id); });
// Part 3 (claim): any signed-in member with a verified email and an active account. Works whatever the switches say; never checks the spend pause.
const IMPORT_CLAIM = { secrets: [IMPORT_HASH_KEY], maxInstances: 5, timeoutSeconds: 120 };
exports.listMyImports = onCall(IMPORT_CLAIM, async (req) => importer().listMine(need(req), req.auth.token));
exports.claimImport = onCall(IMPORT_CLAIM, async (req) => importer().claim(need(req), req.auth.token, req.data?.id));
exports.rejectImport = onCall(IMPORT_CLAIM, async (req) => importer().reject(need(req), req.auth.token, req.data?.id));
// Activity mail to the person a held application or invitation is waiting for. Both exit without a read unless the new row is held, so applying
// and inviting never depend on email. Sent only while IMPORT_EMAIL_ENABLED is true.
const IMPORT_ACTIVITY = { secrets: [OWNER_EMAILS, RESEND_KEY, IMPORT_HASH_KEY], maxInstances: 5 };
exports.notifyImportApplication = onDocumentCreated({ ...IMPORT_ACTIVITY, document: 'applications/{id}' }, async (e) => {
  const a = e.data && e.data.data(); if (a && imports.isHeld(a.jobOwner)) await importer().notifyActivity({ kind: 'application', held: a.jobOwner, dueAt: a.refundDueAt });
});
exports.notifyImportInvite = onDocumentCreated({ ...IMPORT_ACTIVITY, document: 'invites/{id}' }, async (e) => {
  const a = e.data && e.data.data(); if (a && imports.isHeld(a.talentOwner)) await importer().notifyActivity({ kind: 'invitation', held: a.talentOwner });
});
// The remove link: no sign-in, the token is the proof. These work whatever the switches say.
exports.previewImport = onCall(IMPORT_LINK, async (req) => importer().preview(req.data?.ref));
exports.removeImport = onCall(IMPORT_LINK, async (req) => importer().removeByLink(req.data?.ref));
exports.stopImportEmail = onCall(IMPORT_LINK, async (req) => importer().stopByLink(req.data?.ref));

// ---- R28 updates (ADR 0006). Logic lives in updates.js. Email is off unless UPDATE_EMAIL_ENABLED is true; the counts are always on. ----
const updatesLib = require('./updates');
const UPDATE_EMAIL_ENABLED = defineBoolean('UPDATE_EMAIL_ENABLED', { default: false });
const UPDATE_EMAIL_ANYONE = defineBoolean('UPDATE_EMAIL_ANYONE', { default: false });
// Adds to the person's count (and, while email is on, to tomorrow's email) inside the caller's transaction.
const news = (tx, event) => updatesLib.record(tx, { db, inc: statInc, queue: UPDATE_EMAIL_ENABLED.value() === true }, event);
let updatesInstance = null;
const updates = () => updatesInstance || (updatesInstance = updatesLib.createUpdates({
  db, FieldValue: admin.firestore.FieldValue, HttpsError, send: imports.resendSend, getUser: (uid) => admin.auth().getUser(uid),
  config: () => ({ enabled: UPDATE_EMAIL_ENABLED.value() === true, anyone: UPDATE_EMAIL_ANYONE.value() === true,
    owners: secretValue(OWNER_EMAILS), resendKey: secretValue(RESEND_KEY), hashKey: secretValue(IMPORT_HASH_KEY), siteUrl: seo.siteOf(SITE_URL.value()) }),
}));
// The stop link in every update email: no sign-in.
exports.stopUpdateEmail = onCall({ secrets: [IMPORT_HASH_KEY], maxInstances: 5 }, async (req) => updates().stopByLink(req.data?.ref));

// ---- R22 automated employer outreach (ADR 0007). Logic lives in outreach.js. Off unless OUTREACH_ENABLED is true AND the owner has approved the templates hash. ----
const OUTREACH_ENABLED = defineBoolean('OUTREACH_ENABLED', { default: false });
const OUTREACH_SMTP_USER = defineSecret('OUTREACH_SMTP_USER');
const OUTREACH_SMTP_PASSWORD = defineSecret('OUTREACH_SMTP_PASSWORD');
const OUTREACH_SMTP_HOST = defineString('OUTREACH_SMTP_HOST', { default: 'smtp.gmail.com' });
const OUTREACH_SMTP_PORT = defineString('OUTREACH_SMTP_PORT', { default: '465' });
let outreachInstance = null;
const outreach = () => outreachInstance || (outreachInstance = require('./outreach').createOutreach({
  db, HttpsError,
  config: () => ({ enabled: OUTREACH_ENABLED.value() === true, hashKey: secretValue(IMPORT_HASH_KEY), smtpUser: secretValue(OUTREACH_SMTP_USER), smtpPassword: secretValue(OUTREACH_SMTP_PASSWORD),
    host: OUTREACH_SMTP_HOST.value(), port: Number(OUTREACH_SMTP_PORT.value()) || 465 }),
  // TLS only: implicit TLS on 465, or STARTTLS that must succeed on 587. One connection, no pooling, 30 s timeouts.
  makeTransport: (c) => require('nodemailer').createTransport({ host: c.host, port: c.port, secure: c.port === 465, requireTLS: true, pool: false, auth: { user: c.smtpUser, pass: c.smtpPassword },
    connectionTimeout: 30000, greetingTimeout: 30000, socketTimeout: 30000, tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true }, disableFileAccess: true, disableUrlAccess: true }),
}));
exports.sendOutreach = onSchedule({ schedule: '0 10 * * 1-5', timeZone: 'Asia/Kolkata', secrets: [OUTREACH_SMTP_USER, OUTREACH_SMTP_PASSWORD, IMPORT_HASH_KEY], maxInstances: 1, timeoutSeconds: 540 }, async () => {
  try { await outreach().housekeeping(); } catch (e) { console.error('OUTREACH HOUSEKEEPING FAILED'); } // retention runs even while sending is off
  try { await outreach().run(); } catch (e) { console.error('OUTREACH RUN FAILED'); } // never log e: SMTP errors can carry an address
});
const OUTREACH_OWNER = { secrets: [OWNER_EMAILS, IMPORT_HASH_KEY], maxInstances: 1, timeoutSeconds: 120 };
exports.importOutreachBatch = onCall(OUTREACH_OWNER, async (req) => { needOwner(req); return outreach().importBatch(req.data || {}); });
exports.markOptOut = onCall(OUTREACH_OWNER, async (req) => { needOwner(req); return outreach().markOptOut(req.data || {}); });
exports.markBounce = onCall(OUTREACH_OWNER, async (req) => { needOwner(req); return outreach().markBounce(req.data || {}); });
exports.markComplaint = onCall(OUTREACH_OWNER, async (req) => { needOwner(req); return outreach().markComplaint(req.data || {}); });
exports.setOutreachApproval = onCall(OUTREACH_OWNER, async (req) => { needOwner(req); return outreach().setApproval(req.data || {}); });
exports.setOutreachPaused = onCall(OUTREACH_OWNER, async (req) => { needOwner(req); return outreach().setPaused(req.data || {}); });
exports.outreachStatus = onCall(OUTREACH_OWNER, async (req) => { needOwner(req); return outreach().status(); }); // counts and the templates hash only

// Orphans: uploads older than 2 days that no job (jdPath) or application (resumePath) points at.
exports.cleanOrphanFiles = onSchedule({ schedule: 'every 24 hours', maxInstances: 1, timeoutSeconds: 540, memory: '512MiB' }, async () => {
  // R26 housekeeping: stale pending posts, interrupted removals, addresses past 90 days, records past 12 months.
  try { await importAi().housekeeping(); } catch (e) { console.error('IMPORT AI HOUSEKEEPING FAILED'); } // AI records past 12 months
  try { const r = await importer().housekeeping(); console.log('import housekeeping', r.done, 'failed', r.failures); } catch (e) { console.error('IMPORT HOUSEKEEPING FAILED'); }
  const ref = new Set();
  (await db.collection('jobs').select('jdPath').get()).forEach((d) => d.data().jdPath && ref.add(d.data().jdPath));
  (await db.collection('applications').select('resumePath').get()).forEach((d) => d.data().resumePath && ref.add(d.data().resumePath));
  const files = [];
  for (const prefix of ['jd/', 'resumes/']) {
    const [list] = await bucket().getFiles({ prefix });
    list.forEach((f) => files.push({ name: f.name, created: Date.parse(f.metadata.timeCreated) }));
  }
  const orphans = life.selectOrphans(files, ref).slice(0, life.POLICY.batch);
  for (const name of orphans) await delFile(name);
  console.log('cleanOrphanFiles deleted', orphans.length);
});
