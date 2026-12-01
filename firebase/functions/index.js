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

// Keep in sync with public/js/pricing.js. Amounts are in the currency's major unit.
const PACKS = {
  INR: [{ credits: 1, price: 10 }, { credits: 5, price: 45 }, { credits: 20, price: 160 }],
  USD: [{ credits: 10, price: 3 }, { credits: 30, price: 8 }],
  EUR: [{ credits: 10, price: 3 }, { credits: 30, price: 8 }],
  GBP: [{ credits: 10, price: 2.5 }, { credits: 30, price: 7 }],
  AED: [{ credits: 10, price: 11 }, { credits: 30, price: 30 }],
};
const need = (c) => { if (!c.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); return c.auth.uid; };
const str = (v, max) => String(v || '').trim().slice(0, max);

async function spendCredit(tx, uid, role) {
  const ref = db.doc(`users/${uid}`); const snap = await tx.get(ref);
  if (!snap.exists || snap.data().role !== role) throw new HttpsError('permission-denied', 'Wrong role.');
  if (snap.data().credits < 1) throw new HttpsError('failed-precondition', 'NO_CREDITS');
  tx.update(ref, { credits: admin.firestore.FieldValue.increment(-1) });
  return snap.data();
}

exports.createJob = onCall(async (req) => {
  const uid = need(req); const d = req.data || {};
  const title = str(d.title, 80), location = str(d.location, 80), description = str(d.description, 280);
  if (!title || !location) throw new HttpsError('invalid-argument', 'Title and location are required.');
  const jdPath = d.jdPath && String(d.jdPath).startsWith(`jd/${uid}/`) ? String(d.jdPath) : null;
  const ref = db.collection('jobs').doc();
  await db.runTransaction(async (tx) => {
    const u = await spendCredit(tx, uid, 'poster');
    tx.set(ref, { owner: uid, ownerName: u.name, title, location, currency: str(d.currency, 3), current: Number(d.current) || 0,
      expected: Number(d.expected) || 0, description, jdPath, open: true, created: Date.now() });
  });
  return { id: ref.id };
});

exports.applyToJob = onCall(async (req) => {
  const uid = need(req); const { jobId, resumePath, note } = req.data || {};
  if (!String(resumePath || '').startsWith(`resumes/${uid}/`)) throw new HttpsError('invalid-argument', 'Attach your resume.');
  const jobRef = db.doc(`jobs/${jobId}`); const appRef = db.doc(`applications/${jobId}_${uid}`); // one application per job per user
  await db.runTransaction(async (tx) => {
    const [job, existing] = await Promise.all([tx.get(jobRef), tx.get(appRef)]);
    if (!job.exists || !job.data().open) throw new HttpsError('failed-precondition', 'This job is no longer open.');
    if (existing.exists) throw new HttpsError('already-exists', 'You already applied to this job.');
    const u = await spendCredit(tx, uid, 'seeker');
    tx.set(appRef, { jobId, jobTitle: job.data().title, jobOwner: job.data().owner, applicant: uid, applicantName: u.name,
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

exports.createOrder = onCall({ secrets: [RZP_KEY_ID, RZP_KEY_SECRET] }, async (req) => {
  const uid = need(req); const { currency, packIndex } = req.data || {};
  const pack = PACKS[currency]?.[packIndex]; if (!pack) throw new HttpsError('invalid-argument', 'Unknown pack.');
  const Razorpay = require('razorpay'); const rz = new Razorpay({ key_id: RZP_KEY_ID.value(), key_secret: RZP_KEY_SECRET.value() });
  const order = await rz.orders.create({ amount: Math.round(pack.price * 100), currency, notes: { uid, credits: String(pack.credits) } });
  return { orderId: order.id, keyId: RZP_KEY_ID.value(), amount: order.amount, currency };
});

// Credits are added here, from Razorpay's signed webhook, so closing the browser mid-payment never loses a purchase.
exports.razorpayWebhook = onRequest({ secrets: [RZP_WEBHOOK_SECRET] }, async (req, res) => {
  const sig = req.get('x-razorpay-signature') || '';
  const expected = crypto.createHmac('sha256', RZP_WEBHOOK_SECRET.value()).update(req.rawBody).digest('hex');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return res.status(400).send('bad signature');
  if (req.body.event !== 'payment.captured') return res.send('ignored');
  const p = req.body.payload.payment.entity; const { uid, credits } = p.notes || {};
  if (!uid || !Number(credits)) return res.send('no notes');
  const payRef = db.doc(`payments/${p.id}`);
  await db.runTransaction(async (tx) => {
    if ((await tx.get(payRef)).exists) return; // idempotent: Razorpay may retry
    tx.set(payRef, { uid, credits: Number(credits), amount: p.amount, currency: p.currency, at: Date.now() });
    tx.update(db.doc(`users/${uid}`), { credits: admin.firestore.FieldValue.increment(Number(credits)) });
  });
  res.send('ok');
});
