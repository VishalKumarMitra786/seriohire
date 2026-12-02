// Runs against the Firestore emulator: npm run test:rules (needs Java 21 and network for the emulator download).
import test, { before, after, beforeEach } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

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
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice'), { name: 'A', role: 'seeker', credits: 0, currency: 'INR' }));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { name: 'A', role: 'seeker', credits: 5, currency: 'INR' }));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { name: 'A', role: 'admin', credits: 0, currency: 'INR' }));
  await assertFails(setDoc(doc(as('alice'), 'users/bob'), { name: 'B', role: 'seeker', credits: 0, currency: 'INR' }));
});

test('R4 users cannot change their own credits or role, but can rename', async () => {
  await seed((db) => setDoc(doc(db, 'users/alice'), { name: 'A', role: 'seeker', credits: 0, currency: 'INR' }));
  await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { credits: 99 }));
  await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { role: 'poster' }));
  await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { name: 'Alice' }));
  await assertFails(getDoc(doc(as('carol'), 'users/alice')));
});

test('R8 jobs: public can read open unexpired jobs only; owner can read closed; clients cannot create', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'jobs/open'), job()); await setDoc(doc(db, 'jobs/closed'), job({ open: false }));
    await setDoc(doc(db, 'jobs/old'), job({ expires: now - 1e6 }));
  });
  await assertSucceeds(getDoc(doc(as('alice'), 'jobs/open')));
  await assertFails(getDoc(doc(as('alice'), 'jobs/closed')));
  await assertFails(getDoc(doc(as('alice'), 'jobs/old')));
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
