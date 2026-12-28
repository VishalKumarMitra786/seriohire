// Runs against the Firestore emulator: npm run test:rules (needs Java 21 and network for the emulator download).
import test, { before, after, beforeEach } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, increment, collection, query, where, orderBy } from 'firebase/firestore';

let env;
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-seriohire', firestore: { rules: fs.readFileSync('firebase/firestore.rules', 'utf8') } }); });
after(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

const as = (uid) => env.authenticatedContext(uid).firestore();
const seed = (fn) => env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));
const now = Date.now();
const job = (o = {}) => ({ owner: 'bob', ownerName: 'Bob', title: 'Dev', location: 'Pune', currency: 'INR', current: 1, expected: 2, description: 'x', open: true, created: now, expires: now + 1e6, ...o });
const app = (o = {}) => ({ jobId: 'j1', jobOwner: 'bob', applicant: 'alice', applicantName: 'A', resumePath: 'resumes/alice/r.pdf', note: '', status: 'applied', created: now, updated: now, ...o });

test('R7 users: create own profile with 0 credits and a valid role only', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice'), { name: 'A', role: 'member', credits: 0, currency: 'INR' }));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { name: 'A', role: 'member', credits: 5, currency: 'INR' }));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { name: 'A', role: 'admin', credits: 0, currency: 'INR' }));
  await assertFails(setDoc(doc(as('alice'), 'users/bob'), { name: 'B', role: 'member', credits: 0, currency: 'INR' }));
});

test('R4 users cannot change their own credits or role, but can rename', async () => {
  await seed((db) => setDoc(doc(db, 'users/alice'), { name: 'A', role: 'member', credits: 0, currency: 'INR' }));
  await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { credits: 99 }));
  await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { role: 'seeker' }));
  await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { name: 'Alice' }));
  await assertFails(getDoc(doc(as('carol'), 'users/alice')));
});

test('R8 jobs: public can read open jobs only (expiry is enforced by the functions and the list query); owner can read closed; clients cannot create', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'jobs/open'), job()); await setDoc(doc(db, 'jobs/closed'), job({ open: false }));
    
  });
  await assertSucceeds(getDoc(doc(as('alice'), 'jobs/open')));
  await assertFails(getDoc(doc(as('alice'), 'jobs/closed')));
  await assertSucceeds(getDoc(doc(as('bob'), 'jobs/closed')));
  await assertFails(setDoc(doc(as('bob'), 'jobs/new'), job()));
});

test('R6 jobs: owner can only toggle open', async () => {
  await seed((db) => setDoc(doc(db, 'jobs/j1'), job()));
  await assertSucceeds(updateDoc(doc(as('bob'), 'jobs/j1'), { open: false }));
  await assertFails(updateDoc(doc(as('bob'), 'jobs/j1'), { title: 'Hacked' }));
  await assertFails(updateDoc(doc(as('alice'), 'jobs/j1'), { open: false }));
});

test('R2 R3 R23 applications: visible to applicant and job owner only; nobody can write one from the browser', async () => {
  await seed((db) => setDoc(doc(db, 'applications/j1_alice'), app()));
  await assertSucceeds(getDoc(doc(as('alice'), 'applications/j1_alice')));
  await assertSucceeds(getDoc(doc(as('bob'), 'applications/j1_alice')));
  await assertFails(getDoc(doc(as('carol'), 'applications/j1_alice')));
  await assertFails(setDoc(doc(as('alice'), 'applications/j2_alice'), app({ jobId: 'j2' })));
  await assertFails(updateDoc(doc(as('alice'), 'applications/j1_alice'), { status: 'offered', updated: now }));
  // R23: the job owner can no longer change the status directly (setApplicationStatus does it and counts offers once).
  await assertFails(updateDoc(doc(as('bob'), 'applications/j1_alice'), { status: 'interview', updated: now + 1 }));
  await assertFails(updateDoc(doc(as('bob'), 'applications/j1_alice'), { status: 'offered', updated: now + 1 }));
  await assertFails(updateDoc(doc(as('bob'), 'applications/j1_alice'), { note: 'edited', updated: now + 3 }));
  await assertFails(deleteDoc(doc(as('bob'), 'applications/j1_alice')));
  await assertFails(deleteDoc(doc(as('alice'), 'applications/j1_alice')));
  await assertSucceeds(getDoc(doc(as('bob'), 'applications/j1_alice')));
  await assertSucceeds(getDoc(doc(as('alice'), 'applications/j1_alice')));
});

test('R23 the job owner can never write offerCounted or offeredAt (or anything else) on an application', async () => {
  await seed((db) => setDoc(doc(db, 'applications/j1_alice'), app({ offerCounted: true, offeredAt: now })));
  for (const patch of [{ offerCounted: false }, { offeredAt: 1 }, { offerCounted: true, offeredAt: 2 }, { status: 'offered', offerCounted: true }])
    await assertFails(updateDoc(doc(as('bob'), 'applications/j1_alice'), patch));
  await assertFails(updateDoc(doc(as('alice'), 'applications/j1_alice'), { offerCounted: false }));
  await assertFails(setDoc(doc(as('bob'), 'applications/j9_alice'), app({ offerCounted: true })));
});

test('R23 no browser can set the applicant flag that guards the applicants counter', async () => {
  const mine = () => doc(as('alice'), 'users/alice');
  await assertFails(setDoc(mine(), { name: 'Alice', role: 'member', credits: 0, applicantCounted: false }));
  await seed(async (db) => { await setDoc(doc(db, 'users/alice'), { name: 'Alice', role: 'member', credits: 0, applicantCounted: true }); });
  await assertFails(updateDoc(mine(), { applicantCounted: false }));
  await assertFails(setDoc(mine(), { name: 'Alice', role: 'member', credits: 0 })); // overwriting would drop the flag
  await assertFails(deleteDoc(mine()));
});

test('R23 stats/public is readable by anyone (one document), and nothing else in stats or statsMeta is', async () => {
  await seed(async (db) => { await setDoc(doc(db, 'stats/public'), { jobsPosted: 3, offersMade: 1, updated: now }); await setDoc(doc(db, 'stats/other'), { jobsPosted: 1 }); await setDoc(doc(db, 'statsMeta/backfill'), { done: true }); });
  await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'stats/public')));
  await assertSucceeds(getDoc(doc(as('alice'), 'stats/public')));
  await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'stats')));
  await assertFails(getDocs(collection(as('alice'), 'stats')));
  await assertFails(getDoc(doc(as('alice'), 'stats/other')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'stats/other')));
  await assertFails(getDoc(doc(as('alice'), 'statsMeta/backfill')));
  await assertFails(getDocs(collection(as('alice'), 'statsMeta')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'statsMeta/backfill')));
});

test('R23 no browser can create, change or delete the counters (anonymous, member, job owner)', async () => {
  await seed(async (db) => { await setDoc(doc(db, 'stats/public'), { jobsPosted: 3, offersMade: 1, updated: now }); await setDoc(doc(db, 'jobs/j1'), job()); });
  for (const ctx of [env.unauthenticatedContext().firestore(), as('alice'), as('bob')]) {
    await assertFails(setDoc(doc(ctx, 'stats/public'), { jobsPosted: 999999, offersMade: 999999 }));
    await assertFails(setDoc(doc(ctx, 'stats/public'), { jobsPosted: 999999 }, { merge: true }));
    await assertFails(updateDoc(doc(ctx, 'stats/public'), { jobsPosted: 999999 }));
    await assertFails(updateDoc(doc(ctx, 'stats/public'), { offersMade: increment(1) }));
    await assertFails(updateDoc(doc(ctx, 'stats/public'), { applicants: increment(1) }));
    await assertFails(deleteDoc(doc(ctx, 'stats/public')));
    await assertFails(setDoc(doc(ctx, 'stats/other'), { jobsPosted: 1 }));
    await assertFails(setDoc(doc(ctx, 'statsMeta/backfill'), { done: false }));
    await assertFails(deleteDoc(doc(ctx, 'statsMeta/backfill')));
  }
  const s = await assertSucceeds(getDoc(doc(as('alice'), 'stats/public')));
  if (s.data().jobsPosted !== 3 || s.data().offersMade !== 1) throw new Error('counters changed');
});

test('R4 payments collection is closed to every client', async () => {
  await seed((db) => setDoc(doc(db, 'payments/p1'), { uid: 'alice', credits: 1 }));
  await assertFails(getDoc(doc(as('alice'), 'payments/p1')));
  await assertFails(setDoc(doc(as('alice'), 'payments/p2'), { uid: 'alice', credits: 100 }));
});

test('B1 the home-page list query (open == true, expires > client clock) is allowed, even with a skewed clock', async () => {
  await seed(async (db) => { await setDoc(doc(db, 'jobs/open'), job()); await setDoc(doc(db, 'jobs/closed'), job({ open: false })); });
  const list = (skew) => getDocs(query(collection(as('alice'), 'jobs'), where('open', '==', true), where('expires', '>', Date.now() + skew), orderBy('expires')));
  const s = await assertSucceeds(list(0)); if (s.size !== 1) throw new Error(`expected 1 open job, got ${s.size}`);
  await assertSucceeds(list(-36e5)); await assertSucceeds(list(36e5)); // clock an hour off either way
  await assertFails(getDocs(collection(as('alice'), 'jobs'))); // an unfiltered list would expose closed jobs
});

test('B2 an owner cannot reopen a job that was closed or auto-hidden by reports', async () => {
  await seed((db) => setDoc(doc(db, 'jobs/j1'), job({ open: false, reporters: ['a', 'b', 'c'] })));
  await assertFails(updateDoc(doc(as('bob'), 'jobs/j1'), { open: true }));
});

test('L1 display names must be a non-empty string of at most 60 characters', async () => {
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { name: 'x'.repeat(61), role: 'member', credits: 0, currency: 'INR' }));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { name: 123, role: 'member', credits: 0, currency: 'INR' }));
  await seed((db) => setDoc(doc(db, 'users/alice'), { name: 'A', role: 'member', credits: 0, currency: 'INR' }));
  await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { name: 'x'.repeat(61) }));
});

test('R4 orders, payments, ledger, searchUsage, orderUsage, queryCache and the welcome registries are server-only', async () => {
  for (const path of ['orders/o1', 'payments/p1', 'ledger/l1', 'searchUsage/u_d', 'orderUsage/u_d', 'queryCache/k', 'welcomeClaims/c1', 'welcomeDaily/2026-01-01']) {
    await assertFails(getDoc(doc(as('alice'), path))); await assertFails(setDoc(doc(as('alice'), path), { a: 1 }));
  }
});

test('S4 refunds collection is server-only', async () => {
  await seed((db) => setDoc(doc(db, 'refunds/rfnd_1'), { paymentId: 'p1' }));
  await assertFails(getDoc(doc(as('alice'), 'refunds/rfnd_1')));
  await assertFails(setDoc(doc(as('alice'), 'refunds/rfnd_2'), { paymentId: 'p1' }));
  await assertFails(updateDoc(doc(as('alice'), 'refunds/rfnd_1'), { paymentId: 'p2' }));
});

test('S4 users cannot set or clear blocked or deleted, on create or update', async () => {
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { name: 'A', role: 'member', credits: 0, currency: 'INR', blocked: false }));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { name: 'A', role: 'member', credits: 0, currency: 'INR', deleted: false }));
  await seed((db) => setDoc(doc(db, 'users/alice'), { name: 'A', role: 'member', credits: -3, currency: 'INR', blocked: true }));
  await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { blocked: false }));
  await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { name: 'A2', blocked: false }));
  await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { deleted: true }));
  await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { name: 'Alice' }));
  await assertFails(getDoc(doc(as('carol'), 'users/alice')));
});

test('S4 the job owner can never change refunded (or refundedAt) on an application', async () => {
  await seed((db) => setDoc(doc(db, 'applications/j1_alice'), app({ refunded: true })));
  await assertFails(updateDoc(doc(as('bob'), 'applications/j1_alice'), { refunded: false }));
  await assertFails(updateDoc(doc(as('bob'), 'applications/j1_alice'), { status: 'rejected', updated: now + 1, refunded: false }));
  await assertFails(updateDoc(doc(as('bob'), 'applications/j1_alice'), { refundedAt: 1 }));
  await assertFails(updateDoc(doc(as('alice'), 'applications/j1_alice'), { refunded: false }));
  await assertFails(updateDoc(doc(as('bob'), 'applications/j1_alice'), { status: 'rejected', updated: now + 2 })); // R23: status is Functions-only
});

test('S4 owners cannot set closedAt when closing a job', async () => {
  await seed((db) => setDoc(doc(db, 'jobs/j1'), job()));
  await assertFails(updateDoc(doc(as('bob'), 'jobs/j1'), { open: false, closedAt: now + 1e12 }));
  await assertSucceeds(updateDoc(doc(as('bob'), 'jobs/j1'), { open: false }));
});

test('R25 passkey collections are server only: nobody (anonymous, the owner, or another member) can read or write them', async () => {
  const paths = ['passkeys/abc', 'passkeyUsers/alice', 'passkeyChallenges/c1', 'passkeyUsage/ipopt_x_1'];
  await seed(async (db) => { for (const p of paths) await setDoc(doc(db, p), { uid: 'alice', handle: 'h', challenge: 'c', n: 1 }); });
  const clients = [env.unauthenticatedContext().firestore(), as('alice'), as('carol')];
  for (const db of clients) for (const p of paths) {
    await assertFails(getDoc(doc(db, p)));
    await assertFails(setDoc(doc(db, p), { uid: 'alice', credentialId: 'x' }));
    await assertFails(updateDoc(doc(db, p), { counter: 99 }));
    await assertFails(deleteDoc(doc(db, p)));
  }
  for (const db of clients) for (const c of ['passkeys', 'passkeyUsers', 'passkeyChallenges', 'passkeyUsage']) await assertFails(getDocs(collection(db, c)));
  await assertFails(getDocs(query(collection(as('alice'), 'passkeys'), where('uid', '==', 'alice'))));
});

test('R26 import collections are server only: nobody (anonymous, the owner account, or another member) can read, list or write them', async () => {
  const cols = ['imports', 'importConsents', 'importAiRecords', 'emailSuppressions', 'emailAddressUse', 'importUsage'];
  await seed(async (db) => { for (const c of cols) await setDoc(doc(db, `${c}/x`), { createdBy: 'bob', ownerUid: 'bob', email: 'a@example.com', status: 'unclaimed' }); });
  const clients = [env.unauthenticatedContext().firestore(), as('bob'), as('carol')];
  for (const db of clients) for (const c of cols) {
    await assertFails(getDoc(doc(db, `${c}/x`)));
    await assertFails(getDocs(collection(db, c)));
    await assertFails(setDoc(doc(db, `${c}/y`), { createdBy: 'bob' }));
    await assertFails(updateDoc(doc(db, `${c}/x`), { status: 'claimed' }));
    await assertFails(deleteDoc(doc(db, `${c}/x`)));
  }
});

test('R22 outreach collections are server only: nobody (anonymous, the owner account, or another member) can read, list or write them', async () => {
  const cols = ['outreachState', 'outreachContacts', 'outreachBatches', 'emailSuppressions'];
  await seed(async (db) => { for (const c of cols) await setDoc(doc(db, `${c}/x`), { email: 'a@example.com', status: 'queued', approvedTemplatesHash: 'x', paused: false }); });
  const clients = [env.unauthenticatedContext().firestore(), as('bob'), as('carol')];
  for (const db of clients) for (const c of cols) {
    await assertFails(getDoc(doc(db, `${c}/x`)));
    await assertFails(getDocs(collection(db, c)));
    await assertFails(setDoc(doc(db, `${c}/y`), { status: 'queued' }));
    await assertFails(updateDoc(doc(db, `${c}/x`), { paused: false, approvedTemplatesHash: 'y' }));
    await assertFails(deleteDoc(doc(db, `${c}/x`)));
  }
  for (const db of clients) { await assertFails(getDoc(doc(db, 'outreachState/main'))); await assertFails(setDoc(doc(db, 'outreachState/cap'), { days: {} })); }
});
test('R26 the browser cannot set the import marks or open a pending post; a held application is visible to the applicant only', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'jobs/p'), job({ open: false, addedByOwner: true, unclaimed: true }));
    await setDoc(doc(db, 'jobs/live'), job({ addedByOwner: true, unclaimed: true }));
    await setDoc(doc(db, 'talent/t'), { owner: 'bob', open: true, unclaimed: true });
    await setDoc(doc(db, 'applications/live_alice'), app({ jobId: 'live', jobOwner: 'unclaimed:live', refundDueAt: now }));
    await setDoc(doc(db, 'invites/j_t'), { jobId: 'j', jobOwner: 'carol', talentId: 't', talentOwner: 'unclaimed:t' });
  });
  await assertFails(getDoc(doc(as('alice'), 'jobs/p')));
  await assertFails(updateDoc(doc(as('bob'), 'jobs/p'), { open: true }));
  await assertFails(updateDoc(doc(as('bob'), 'jobs/live'), { unclaimed: false }));
  await assertFails(updateDoc(doc(as('bob'), 'jobs/live'), { open: false, addedByOwner: false }));
  await assertFails(updateDoc(doc(as('bob'), 'talent/t'), { unclaimed: false }));
  await assertSucceeds(getDoc(doc(as('alice'), 'applications/live_alice')));
  await assertFails(getDoc(doc(as('bob'), 'applications/live_alice')));
  await assertFails(updateDoc(doc(as('alice'), 'applications/live_alice'), { refundDueAt: 0 }));
  await assertFails(getDoc(doc(as('bob'), 'invites/j_t')));
  await assertSucceeds(updateDoc(doc(as('bob'), 'jobs/live'), { open: false }));
});

test('R26 claim: after the move the claimant (and only the claimant and the applicant) reads the application and the invitation; the account that added the post reads neither; no new rule is needed', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'jobs/live'), job({ owner: 'carol', ownerFree: true }));
    await setDoc(doc(db, 'applications/live_alice'), app({ jobId: 'live', jobOwner: 'carol' }));
    await setDoc(doc(db, 'applications/live_dan'), app({ jobId: 'live', jobOwner: 'unclaimed:live', applicant: 'dan', refundDueAt: now, expired: true, ownClosed: true }));
    await setDoc(doc(db, 'talent/t'), { owner: 'carol', open: true });
    await setDoc(doc(db, 'invites/j_t'), { jobId: 'j', jobOwner: 'erin', talentId: 't', talentOwner: 'carol' });
  });
  await assertSucceeds(getDoc(doc(as('carol'), 'applications/live_alice')));
  await assertSucceeds(getDoc(doc(as('alice'), 'applications/live_alice')));
  await assertFails(getDoc(doc(as('bob'), 'applications/live_alice')));            // bob added the post and has no claim on it
  await assertFails(getDoc(doc(as('carol'), 'applications/live_dan')));            // a closed, still-held own application is the applicant's alone
  await assertSucceeds(getDoc(doc(as('dan'), 'applications/live_dan')));
  await assertSucceeds(getDoc(doc(as('carol'), 'invites/j_t')));
  await assertFails(getDoc(doc(as('bob'), 'invites/j_t')));
  await assertFails(updateDoc(doc(as('carol'), 'applications/live_alice'), { jobOwner: 'carol', expired: false })); // no client write of any kind
  await assertFails(updateDoc(doc(as('carol'), 'jobs/live'), { unclaimed: true }));
  await assertSucceeds(updateDoc(doc(as('carol'), 'jobs/live'), { open: false }));
});

test('R28 counts: a member reads their own and may only clear them; nobody else, and no adding', async () => {
  await seed(async (db) => { await setDoc(doc(db, 'notices/alice'), { jobs: 2, invites: 1, status: { j1_alice: true } }); });
  await assertSucceeds(getDoc(doc(as('alice'), 'notices/alice')));
  await assertFails(getDoc(doc(as('bob'), 'notices/alice')));
  await assertFails(getDocs(collection(as('alice'), 'notices')));
  await assertFails(updateDoc(doc(as('bob'), 'notices/alice'), { jobs: 0 }));
  await assertFails(updateDoc(doc(as('alice'), 'notices/alice'), { jobs: 9 }));
  await assertFails(updateDoc(doc(as('alice'), 'notices/alice'), { status: { other: true } }));
  await assertFails(updateDoc(doc(as('alice'), 'notices/alice'), { extra: 1 }));
  await assertFails(setDoc(doc(as('carol'), 'notices/carol'), { jobs: 1 }));
  await assertFails(deleteDoc(doc(as('alice'), 'notices/alice')));
  await assertSucceeds(updateDoc(doc(as('alice'), 'notices/alice'), { jobs: 0 }));
  await assertSucceeds(updateDoc(doc(as('alice'), 'notices/alice'), { status: {}, invites: 0 }));
});

test('R28 email queue and budget are server only; a member may set only a true or false email setting', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'users/alice'), { name: 'A', role: 'member', credits: 0, currency: 'INR' });
    await setDoc(doc(db, 'emailQueue/alice'), { jobs: true, at: now });
  });
  for (const path of ['emailQueue/alice', 'mailBudget/shared']) {
    await assertFails(getDoc(doc(as('alice'), path)));
    await assertFails(setDoc(doc(as('alice'), path), { x: 1 }));
  }
  await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { emailOff: true }));
  await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { emailOff: false }));
  await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { emailOff: 'yes' }));
  await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { emailOff: true, credits: 9 }));
  await assertFails(updateDoc(doc(as('bob'), 'users/alice'), { emailOff: true }));
});

test('R27 spend pause: anyone may get the paused flag and nothing else; no browser can write it or read the cost state', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'siteStatus/public'), { paused: true });
    await setDoc(doc(db, 'siteStatus/other'), { paused: false });
    await setDoc(doc(db, 'spendState/current'), { month: '2026-12', cost: 5100, auto: true });
  });
  for (const db of [env.unauthenticatedContext().firestore(), as('alice')]) {
    await assertSucceeds(getDoc(doc(db, 'siteStatus/public')));
    await assertFails(getDoc(doc(db, 'siteStatus/other')));
    await assertFails(getDocs(collection(db, 'siteStatus')));
    await assertFails(setDoc(doc(db, 'siteStatus/public'), { paused: false }));
    await assertFails(updateDoc(doc(db, 'siteStatus/public'), { paused: false }));
    await assertFails(deleteDoc(doc(db, 'siteStatus/public')));
    await assertFails(getDoc(doc(db, 'spendState/current')));
    await assertFails(getDocs(collection(db, 'spendState')));
    await assertFails(setDoc(doc(db, 'spendState/current'), { override: 'resume' }));
    await assertFails(updateDoc(doc(db, 'spendState/current'), { override: 'resume' }));
    await assertFails(deleteDoc(doc(db, 'spendState/current')));
  }
});
