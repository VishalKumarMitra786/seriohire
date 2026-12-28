// Firebase data layer: same methods as the demo store (store.js), behind data.js.
// NOT yet verified against a live Firebase project. Bump the SDK version below when you deploy.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, isSignInWithEmailLink, signInWithEmailLink, sendSignInLinkToEmail, signOut as fbSignOut, GoogleAuthProvider, signInWithPopup, RecaptchaVerifier, signInWithPhoneNumber, signInWithCustomToken } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, setDoc, getDocs, updateDoc, query, where, orderBy, limit } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { getStorage, ref, uploadBytes } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-storage.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-functions.js';
import { RULES, PAUSED_MSG } from './store.js';

const FILE_MAX = 2 * 1024 * 1024;
const TYPES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

// Cashfree hosted checkout (ADR 0008): the page is sent to Cashfree's own page, so no card or UPI detail ever touches this site.
function loadCashfree() {
  if (window.Cashfree) return Promise.resolve();
  return new Promise((ok, no) => { const t = document.createElement('script'); t.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'; t.onload = ok; t.onerror = () => no(new Error('Could not load the payment page. Check your connection.')); document.head.appendChild(t); });
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((ok, no) => { const t = document.createElement('script'); t.src = 'https://checkout.razorpay.com/v1/checkout.js'; t.onload = ok; t.onerror = () => no(new Error('Could not load the payment window. Check your connection.')); document.head.appendChild(t); });
}

// R23 public totals: one getDoc, kept in memory for the page and in sessionStorage for 10 minutes. Any failure is null (the cards hide).
const STATS_KEY = 'jb_stats_v2', STATS_TTL = 10 * 60 * 1000;
const statCount = (v) => (v === undefined ? 0 : Number.isSafeInteger(v) && v >= 0 ? v : null);
export function cleanStats(d) {
  if (!d || typeof d !== 'object') return null;
  const jobsPosted = statCount(d.jobsPosted), applicants = statCount(d.applicants);
  return jobsPosted === null || applicants === null ? null : { jobsPosted, applicants };
}
function cachedStats(now) {
  try { const c = JSON.parse(sessionStorage.getItem(STATS_KEY) || 'null'); return c && Number.isFinite(c.at) && now - c.at >= 0 && now - c.at < STATS_TTL ? cleanStats(c.v) : null; } catch { return null; }
}
const cacheStats = (v, now) => { try { sessionStorage.setItem(STATS_KEY, JSON.stringify({ at: now, v })); } catch { /* storage may be blocked */ } };

const PK_FAIL = 'That did not work. Try again, or send yourself a sign-in link.';
const setBy = (v) => { try { v ? sessionStorage.setItem('jb_by', v) : sessionStorage.removeItem('jb_by'); } catch { /* storage may be blocked */ } };
export function createStore(cfg) {
  const app = initializeApp(cfg), auth = getAuth(app), db = getFirestore(app), storage = getStorage(app), fns = getFunctions(app, 'asia-south1');
  let cur = null, statsOnce = null, newsAt = null, paused = false, pausedAt = 0, mineOnce = null, mineUid = ''; // newsAt: R28 counts, { uid, at, v }
  // R27: the one public flag, read at most once a minute. A failed or slow read means "not paused": the server still decides.
  const sitePaused = async () => {
    if (Date.now() - pausedAt < 60000) return paused;
    let timer;
    try {
      const s = await Promise.race([getDoc(doc(db, 'siteStatus', 'public')), new Promise((_, no) => { timer = setTimeout(() => no(new Error('slow')), 2000); })]);
      paused = s.exists() && s.data().paused === true; pausedAt = Date.now();
    } catch { paused = false; } finally { clearTimeout(timer); }
    return paused;
  };
  const assertOpen = async () => { if (await sitePaused()) throw new Error(PAUSED_MSG); }; // checked before any upload
  const uid = () => { if (!auth.currentUser || !cur) throw new Error('Please sign in.'); return auth.currentUser.uid; };
  const isInternal = (e) => !e?.message || /^(functions\/)?(internal|unknown|unavailable)$/.test(e.code || '') || /^(internal|unknown)$/i.test(e.message); // never show SDK internals to users
  const call = async (name, data) => { try { return (await httpsCallable(fns, name)(data)).data; } catch (e) { if (e?.message === PAUSED_MSG) { paused = true; pausedAt = Date.now(); } throw new Error(isInternal(e) ? 'Something went wrong.' : e.message); } };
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
  // Server re-checks; this avoids orphan uploads. An owner posts free, so with no credits ask the server before refusing.
  const needCredit = async () => { if (cur.credits >= 1) return; let owner = false; try { owner = (await call('ownerCheck', {})).owner === true; } catch { /* treat as not owner */ } if (!owner) throw new Error('NO_CREDITS'); };

  // Create the profile on first sign-in (any method), then give the welcome credits once (server-side).
  async function ensureUser(u, name) {
    const r = doc(db, 'users', u.uid); const snap = await getDoc(r);
    if (!snap.exists()) {
      const nm = (name || '').trim() || u.displayName || 'Member';
      await setDoc(r, { name: nm.slice(0, 60), role: 'member', credits: 0, currency: 'INR' });
    }
    // The server is idempotent, so ask on every sign-in until it has been done (a failed first try is retried here).
    if (!snap.exists() || snap.data().welcomed !== true) { try { await call('claimWelcomeCredits', {}); } catch { /* never block sign-in */ } }
  }
  const authMsg = (e) => ({
    'auth/popup-closed-by-user': 'Sign-in was cancelled.', 'auth/cancelled-popup-request': 'Sign-in was cancelled.',
    'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups and try again.',
    'auth/invalid-phone-number': 'Enter a valid phone number.', 'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
    'auth/invalid-verification-code': 'That code is not right. Check it and try again.', 'auth/code-expired': 'That code expired. Request a new one.',
    'auth/quota-exceeded': 'Codes are paused for now. Use Google or email instead.', 'auth/operation-not-allowed': 'This sign-in method is not turned on yet.',
  }[e?.code] || 'Sign-in failed. Try again.');
  let confirmation = null, recaptcha = null;

  let needsEmail = false, linkError = '';
  async function finishLink(email, name) {
    try {
      const cred = await signInWithEmailLink(auth, email.trim().toLowerCase(), location.href);
      await ensureUser(cred.user, name);
      localStorage.removeItem('jb_pending'); needsEmail = false; setBy('email');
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
    async signInGoogle() {
      try { const cred = await signInWithPopup(auth, new GoogleAuthProvider()); await ensureUser(cred.user); await loadProfile(); }
      catch (e) { throw new Error(authMsg(e)); }
    },
    // Phone: step 1 sends the code (invisible reCAPTCHA stops bots), step 2 checks it.
    async phoneStart(number) {
      const n = String(number || '').replace(/[\s()-]/g, '');
      const e164 = /^\d{10}$/.test(n) ? `+91${n}` : n;
      if (!/^\+91[6-9]\d{9}$/.test(e164)) throw new Error('Enter a 10-digit Indian mobile number. Other countries: use Google or email.'); // India only: SMS to other regions costs more and attracts fraud
      try {
        if (recaptcha) { try { recaptcha.clear(); } catch { /* already gone */ } }
        recaptcha = new RecaptchaVerifier(auth, 'recaptcha-box', { size: 'invisible' });
        confirmation = await signInWithPhoneNumber(auth, e164, recaptcha);
      } catch (e) { throw new Error(authMsg(e)); }
      return { phone: e164 };
    },
    async phoneVerify({ code, name }) {
      if (!confirmation) throw new Error('Request a code first.');
      if (!/^\d{6}$/.test(String(code || '').trim())) throw new Error('Enter the 6-digit code.');
      try { const cred = await confirmation.confirm(String(code).trim()); await ensureUser(cred.user, name); await loadProfile(); confirmation = null; }
      catch (e) { throw new Error(authMsg(e)); }
    },
    async signOut() { await fbSignOut(auth); cur = null; setBy(''); },
    // R25 passkeys: the server checks everything and returns a custom token for the EXISTING account; no profile is ever created here.
    passkeyAuthOptions: () => call('passkeyAuthOptions', {}),
    async passkeySignIn({ ceremonyId, response }) {
      const { token } = await call('passkeyAuthVerify', { ceremonyId, response });
      try { await signInWithCustomToken(auth, token); } catch { throw new Error(PK_FAIL); }
      await loadProfile(); if (!cur) { await fbSignOut(auth); throw new Error(PK_FAIL); }
      setBy('passkey');
    },
    passkeyRegisterOptions: () => call('passkeyRegisterOptions', {}),
    passkeyRegisterVerify: ({ ceremonyId, response, name }) => call('passkeyRegisterVerify', { ceremonyId, response, name }),
    async listPasskeys() { return (await call('listPasskeys', {})).passkeys; },
    removePasskey: ({ id, signOutEverywhere }) => call('removePasskey', { id, signOutEverywhere: signOutEverywhere === true }),
    // Real payment: server creates the order, Razorpay Checkout collects money, the signed webhook adds credits.
    sitePaused,
    paymentInfo: () => call('paymentInfo', {}), // { open, sandbox }: no secrets
    async orderStatus(orderId) { // 'pending' | 'credited' | 'not-completed', from our own records
      const { state } = await call('orderStatus', { orderId });
      if (state === 'credited') await loadProfile();
      return state;
    },
    async checkout(currency, packIndex) {
      const o = await call('createOrder', { currency, packIndex }); // the server decides the provider; only currency and pack are sent
      if (o.provider === 'cashfree') { // full-page redirect; the Credits page checks the order when Cashfree sends the person back
        await loadCashfree();
        window.Cashfree({ mode: o.client.mode }).checkout({ paymentSessionId: o.client.paymentSessionId, redirectTarget: '_self' });
        return { redirecting: true };
      }
      await loadRazorpay();
      await loadProfile(); const before = cur.credits; // fresh balance, not a cached one
      await new Promise((resolve, reject) => {
        const rz = new window.Razorpay({ key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency, name: 'SerioHire',
          description: 'Credits', prefill: { email: cur.email, name: cur.name }, theme: { color: '#1d4ed8' },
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
      uid(); await assertOpen(); await needCredit(); checkFile(file, false);
      const jdPath = file ? await upload('jd', file) : null;
      const r = await call('createJob', { ...data, jdPath }); await loadProfile(); return r;
    },
    async history() { return (await call('myHistory', {})).rows; },
    async myJobs() { const s = await getDocs(query(collection(db, 'jobs'), where('owner', '==', uid()))); return s.docs.map(jobOf).sort(byNewest); },
    async closeJob(id) { await updateDoc(doc(db, 'jobs', id), { open: false }); },
    async reportJob(jobId) { await call('reportJob', { jobId }); },

    // Seeker posts ("I am looking for work") and poster invitations.
    async createTalent(data) { uid(); await assertOpen(); await needCredit(); const r = await call('createTalent', data); await loadProfile(); return r; },
    async listTalent(f = {}) { const r = await call('listTalent', { q: f.q || '', location: f.location || '' }); return r.talent; },
    async myTalent() { const s = await getDocs(query(collection(db, 'talent'), where('owner', '==', uid()))); return s.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest); },
    async closeTalent(id) { await updateDoc(doc(db, 'talent', id), { open: false }); },
    async invite(talentId, jobId) { await call('inviteSeeker', { talentId, jobId }); },
    async myInvites() { const s = await getDocs(query(collection(db, 'invites'), where('talentOwner', '==', uid()))); return s.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest); },

    async apply(jobId, file, note = '') {
      uid(); await assertOpen();
      // An invited application can be free, so it must not need a balance. The server still decides what it costs.
      const free = (cur.freeInvitedApps || 0) < RULES.freeInvitedApps && (await this.myInvites().catch(() => [])).some(i => i.jobId === jobId);
      if (!free) await needCredit();
      checkFile(file, true);
      const resumePath = await upload('resumes', file);
      await call('applyToJob', { jobId, resumePath, note }); await loadProfile(); return { ok: true };
    },
    async myApplications() { const s = await getDocs(query(collection(db, 'applications'), where('applicant', '==', uid()))); return s.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest); },
    async applicantsFor(jobId) {
      const s = await getDocs(query(collection(db, 'applications'), where('jobId', '==', jobId), where('jobOwner', '==', uid())));
      return s.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest);
    },
    // R23: status changes go through the server, which also counts the first Offered; the browser cannot write applications.
    async setStatus(id, status) { await call('setApplicationStatus', { applicationId: id, status }); },
    publicStats() {
      statsOnce = statsOnce || (async () => {
        const hit = cachedStats(Date.now()); if (hit) return hit;
        try { const s = await getDoc(doc(db, 'stats', 'public')); const v = s.exists() ? cleanStats(s.data()) : null; if (v) cacheStats(v, Date.now()); return v; } catch { return null; }
      })();
      return statsOnce;
    },
    siteStats() { return this.publicStats(); },
    // R26 owner import. The server decides who is the owner; the answer is kept for this session so the home page asks once.
    async importAccess() {
      const u = auth.currentUser; if (!u || !cur || u.emailVerified === false) return { owner: false, enabled: false };
      const key = `jb_imp_${u.uid}`;
      try { const hit = JSON.parse(sessionStorage.getItem(key) || 'null'); if (hit) return hit; } catch { /* storage may be blocked */ }
      let r; try { r = await call('ownerCheck', {}); } catch { return { owner: false, enabled: false }; }
      const v = { owner: r.owner === true, enabled: r.importEnabled === true, aiEnabled: r.aiEnabled === true, peopleEnabled: r.peopleEnabled === true };
      // An owner with import off is asked again next time, so turning the switch on shows at once.
      if (!v.owner || v.enabled) { try { sessionStorage.setItem(key, JSON.stringify(v)); } catch { /* storage may be blocked */ } }
      return v;
    },
    createImport: (data) => call('createImport', data),
    extractImport: (data) => call('extractImport', data), // R26 part 2: pre-fills the form; publishes nothing
    listImports: (after) => call('listImports', Number.isFinite(after) ? { after } : {}),
    // R26 claim: posts added for the signed-in, verified address. Asked once per page load (and once per person), not on every screen.
    myImports() {
      const u = auth.currentUser; if (!u || !cur || u.emailVerified === false) return Promise.resolve([]);
      if (!mineOnce || mineUid !== u.uid) { mineUid = u.uid; mineOnce = call('listMyImports', {}).then((r) => r.imports || [], () => []); }
      return mineOnce;
    },
    async claimImport(id) { try { return await call('claimImport', { id }); } finally { mineOnce = null; } },
    async rejectImport(id) { try { return await call('rejectImport', { id }); } finally { mineOnce = null; } },
    resendImport: (id) => call('resendImportEmail', { id }),
    revokeImport: (id, suppress) => call('revokeImport', { id, suppress: suppress === true }),
    markImportBounced: (id) => call('markImportBounced', { id }),
    previewImport: (ref) => call('previewImport', { ref }),
    removeImport: (ref) => call('removeImport', { ref }),
    stopImportEmail: (ref) => call('stopImportEmail', { ref }),
    // R28: one small document, read at most once a minute (and when My jobs or My applications opens). No listener.
    async newCounts(fresh) {
      const u = auth.currentUser; if (!u || !cur) return null;
      if (!fresh && newsAt && newsAt.uid === u.uid && Date.now() - newsAt.at < 60000) return { ...newsAt.v };
      try {
        const d = (await getDoc(doc(db, 'notices', u.uid))).data() || {};
        newsAt = { uid: u.uid, at: Date.now(), v: { jobs: Number(d.jobs) || 0, invites: Number(d.invites) || 0, status: Object.keys(d.status || {}).length } };
        return { ...newsAt.v };
      } catch { return null; }
    },
    async seenNews(kinds) {
      const id = uid();
      await updateDoc(doc(db, 'notices', id), Object.fromEntries(kinds.map((k) => [k, k === 'status' ? {} : 0])));
      if (newsAt && newsAt.uid === id) kinds.forEach((k) => { newsAt.v[k] = 0; });
    },
    async setEmailUpdates(on) { await updateDoc(doc(db, 'users', uid()), { emailOff: on !== true }); cur.emailOff = on !== true; },
    stopUpdateEmail: (ref) => call('stopUpdateEmail', { ref }),
    async resumeFile(applicationId) { const r = await call('getFileUrl', { applicationId }); return { url: r.url, name: 'resume' }; },
  };
}
