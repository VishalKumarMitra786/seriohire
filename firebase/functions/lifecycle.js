// Pure refund, dispute, retention and cleanup logic (no Firebase imports) so it is unit tested without emulators.
const DAY = 864e5;
const POLICY = { refundAfterDays: 14, retentionDays: 90, orphanDays: 2, batch: 500 };

// ---- R10 response guarantee ----
// An application earns a refund when nobody has acted on it for more than 14 days and it was not refunded yet.
function refundEligible(app, now = Date.now(), days = POLICY.refundAfterDays) {
  return !!app && app.status === 'applied' && app.refunded !== true && app.free !== true && Number.isFinite(app.created) && now - app.created > days * DAY;
}

// Idempotent: re-checks the application inside the transaction, so a second run (or a concurrent one) refunds nothing.
// refs: { appRef, userRef, ledgerRef }. Returns true if a credit was refunded.
async function refundApplication(tx, { appRef, userRef, ledgerRef, inc }, now = Date.now()) {
  const app = await tx.get(appRef);
  if (!app.exists || !refundEligible(app.data(), now)) return false;
  const user = await tx.get(userRef);
  tx.update(appRef, { refunded: true, refundedAt: now });
  if (user.exists) { // a deleted account has nothing to credit, but the application is still closed out
    tx.update(userRef, { credits: inc(1) });
    tx.set(ledgerRef, { uid: app.data().applicant, delta: 1, reason: 'no-response-refund', applicationId: appRef.id, at: now });
  }
  return true;
}

// ---- Razorpay refunds and disputes ----
// Credits to take back for a refund/dispute of `amount` on a payment of `payAmount` that granted `credits`.
// Proportional, rounded up (never under-reverse), capped at what is still outstanding on that payment.
function creditsToReverse({ credits, amount: payAmount, reversedCredits = 0 }, amount) {
  if (!(credits > 0) || !(payAmount > 0) || !(amount > 0)) return 0;
  const want = amount >= payAmount ? credits : Math.ceil((credits * amount) / payAmount);
  return Math.max(0, Math.min(want, credits - reversedCredits));
}

// Normalises the webhook event into { kind, id, paymentId, amount } or null when we do not handle it.
function reversalFromEvent(body) {
  const ev = body && body.event, pl = (body && body.payload) || {};
  const kinds = { 'refund.processed': ['refund', pl.refund], 'payment.dispute.created': ['dispute', pl.dispute], 'payment.dispute.lost': ['dispute', pl.dispute] };
  const hit = kinds[ev]; const e = hit && hit[1] && hit[1].entity;
  if (!e || !e.id || !e.payment_id) return null;
  return { kind: hit[0], event: ev, id: String(e.id), paymentId: String(e.payment_id), amount: Number(e.amount) || 0 };
}

// Idempotent per refund/dispute id (refRef = refunds/{id}). A dispute that is created and later lost reverses once,
// because `reversedCredits` on the payment caps the total at what the purchase granted.
// Returns { applied: credits taken back, blocked } or { applied: 0, skipped: reason }.
async function reversePayment(tx, { refRef, payRef, userRefFor, ledgerRef, inc }, rev, now = Date.now()) {
  if ((await tx.get(refRef)).exists) return { applied: 0, skipped: 'duplicate' };
  const pay = await tx.get(payRef);
  if (!pay.exists) return { applied: 0, retry: true, skipped: 'payment not recorded yet' }; // capture may arrive later: caller answers 5xx so Razorpay retries
  if (!pay.data().uid || pay.data().status === 'unmatched' || pay.data().status === 'duplicate-paid' || pay.data().uid === 'deleted') {
    tx.set(refRef, { kind: rev.kind, paymentId: rev.paymentId, status: 'no-credit-granted', at: now });
    return { applied: 0, skipped: 'no credits were granted for this payment' };
  }
  const p = pay.data(); const n = creditsToReverse(p, rev.amount);
  const userRef = userRefFor(p.uid);
  const user = await tx.get(userRef);
  const balance = user.exists ? Number(user.data().credits) || 0 : 0;
  const blocked = user.exists && n > 0 && balance - n < 0;
  tx.set(refRef, { kind: rev.kind, paymentId: rev.paymentId, uid: p.uid, amount: rev.amount, credits: n, at: now });
  if (n > 0) {
    tx.update(payRef, { reversedCredits: (p.reversedCredits || 0) + n });
    tx.set(ledgerRef, { uid: p.uid, delta: -n, reason: rev.kind === 'refund' ? 'payment-refund' : 'payment-dispute', paymentId: rev.paymentId, refId: rev.id, at: now });
    if (user.exists) tx.update(userRef, blocked ? { credits: inc(-n), blocked: true } : { credits: inc(-n) });
  }
  return { applied: n, blocked };
}

// spendCredit calls this: blocked users (credits went negative after a refund/dispute) cannot spend until support clears them.
function spendBlock(user) {
  if (user && user.blocked === true) return 'ACCOUNT_BLOCKED';
  if (user && user.deleted === true) return 'ACCOUNT_DELETED';
  return '';
}

// ---- R12 retention ----
// When the job stopped taking applications: the earlier of expiry and closure (closedAt is stamped by a trigger).
function jobEndedAt(job) {
  if (!job) return 0; // job document gone: treat as long ended
  const t = [job.expires, job.closedAt].filter((x) => Number.isFinite(x));
  return t.length ? Math.min(...t) : Infinity;
}
function retentionDue(job, now = Date.now(), days = POLICY.retentionDays) {
  return now - jobEndedAt(job) > days * DAY;
}
// Trigger helper: stamp closedAt the first time a job flips from open to closed.
function shouldStampClosed(before, after) {
  return !!before && !!after && before.open === true && after.open === false && !after.closedAt;
}

// ---- orphan cleanup ----
// files: [{ name, created (ms) }]. referenced: Set of paths that a job (jdPath) or application (resumePath) points at.
function selectOrphans(files, referenced, now = Date.now(), days = POLICY.orphanDays) {
  return files.filter((f) => /^(jd|resumes)\//.test(f.name) && !f.name.endsWith('/') && Number.isFinite(f.created)
    && now - f.created > days * DAY && !referenced.has(f.name)).map((f) => f.name);
}

module.exports = { DAY, POLICY, refundEligible, refundApplication, creditsToReverse, reversalFromEvent, reversePayment, spendBlock,
  jobEndedAt, retentionDue, shouldStampClosed, selectOrphans };
