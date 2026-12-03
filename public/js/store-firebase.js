// Firebase data layer: same methods as the demo store (store.js), behind data.js.
// NOT yet verified against a live Firebase project. Bump the SDK version below when you deploy.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, isSignInWithEmailLink, signInWithEmailLink, sendSignInLinkToEmail, signOut as fbSignOut } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, setDoc, getDocs, updateDoc, query, where, orderBy, limit } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { getStorage, ref, uploadBytes } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-storage.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-functions.js';

const FILE_MAX = 2 * 1024 * 1024;
const TYPES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((ok, no) => { const t = document.createElement('script'); t.src = 'https://checkout.razorpay.com/v1/checkout.js'; t.onload = ok; t.onerror = () => no(new Error('Could not load the payment window. Check your connection.')); document.head.appendChild(t); });
}

// Razorpay Standard Checkout display config: list UPI first for INR payers (display only; amounts and credits stay server-side).
// UPI must also be enabled in the Razorpay dashboard, otherwise it will not appear. Option names follow Razorpay's "configure payment methods" docs (not re-verified against a live account).
export const UPI_FIRST = {
  blocks: {
    upi: { name: 'Pay with UPI', instruments: [{ method: 'upi' }] },
    other: { name: 'Cards, netbanking and wallets', instruments: [{ method: 'card' }, { method: 'netbanking' }, { method: 'wallet' }] },
  },
  sequence: ['block.upi', 'block.other'],
  preferences: { show_default_blocks: false },
};

export function createStore(cfg) {
  const app = initializeApp(cfg), auth = getAuth(app), db = getFirestore(app), storage = getStorage(app), fns = getFunctions(app, 'asia-south1');
  let cur = null;
  const uid = () => { if (!auth.currentUser || !cur) throw new Error('Please sign in.'); return auth.currentUser.uid; };
  const isInternal = (e) => !e?.message || /^(functions\/)?(internal|unknown|unavailable)$/.test(e.code || '') || /^(internal|unknown)$/i.test(e.message); // never show SDK internals to users
  const call = async (name, data) => { try { return (await httpsCallable(fns, name)(data)).data; } catch (e) { throw new Error(isInternal(e) ? 'Something went wrong.' : e.message); } };
  const fileUrl = (p) => `https://firebasestorage.googleapis.com/v0/b/${cfg.storageBucket}/o/${encodeURIComponent(p)}?alt=media`;
  const jobOf = (d) => ({ id: d.id, ...d.data(), jd: d.data().jdPath ? { data: fileUrl(d.data().jdPath), name: d.data().jdPath.split('/').pop().replace(/^\d+-/, '') } : null });
  const byNewest = (a, b) => b.created - a.created;
  const loadProfile = async () => {
    const u = auth.currentUser; if (!u) { cur = null; return; }
    const s = await getDoc(doc(db, 'users', u.uid)); cur = s.exists() ? { uid: u.uid, email: u.email, ...s.data() } : null;
  };
  const checkFile = (file, required) => {
    if (!file) { if (required) throw new Error('Please attach your resume.'); return; }
    if (!TYPES.includes(file.type)) throw new Error('Only PDF or Word files are allowed.');
    if (file.size > FILE_MAX) throw new Error('File is too large (max 2 MB).');
  };
  const upload = async (folder, file) => {
    const path = `${folder}/${uid()}/${Date.now()}-${file.name.replace(/[^\w.-]/g, '_')}`;
    await uploadBytes(ref(storage, path), file, { contentType: file.type }); return path;
  };
  const needCredit = () => { if (cur.credits < 1) throw new Error('NO_CREDITS'); }; // server re-checks; this avoids orphan uploads

  let needsEmail = false, linkError = '';
  async function finishLink(email, name) {
    try {
      const cred = await signInWithEmailLink(auth, email.trim().toLowerCase(), location.href);
      const r = doc(db, 'users', cred.user.uid);
      if (!(await getDoc(r)).exists()) await setDoc(r, { name: (name || '').trim() || email.split('@')[0], role: 'member', credits: 0, currency: 'INR' });
      localStorage.removeItem('jb_pending'); needsEmail = false;
    } catch (e) {
      linkError = e?.code === 'auth/invalid-email' ? 'That email does not match the link. Check it and try again.' : 'This sign-in link has expired or was already used. Request a new one.';
      if (e?.code !== 'auth/invalid-email') needsEmail = false;
      throw e;
    } finally { if (!needsEmail) history.replaceState(null, '', location.pathname + '#/'); }
  }
  return {
    mode: 'firebase', canTestPay: false,
    linkNeedsEmail: () => needsEmail,
    takeLinkError: () => { const e = linkError; linkError = ''; return e; },
    async completeLink({ email, name }) { await finishLink(email, name); await loadProfile(); },
    async init() {
      await auth.authStateReady();
      if (isSignInWithEmailLink(auth, location.href)) {
        const p = JSON.parse(localStorage.getItem('jb_pending') || 'null');
        if (p?.email) await finishLink(p.email, p.name);
        else needsEmail = true; // the link was opened in a different browser than the one that asked for it: ask for the email
      }
      await loadProfile();
    },
    refresh: loadProfile,
    session: () => cur,
    async signIn({ email, name, role }) {
      email = email.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address.');
      localStorage.setItem('jb_pending', JSON.stringify({ email, name: name.trim(), role: 'member' }));
      await sendSignInLinkToEmail(auth, email, { url: location.origin + '/', handleCodeInApp: true });
      return { pending: true, email };
    },
    async signOut() { await fbSignOut(auth); cur = null; },
    // Real payment: server creates the order, Razorpay Checkout collects money, the signed webhook adds credits.
    async checkout(currency, packIndex) {
      const o = await call('createOrder', { currency, packIndex });
      await loadRazorpay();
      await loadProfile(); const before = cur.credits; // fresh balance, not a cached one
      await new Promise((resolve, reject) => {
        const rz = new window.Razorpay({ key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency, name: 'SerioHire',
          description: 'Credits', prefill: { email: cur.email, name: cur.name }, theme: { color: '#1e40af' },
          ...(o.currency === 'INR' ? { config: { display: UPI_FIRST } } : {}),
          handler: () => resolve(), modal: { ondismiss: () => reject(new Error('Payment cancelled. You were not charged.')) } });
        // A failed attempt can be retried inside the same window, so do not give up here: wait for success or the user closing it.
        rz.on('payment.failed', () => {});
        rz.open();
      });
      // Credits arrive via webhook, usually within seconds. Poll briefly, then tell the truth if it is slow.
      for (let i = 0; i < 15; i++) { await loadProfile(); if (cur.credits > before) return cur.credits; await new Promise(r => setTimeout(r, 2000)); }
      throw new Error('Payment received. Credits can take a minute to appear; refresh this page shortly.');
    },

    async listJobs({ q = '', location: loc = '' } = {}) {
      const s = await getDocs(query(collection(db, 'jobs'), where('open', '==', true), where('expires', '>', Date.now()), orderBy('expires'), limit(100)));
      const qq = q.toLowerCase(), ll = loc.toLowerCase();
      const jobs = s.docs.map(jobOf).sort(byNewest).filter(j => !ll || j.location.toLowerCase().includes(ll));
      const keyword = () => jobs.filter(j => !qq || `${j.title} ${j.description}`.toLowerCase().includes(qq));
      if (!qq || !auth.currentUser) return keyword(); // semantic search is for signed-in users; everyone else gets keywords
      try { // ranked ids by meaning; anything the server returns that we did not load is ignored
        const { ids } = await call('searchJobs', { q });
        const byId = new Map(jobs.map(j => [j.id, j])); const ranked = ids.map(id => byId.get(id)).filter(Boolean);
        return ranked.length ? ranked : keyword();
      } catch { return keyword(); }
    },
    async getJob(id) { try { const d = await getDoc(doc(db, 'jobs', id)); return d.exists() ? jobOf(d) : undefined; } catch { return undefined; } }, // hidden/closed jobs are not readable: treat as not found
    async createJob(data, file) {
      uid(); needCredit(); checkFile(file, false);
      const jdPath = file ? await upload('jd', file) : null;
      const r = await call('createJob', { ...data, jdPath }); await loadProfile(); return r;
    },
    async myJobs() { const s = await getDocs(query(collection(db, 'jobs'), where('owner', '==', uid()))); return s.docs.map(jobOf).sort(byNewest); },
    async closeJob(id) { await updateDoc(doc(db, 'jobs', id), { open: false }); },
    async reportJob(jobId) { await call('reportJob', { jobId }); },

    // Seeker posts ("I am looking for work") and poster invitations.
    async createTalent(data) { uid(); needCredit(); const r = await call('createTalent', data); await loadProfile(); return r; },
    async listTalent(f = {}) { const r = await call('listTalent', { q: f.q || '', location: f.location || '' }); return r.talent; },
    async myTalent() { const s = await getDocs(query(collection(db, 'talent'), where('owner', '==', uid()))); return s.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest); },
    async closeTalent(id) { await updateDoc(doc(db, 'talent', id), { open: false }); },
    async invite(talentId, jobId) { await call('inviteSeeker', { talentId, jobId }); },
    async myInvites() { const s = await getDocs(query(collection(db, 'invites'), where('talentOwner', '==', uid()))); return s.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest); },

    async apply(jobId, file, note = '') {
      uid(); needCredit(); checkFile(file, true);
      const resumePath = await upload('resumes', file);
      await call('applyToJob', { jobId, resumePath, note }); await loadProfile(); return { ok: true };
    },
    async myApplications() { const s = await getDocs(query(collection(db, 'applications'), where('applicant', '==', uid()))); return s.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest); },
    async applicantsFor(jobId) {
      const s = await getDocs(query(collection(db, 'applications'), where('jobId', '==', jobId), where('jobOwner', '==', uid())));
      return s.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest);
    },
    async setStatus(id, status) { await updateDoc(doc(db, 'applications', id), { status, updated: Date.now() }); },
    async resumeFile(applicationId) { const r = await call('getFileUrl', { applicationId }); return { url: r.url, name: 'resume' }; },
  };
}
