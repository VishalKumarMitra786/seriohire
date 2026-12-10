'use strict';
// R23 public counters (ADR 0002). Pure logic, no Firebase imports, so it is unit tested without emulators.
// stats/public = { jobsPosted, applicants, offersMade, updated }. Counters only ever go up; every increment is +1 (or the backfill total),
// done with a blind increment inside the same transaction as the action that earns it.
const STATUSES = ['applied', 'shortlisted', 'interview', 'offered', 'rejected'];
const PAGE = 500;

const validStatus = (s) => typeof s === 'string' && STATUSES.includes(s);
const validAppId = (s) => typeof s === 'string' && s.length > 0 && s.length <= 200 && !s.includes('/');

// Called inside the createJob transaction, only after the scam screen and the credit step passed.
function countJob(tx, statsRef, inc, now = Date.now()) {
  tx.set(statsRef, { jobsPosted: inc(1), updated: now }, { merge: true });
}

// Records the first time an application reaches Offered. The flag is read and written in the caller's transaction,
// so retries, double clicks and offered -> rejected -> offered cannot count twice. Returns true if it counted.
function countOfferOnce(tx, { appRef, statsRef, inc }, app, now, offeredAt = now) {
  if (app.offerCounted === true) return false;
  tx.update(appRef, { offerCounted: true, offeredAt });
  tx.set(statsRef, { offersMade: inc(1), updated: now }, { merge: true });
  return true;
}

// Counts a person the first time they apply. The flag lives on users/{uid}, which the browser cannot write, and is read in the
// caller's transaction, so retries and later applications add nothing. It survives purged applications and account deletion.
function countApplicantOnce(tx, { userRef, statsRef, inc }, user, now = Date.now()) {
  if (user.applicantCounted === true) return false;
  tx.update(userRef, { applicantCounted: true });
  tx.set(statsRef, { applicants: inc(1), updated: now }, { merge: true });
  return true;
}

// The setApplicationStatus transaction body. fail(code, message) builds the caller's error type.
async function changeStatus(tx, { appRef, statsRef, inc, fail }, { uid, status }, now = Date.now()) {
  const snap = await tx.get(appRef);
  // One answer for "missing" and "not yours", so ids cannot be probed.
  if (!snap.exists || !uid || snap.data().jobOwner !== uid) throw fail('permission-denied', 'Not allowed.');
  const app = snap.data();
  tx.update(appRef, { status, updated: now });
  const counted = status === 'offered' ? countOfferOnce(tx, { appRef, statsRef, inc }, app, now) : false;
  return { counted, changed: app.status !== status, applicant: app.applicant }; // R28: who to tell, and only when it moved
}

// Backfill: one small transaction per application, still offered and not yet counted. Does not touch status.
async function backfillOffer(tx, deps, now = Date.now()) {
  const snap = await tx.get(deps.appRef);
  if (!snap.exists) return false;
  const app = snap.data();
  if (app.status !== 'offered') return false;
  return countOfferOnce(tx, deps, app, now, Number.isFinite(app.updated) ? app.updated : now);
}

// Backfill: one small transaction per person who has an application; the same flag makes it exactly-once, with no marker.
async function backfillApplicant(tx, deps, now = Date.now()) {
  const snap = await tx.get(deps.userRef);
  return snap.exists ? countApplicantOnce(tx, deps, snap.data(), now) : false;
}

// Jobs step, guarded by the marker so a second run adds nothing. Additive, so live posts are never overwritten.
async function backfillJobs(tx, { markerRef, statsRef, inc }, { jobs, cutoff }, now = Date.now()) {
  if ((await tx.get(markerRef)).exists) return false;
  tx.set(markerRef, { done: true, cutoff, jobs, at: now });
  tx.set(statsRef, { jobsPosted: inc(jobs), updated: now }, { merge: true });
  return true;
}

const validCutoff = (c, now = Date.now()) => Number.isSafeInteger(c) && c > 0 && c <= now + 6e4;

module.exports = { STATUSES, PAGE, validStatus, validAppId, validCutoff, countJob, countOfferOnce, countApplicantOnce, changeStatus, backfillOffer, backfillApplicant, backfillJobs };
