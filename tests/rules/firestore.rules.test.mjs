// Runs against the Firestore emulator: npm run test:rules (needs Java 21 and network for the emulator download).
import test, { before, after, beforeEach } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, collection, query, where, orderBy } from 'firebase/firestore';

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

test('R2 R3 applications: visible to applicant and job owner only; owner may change status only', async () => {
  await seed((db) => setDoc(doc(db, 'applications/j1_alice'), app()));
  await assertSucceeds(getDoc(doc(as('alice'), 'applications/j1_alice')));
  await assertSucceeds(getDoc(doc(as('bob'), 'applications/j1_alice')));
  await assertFails(getDoc(doc(as('carol'), 'applications/j1_alice')));
  await assertFails(setDoc(doc(as('alice'), 'applications/j2_alice'), app({ jobId: 'j2' })));
  await assertFails(updateDoc(doc(as('alice'), 'applications/j1_alice'), { status: 'offered', updated: now }));
  await assertSucceeds(updateDoc(doc(as('bob'), 'applications/j1_alice'), { status: 'interview', updated: now + 1 }));
  await assertFails(updateDoc(doc(as('bob'), 'applications/j1_alice'), { status: 'hired', updated: now + 2 }));
  await assertFails(updateDoc(doc(as('bob'), 'applications/j1_alice'), { note: 'edited', updated: now + 3 }));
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

test('R4 orders, payments, ledger, searchUsage, queryCache and the welcome registries are server-only', async () => {
  for (const path of ['orders/o1', 'payments/p1', 'ledger/l1', 'searchUsage/u_d', 'queryCache/k', 'welcomeClaims/c1', 'welcomeDaily/2026-01-01']) {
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
  await assertSucceeds(updateDoc(doc(as('bob'), 'applications/j1_alice'), { status: 'rejected', updated: now + 2 }));
});

test('S4 owners cannot set closedAt when closing a job', async () => {
  await seed((db) => setDoc(doc(db, 'jobs/j1'), job()));
  await assertFails(updateDoc(doc(as('bob'), 'jobs/j1'), { open: false, closedAt: now + 1e12 }));
  await assertSucceeds(updateDoc(doc(as('bob'), 'jobs/j1'), { open: false }));
});
