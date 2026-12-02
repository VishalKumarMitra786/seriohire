// Cloud Functions: all paid writes happen here so credits cannot be faked from the browser.
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const crypto = require('crypto');
admin.initializeApp();
const db = admin.firestore();

const RZP_KEY_ID = defineSecret('RAZORPAY_KEY_ID');
const RZP_KEY_SECRET = defineSecret('RAZORPAY_KEY_SECRET');
const RZP_WEBHOOK_SECRET = defineSecret('RAZORPAY_WEBHOOK_SECRET');
const GEMINI_KEY = defineSecret('GEMINI_API_KEY');

const search = require('./search');
const { packFor, verifyWebhookSignature, creditsForPayment, recordPayment } = require('./payments');
const need = (c) => { if (!c.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); return c.auth.uid; };
const DAY = 864e5, LIMITS = { postsPerDay: 5, appsPerDay: 20, jobDays: 30, reportsToHide: 3 };
// Same rules as public/js/store.js. Keep conversations on the platform: no links, emails or phone numbers.
function screenText(t) {
  if (/https?:\/\/|www\.|\b[\w-]+\.(com|in|io|org|app|dev|xyz)\b/i.test(t)) return 'Links are not allowed. Describe the role in plain text or attach a JD file.';
  if (/[\w.+-]+@[\w-]+\.\w+/.test(t)) return 'Email addresses are not allowed.';
  if (/(\+?\d[\s-]?){10,}/.test(t)) return 'Phone numbers are not allowed.';
  return '';
}
const countSince = async (col, field, uid) => (await db.collection(col).where(field, '==', uid).where('created', '>', Date.now() - DAY).count().get()).data().count;
// Display names are copied onto public pages, so they get the same screening as other text.
const safeName = (n) => (screenText(String(n || '')) ? 'Member' : str(n, 60));
const str = (v, max) => String(v || '').trim().slice(0, max);

async function spendCredit(tx, uid, role) {
  const ref = db.doc(`users/${uid}`); const snap = await tx.get(ref);
  if (!snap.exists || snap.data().role !== role) throw new HttpsError('permission-denied', 'Wrong role.');
  if (snap.data().credits < 1) throw new HttpsError('failed-precondition', 'NO_CREDITS');
  tx.update(ref, { credits: admin.firestore.FieldValue.increment(-1) });
  return snap.data();
}

exports.createJob = onCall({ secrets: [GEMINI_KEY], maxInstances: 10 }, async (req) => {
  const uid = need(req); const d = req.data || {};
  const title = str(d.title, 80), location = str(d.location, 80), description = str(d.description, 280);
  if (!title || !location) throw new HttpsError('invalid-argument', 'Title and location are required.');
  const bad = screenText(`${title} ${location} ${description}`); if (bad) throw new HttpsError('invalid-argument', bad);
  if (await countSince('jobs', 'owner', uid) >= LIMITS.postsPerDay) throw new HttpsError('resource-exhausted', `Daily limit reached: ${LIMITS.postsPerDay} job posts per 24 hours.`);
  const jdPath = d.jdPath && String(d.jdPath).startsWith(`jd/${uid}/`) ? String(d.jdPath) : null;
  const ref = db.collection('jobs').doc();
  await db.runTransaction(async (tx) => {
    const u = await spendCredit(tx, uid, 'poster');
    tx.set(ref, { owner: uid, ownerName: safeName(u.name), title, location, currency: str(d.currency, 3), current: Number(d.current) || 0,
      expected: Number(d.expected) || 0, description, jdPath, open: true, created: Date.now(), expires: Date.now() + LIMITS.jobDays * DAY, reporters: [] });
  });
  // Embed once at write time. Best effort: a failure never blocks or refunds a paid post; search falls back to keywords.
  try {
    const vec = await search.geminiEmbed(search.jobText({ title, location, description }), GEMINI_KEY.value());
    await ref.update({ embedding: admin.firestore.FieldValue.vector(vec) });
  } catch (e) { console.warn('embed skipped', ref.id, e.message); }
  return { id: ref.id };
});

exports.applyToJob = onCall(async (req) => {
  const uid = need(req); const { jobId, resumePath, note } = req.data || {};
  if (!String(resumePath || '').startsWith(`resumes/${uid}/`)) throw new HttpsError('invalid-argument', 'Attach your resume.');
  const badNote = screenText(String(note || '')); if (badNote) throw new HttpsError('invalid-argument', badNote);
  if (await countSince('applications', 'applicant', uid) >= LIMITS.appsPerDay) throw new HttpsError('resource-exhausted', `Daily limit reached: ${LIMITS.appsPerDay} applications per 24 hours.`);
  const jobRef = db.doc(`jobs/${jobId}`); const appRef = db.doc(`applications/${jobId}_${uid}`); // one application per job per user
  await db.runTransaction(async (tx) => {
    const [job, existing] = await Promise.all([tx.get(jobRef), tx.get(appRef)]);
    if (!job.exists || !job.data().open || job.data().expires < Date.now()) throw new HttpsError('failed-precondition', 'This job is no longer open.');
    if (existing.exists) throw new HttpsError('already-exists', 'You already applied to this job.');
    const u = await spendCredit(tx, uid, 'seeker');
    tx.set(appRef, { jobId, jobTitle: job.data().title, jobOwner: job.data().owner, applicant: uid, applicantName: safeName(u.name),
      resumePath, note: str(note, 200), status: 'applied', created: Date.now(), updated: Date.now() });
  });
  return { ok: true };
});

// Short-lived signed link to a resume. Only the applicant or the job owner may ask.
exports.getFileUrl = onCall(async (req) => {
  const uid = need(req); const snap = await db.doc(`applications/${req.data?.applicationId}`).get();
  if (!snap.exists || ![snap.data().applicant, snap.data().jobOwner].includes(uid)) throw new HttpsError('permission-denied', 'Not allowed.');
  const [url] = await admin.storage().bucket().file(snap.data().resumePath).getSignedUrl({ action: 'read', expires: Date.now() + 10 * 60 * 1000 });
  return { url };
});

exports.createOrder = onCall({ secrets: [RZP_KEY_ID, RZP_KEY_SECRET], maxInstances: 5 }, async (req) => {
  const uid = need(req); const { currency, packIndex } = req.data || {};
  const pack = packFor(currency, packIndex); if (!pack) throw new HttpsError('invalid-argument', 'Unknown pack.');
  if (!(await db.doc(`users/${uid}`).get()).exists) throw new HttpsError('failed-precondition', 'Finish sign-up first.');
  const Razorpay = require('razorpay'); const rz = new Razorpay({ key_id: RZP_KEY_ID.value(), key_secret: RZP_KEY_SECRET.value() });
  const order = await rz.orders.create({ amount: pack.amount, currency, notes: { uid, credits: String(pack.credits) } });
  // Server-only record: the webhook reads who paid and for what from here, not from anything the browser can influence.
  await db.doc(`orders/${order.id}`).set({ uid, credits: pack.credits, amount: pack.amount, currency, created: Date.now() });
  return { orderId: order.id, keyId: RZP_KEY_ID.value(), amount: order.amount, currency };
});

// Credits are added here, from Razorpay's signed webhook, so closing the browser mid-payment never loses a purchase.
exports.razorpayWebhook = onRequest({ secrets: [RZP_WEBHOOK_SECRET], maxInstances: 5 }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).send('POST only');
  if (!verifyWebhookSignature(req.rawBody, req.get('x-razorpay-signature'), RZP_WEBHOOK_SECRET.value())) return res.status(400).send('bad signature');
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
const live = () => db.collection('jobs').where('open', '==', true).where('expires', '>', Date.now());
const cache = (res) => res.set('Cache-Control', 'public, max-age=300, s-maxage=3600');
exports.jobPage = onRequest(async (req, res) => {
  const m = req.path.match(/^\/jobs\/([A-Za-z0-9]+)/); const snap = m && await db.doc(`jobs/${m[1]}`).get();
  const j = snap?.exists && { id: snap.id, ...snap.data() };
  if (!j || !j.open || j.expires < Date.now()) return res.status(410).send('This job is no longer available.'); // 410 tells Google to drop it
  cache(res); res.type('html').send(seo.renderJob(j));
});
exports.jobsIndex = onRequest(async (req, res) => {
  const s = await live().orderBy('expires').limit(100).get(); const jobs = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.created - a.created);
  cache(res); res.type('html').send(seo.renderIndex(jobs));
});
exports.sitemap = onRequest(async (req, res) => {
  const s = await live().orderBy('expires').limit(5000).get();
  cache(res); res.type('xml').send(seo.renderSitemap(s.docs.map(d => ({ id: d.id, ...d.data() }))));
});
