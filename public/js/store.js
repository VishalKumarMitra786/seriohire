// Demo data layer (localStorage). Same method names as the Firebase version so the UI does not change.
// Every paid action spends 1 credit, atomically with the write (server-side in production).
import { demoImports } from './store-import-demo.js';
import { demoUpdates, record as news } from './store-updates-demo.js';
const KEY = 'jb_demo_v1';
export const STATUSES = ['applied', 'shortlisted', 'interview', 'offered', 'rejected'];
export const LIMITS = { descMax: 280, fileMaxBytes: 700 * 1024 }; // demo cap; production cap is 2 MB in storage.rules
export const RULES = { postsPerDay: 5, appsPerDay: 20, jobDays: 30, reportsToHide: 3, freeInvitedApps: 2, talentPerDay: 2, talentDays: 30, invitesPerDay: 20, skillsMax: 10 };
const DAY = 864e5;
// R27 spend pause. Same text as firebase/functions/spend.js (a test enforces it).
export const PAUSED_MSG = 'Paused for now: no new posts, applications, invitations or payments. Nothing was charged. Please try again later.';
// The demo mirrors the server's paused flag from its own key, so a test can set it.
const demoPaused = () => { try { return localStorage.getItem('jb_demo_paused') === '1'; } catch { return false; } };
const assertOpen = () => { if (demoPaused()) throw new Error(PAUSED_MSG); };
// Keeps conversations and payments on the platform: no links, emails or phone numbers in free text.
export function screenText(t) {
  t = String(t).slice(0, 2000);
  if (/https?:\/\/|www\.|\b[\w-]+\.(com|in|io|org|app|dev|xyz|me)\b/i.test(t)) return 'Links are not allowed. Describe the role in plain text or attach a JD file.';
  if (/[\w.+-]{1,64}@[\w-]{1,63}\.\w{2,24}/.test(t)) return 'Email addresses are not allowed. Applicants contact you through SerioHire.';
  if (/(\+?\d[\s-]?){10,}/.test(t)) return 'Phone numbers are not allowed. Applicants contact you through SerioHire.';
  return '';
}
// --- scam screen (job and skills text only; keep identical in public/js/store.js and firebase/functions/index.js) ---
const SCAM_MSG = 'This looks like a fee, a get-rich promise or a request to move to a chat app. Real jobs on SerioHire never ask applicants to pay or to leave the site.';
const squashText = (t) => String(t).normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '').slice(0, 2000);
const unNegate = (t) => t.replace(/\b(?:never|not|don'?t|do\s+not)\s+(?:ask|charge|require)\s+(?:you|applicants|candidates|anyone)?\s*(?:to\s+pay\s+|for\s+)?(?:(?:an?|any)\s+)?(?:[a-z]+\s+)?(?:fee|fees|deposit|charges?)\b|\b(?:no|not|never|without)\s+(?:(?!(?:but|and|then|however|except)\b)[a-z]+\s+){0,2}?(?:fee|fees|deposit|charges?)\b|\b(?:fee|fees|deposit|charges?)\s+(?:is\s+|are\s+)?(?:waived|not\s+(?:charged|required))\b/gi, ' ');
export function screenPost(t) {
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
const ALLOWED = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

// R23 public counters live in db.stats and only ever go up. Old databases get them derived once, on load (the demo's backfill).
function migrateStats(db) {
  db.apps.forEach((a) => { if (a.status === 'offered') { a.offerCounted = true; a.offeredAt = a.offeredAt || a.updated || Date.now(); } });
  db.stats = { jobsPosted: db.jobs.length, offersMade: db.apps.filter((a) => a.offerCounted === true).length };
}
// Each person who has applied, once. The flag sits on the user so later applications add nothing (the server does the same).
function migrateApplicants(db) {
  const who = new Set(db.apps.map((a) => a.applicant).filter(Boolean));
  who.forEach((e) => { if (db.users[e]) db.users[e].applicantCounted = true; });
  db.stats.applicants = who.size;
}
const load = () => { const db = JSON.parse(localStorage.getItem(KEY) || '{"users":{},"jobs":[],"apps":[],"talent":[],"invites":[],"session":null}'); if (!db.stats) migrateStats(db); if (db.stats.applicants === undefined) migrateApplicants(db); return db; };
const save = (db) => localStorage.setItem(KEY, JSON.stringify(db));
const cleanSkills = (v) => { const seen = new Set(); return String(v || '').split(',').map(x => x.trim().replace(/\s+/g, ' ').slice(0, 30)).filter(x => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, RULES.skillsMax); };
const id = () => Math.random().toString(36).slice(2, 10);

function toDataUrl(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res({ name: file.name, type: file.type, data: r.result });
    r.onerror = () => rej(new Error('Could not read the file.'));
    r.readAsDataURL(file);
  });
}
function checkFile(file, required) {
  if (!file) { if (required) throw new Error('Please attach your resume.'); return; }
  if (!ALLOWED.includes(file.type)) throw new Error('Only PDF or Word files are allowed.');
  if (file.size > LIMITS.fileMaxBytes) throw new Error(`File is too large (max ${Math.round(LIMITS.fileMaxBytes / 1024)} KB in this demo).`);
}
function me(db) {
  const u = db.session && db.users[db.session];
  if (!u) throw new Error('Please sign in.');
  return u;
}
function spend(u) {
  if (u.credits < 1) throw new Error('NO_CREDITS');
  u.credits -= 1;
}

// R25 demo helpers. Challenges live in the demo db for 5 minutes and are removed when read, pass or fail.
const PK = { max: 10, ms: 5 * 60e3, timeout: 300000, generic: 'That did not work. Try again, or send yourself a sign-in link.' };
const b64 = (a) => btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rnd = (n) => b64(crypto.getRandomValues(new Uint8Array(n)));
const by = (v) => { try { v ? sessionStorage.setItem('jb_by', v) : sessionStorage.removeItem('jb_by'); } catch { /* storage may be blocked */ } };
function putChallenge(db, ceremonyId, o) { db.pkc = db.pkc || {}; db.pkc[ceremonyId] = { ...o, created: Date.now() }; Object.keys(db.pkc).forEach((k) => { if (Date.now() - db.pkc[k].created > PK.ms) delete db.pkc[k]; }); save(db); }
function takeChallenge(db, ceremonyId, type, response, cdType) {
  const ch = (db.pkc || {})[ceremonyId]; if (db.pkc) delete db.pkc[ceremonyId];
  try {
    const cd = JSON.parse(atob(response.response.clientDataJSON.replace(/-/g, '+').replace(/_/g, '/')));
    const ok = ch && ch.type === type && Date.now() - ch.created < PK.ms && cd.type === cdType && cd.origin === location.origin && cd.challenge === ch.challenge;
    return ok ? ch : null;
  } catch { return null; }
}

export const store = {
  session() { const db = load(); return db.session ? db.users[db.session] : null; },
  signIn({ email, name, role }) {
    const db = load();
    email = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address.');
    let u = db.users[email];
    if (!u) {
      u = db.users[email] = { email, name: name.trim() || 'Member', role: 'member', credits: 2, currency: 'INR' };
    }
    db.session = email; save(db); by('email'); return u;
  },
  // Demo versions of Google and phone sign-in. The demo code is always 123456.
  signInGoogle() {
    const db = load(); const email = 'demo.google@example.com';
    db.users[email] = db.users[email] || { email, name: 'Demo Google', role: 'member', credits: 2, currency: 'INR' };
    db.session = email; save(db); return db.users[email];
  },
  phoneStart(number) {
    const n = String(number || '').replace(/[\s()-]/g, ''); const e164 = /^\d{10}$/.test(n) ? `+91${n}` : n;
    if (!/^\+91[6-9]\d{9}$/.test(e164)) throw new Error('Enter a 10-digit Indian mobile number. Other countries: use Google or email.');
    this._phone = e164; return { phone: e164 };
  },
  phoneVerify({ code, name }) {
    if (!this._phone) throw new Error('Request a code first.');
    if (String(code || '').trim() !== '123456') throw new Error('That code is not right. Check it and try again.');
    const db = load(); const k = this._phone;
    db.users[k] = db.users[k] || { email: k, name: (name || '').trim() || 'Member', role: 'member', credits: 2, currency: 'INR' };
    db.session = k; save(db); this._phone = null; return db.users[k];
  },
  signOut() { const db = load(); db.session = null; save(db); by(''); },

  // R25 demo passkeys: same method names and the same ceremony rules as the Firebase version (one-time challenge, 5 minutes, origin, user handle),
  // but no signature check (the demo has no server). The browser side is real: tests drive it with a CDP virtual authenticator.
  passkeyAuthOptions() { const db = load(); const ceremonyId = rnd(16); const challenge = rnd(32); putChallenge(db, ceremonyId, { type: 'auth', challenge });
    return { ceremonyId, options: { challenge, rpId: location.hostname, allowCredentials: [], userVerification: 'required', timeout: PK.timeout } }; },
  passkeySignIn({ ceremonyId, response }) {
    const db = load(); const ch = takeChallenge(db, ceremonyId, 'auth', response, 'webauthn.get'); const c = (db.passkeys || []).find((p) => p.id === response.id);
    const uh = response.response && response.response.userHandle;
    if (!ch || !c || (uh && uh !== (db.pkUsers || {})[c.uid]) || !db.users[c.uid]) { save(db); throw new Error(PK.generic); }
    c.lastUsedAt = Date.now(); db.session = c.uid; save(db); by('passkey'); return db.users[c.uid];
  },
  passkeyRegisterOptions() {
    const db = load(); const u = me(db); const mine = (db.passkeys || []).filter((p) => p.uid === u.email);
    if (mine.length >= PK.max) throw new Error('You have the most passkeys allowed (10). Remove one first.');
    db.pkUsers = db.pkUsers || {}; db.pkUsers[u.email] = db.pkUsers[u.email] || rnd(32); const ceremonyId = rnd(16); const challenge = rnd(32); putChallenge(db, ceremonyId, { type: 'reg', uid: u.email, challenge });
    return { ceremonyId, options: { rp: { name: 'SerioHire', id: location.hostname }, user: { id: db.pkUsers[u.email], name: u.email, displayName: u.name }, challenge,
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: PK.timeout, attestation: 'none',
      excludeCredentials: mine.map((p) => ({ type: 'public-key', id: p.id })), authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' } } };
  },
  passkeyRegisterVerify({ ceremonyId, response, name }) {
    const db = load(); const u = me(db); const ch = takeChallenge(db, ceremonyId, 'reg', response, 'webauthn.create');
    const mine = (db.passkeys || []).filter((p) => p.uid === u.email);
    if (!ch || ch.uid !== u.email || mine.length >= PK.max || mine.some((p) => p.id === response.id)) { save(db); throw new Error(PK.generic); }
    let nm = String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 40); if (!nm) { let n = 1; while (mine.some((p) => p.name === `Passkey ${n}`)) n++; nm = `Passkey ${n}`; }
    const row = { id: response.id, uid: u.email, name: nm, createdAt: Date.now(), lastUsedAt: null }; (db.passkeys = db.passkeys || []).push(row); save(db);
    return { id: row.id, name: nm, createdAt: row.createdAt };
  },
  listPasskeys() { const db = load(); const u = me(db); return (db.passkeys || []).filter((p) => p.uid === u.email).map((p) => ({ id: p.id, name: p.name, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt, synced: false })); },
  removePasskey({ id }) { const db = load(); const u = me(db); const n = (db.passkeys || []).length; db.passkeys = (db.passkeys || []).filter((p) => !(p.id === id && p.uid === u.email));
    if (db.passkeys.length === n) throw new Error('Passkey not found.'); save(db); return { ok: true }; },
  setCurrency(c) { const db = load(); me(db).currency = c; save(db); },

  // Wallet. In production the credit is added by the payment webhook, never by the browser.
  sitePaused() { return demoPaused(); },
  testCheckout(credits) { assertOpen(); const db = load(); const u = me(db); u.credits += credits; (db.purchases = db.purchases || []).push({ owner: u.email, credits, created: Date.now() }); save(db); return u.credits; },
  history() { const db = load(); const u = me(db); const mine = (a, f) => (a || []).filter((x) => x[f] === u.email);
    return [...mine(db.purchases, 'owner').map((p) => ({ at: p.created, title: `Bought ${p.credits} credit${p.credits === 1 ? '' : 's'}`, detail: '', credits: p.credits, status: 'Paid' })),
      ...mine(db.jobs, 'owner').map((j) => ({ at: j.created, title: 'Posted a job', detail: j.title, credits: j.ownerFree ? 0 : -1, status: j.ownerFree ? 'Free' : 'Done' })),
      ...mine(db.talent, 'owner').map((t) => ({ at: t.created, title: 'Posted skills', detail: t.headline, credits: t.ownerFree ? 0 : -1, status: t.ownerFree ? 'Free' : 'Done' })),
      ...mine(db.refunds, 'owner').map((r) => ({ at: r.created, title: 'Credit returned', detail: 'The employer had not signed in', credits: 1, status: 'Refunded' })),
      ...mine(db.apps, 'applicant').map((a) => ({ at: a.created, title: 'Applied to a job', detail: a.jobTitle, credits: a.free ? 0 : -1, status: a.free ? 'Free' : a.status[0].toUpperCase() + a.status.slice(1) }))].sort((a, b) => b.at - a.at); },

  listJobs({ q = '', location = '' } = {}) {
    const db = load(); const lc = location.toLowerCase(), qq = q.toLowerCase();
    return db.jobs.filter(j => j.open && (j.expires || Infinity) > Date.now() &&
      (!lc || j.location.toLowerCase().includes(lc)) &&
      (!qq || (j.title + ' ' + j.description).toLowerCase().includes(qq)))
      .sort((a, b) => b.created - a.created);
  },
  // R23: public totals, no sign-in needed. Same shape as the Firebase store; null when unavailable.
  publicStats() { try { const { jobsPosted, applicants } = load().stats; return { jobsPosted, applicants }; } catch { return null; } },
  siteStats() { return this.publicStats(); },
  getJob(jid) { return load().jobs.find(j => j.id === jid); },
  async createJob({ title, location, currency, current, expected, description }, file) {
    const db = load(); const u = me(db); assertOpen();
    if (!title.trim() || !location.trim()) throw new Error('Title and location are required.');
    if (description.length > LIMITS.descMax) throw new Error(`Description is limited to ${LIMITS.descMax} characters.`);
    const bad = screenPost(`${title} ${location} ${description}`); if (bad) throw new Error(bad);
    if (db.jobs.filter(j => j.owner === u.email && Date.now() - j.created < DAY).length >= RULES.postsPerDay) throw new Error(`Daily limit reached: ${RULES.postsPerDay} job posts per 24 hours.`);
    checkFile(file, false);
    const jd = file ? await toDataUrl(file) : null;
    spend(u);
    const job = { id: id(), owner: u.email, ownerName: u.name, title: title.trim(), location: location.trim(), currency,
      current: Number(current) || 0, expected: Number(expected) || 0, description: description.trim(), jd, open: true, created: Date.now(), expires: Date.now() + RULES.jobDays * DAY, reporters: [] };
    db.jobs.push(job); db.stats.jobsPosted += 1; save(db); return job; // the counter moves with the post in the same save
  },
  // Reports hide a job automatically once enough different people flag it.
  reportJob(jid) {
    const db = load(); const u = me(db); const j = db.jobs.find(x => x.id === jid); if (!j) throw new Error('Job not found.');
    j.reporters = j.reporters || [];
    if (j.reporters.includes(u.email)) throw new Error('You already reported this job.');
    j.reporters.push(u.email); if (j.reporters.length >= RULES.reportsToHide) { j.open = false; this.demoClosed?.(db, j); } save(db);
  },
  myJobs() { const db = load(); const u = me(db); return db.jobs.filter(j => j.owner === u.email).sort((a, b) => b.created - a.created); },
  closeJob(jid) { const db = load(); const j = db.jobs.find(x => x.id === jid && x.owner === me(db).email); if (j) { j.open = false; this.demoClosed?.(db, j); save(db); } },

  // "I am looking for work" posts (1 credit). Posters browse them and invite people to a job; contact happens through an application.
  createTalent({ headline, location, skills, about = '', currency, expected, laidOff }) {
    const db = load(); const u = me(db); assertOpen(); db.talent = db.talent || [];
    const sk = cleanSkills(skills);
    if (!String(headline).trim() || !String(location).trim()) throw new Error('Role wanted and location are required.');
    if (!sk.length) throw new Error('Add at least one skill.');
    if (about.length > LIMITS.descMax) throw new Error(`About you is limited to ${LIMITS.descMax} characters.`);
    const bad = screenPost(`${headline} ${location} ${about} ${sk.join(' ')}`); if (bad) throw new Error(bad);
    if (db.talent.filter(t => t.owner === u.email && Date.now() - t.created < DAY).length >= RULES.talentPerDay) throw new Error(`Daily limit reached: ${RULES.talentPerDay} posts per 24 hours.`);
    spend(u);
    const t = { id: id(), owner: u.email, ownerName: u.name, headline: headline.trim(), location: location.trim(), skills: sk, about: about.trim(), currency, expected: Number(expected) || 0,
      laidOff: !!laidOff, open: true, created: Date.now(), expires: Date.now() + RULES.talentDays * DAY };
    db.talent.push(t); save(db); return t;
  },
  listTalent({ q = '', location = '' } = {}) {
    const db = load(); const u = me(db);
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (db.talent || []).filter(t => t.open && t.expires > Date.now() && (!location || t.location.toLowerCase().includes(location.toLowerCase()))
      && words.every(w => (t.headline + ' ' + t.skills.join(' ') + ' ' + t.about).toLowerCase().includes(w)))
      .sort((a, b) => (b.laidOff - a.laidOff) || b.created - a.created)
      .map(({ owner, ...pub }) => ({ ...pub, invited: (db.invites || []).filter(i => i.talentId === pub.id && i.jobOwner === u.email).map(i => i.jobId) }));
  },
  myTalent() { const db = load(); const u = me(db); return (db.talent || []).filter(t => t.owner === u.email).sort((a, b) => b.created - a.created); },
  closeTalent(tid) { const db = load(); const t = (db.talent || []).find(x => x.id === tid && x.owner === me(db).email); if (t) { t.open = false; save(db); } },
  invite(talentId, jobId) {
    const db = load(); const u = me(db); assertOpen(); db.invites = db.invites || [];
    const job = db.jobs.find(j => j.id === jobId && j.owner === u.email && j.open && j.expires > Date.now()); if (!job) throw new Error('Choose one of your open jobs.');
    const t = (db.talent || []).find(x => x.id === talentId && x.open && x.expires > Date.now()); if (!t) throw new Error('This post is no longer open.');
    if (db.invites.some(i => i.jobId === jobId && i.talentId === talentId)) throw new Error('You already invited this person to this job.');
    if (job.unclaimed) throw new Error('You cannot invite from a job added for someone else.');
    if (db.invites.filter(i => i.jobOwner === u.email && Date.now() - i.created < DAY).length >= RULES.invitesPerDay) throw new Error(`Daily limit reached: ${RULES.invitesPerDay} invitations per 24 hours.`);
    const to = t.unclaimed ? `unclaimed:${talentId}` : t.owner;
    db.invites.push({ id: id(), jobId, jobTitle: job.title, jobOwner: u.email, talentId, talentOwner: to, created: Date.now() });
    news(db, { to, kind: 'invites', actor: u.email }); if (t.unclaimed) this.demoActivity?.(db, 'invitation', talentId); save(db);
  },
  myInvites() { const db = load(); const u = me(db); return (db.invites || []).filter(i => i.talentOwner === u.email).sort((a, b) => b.created - a.created); },

  async apply(jobId, file, note = '') {
    const db = load(); const u = me(db); assertOpen();
    const job = db.jobs.find(j => j.id === jobId);
    if (!job || !job.open) throw new Error('This job is no longer open.');
    if (job.owner === u.email) throw new Error('You cannot apply to your own job.');
    if (db.apps.some(a => a.jobId === jobId && a.applicant === u.email)) throw new Error('You already applied to this job.');
    const badNote = screenText(note); if (badNote) throw new Error(badNote);
    if (db.apps.filter(a => a.applicant === u.email && Date.now() - a.created < DAY).length >= RULES.appsPerDay) throw new Error(`Daily limit reached: ${RULES.appsPerDay} applications per 24 hours.`);
    checkFile(file, true);
    const resume = await toDataUrl(file);
    const invited = (db.invites || []).some(i => i.jobId === jobId && i.talentOwner === u.email);
    const free = invited && (u.freeInvitedApps || 0) < RULES.freeInvitedApps; // invited: first 2 applications are free
    if (free) u.freeInvitedApps = (u.freeInvitedApps || 0) + 1; else spend(u);
    const app = { id: id(), free, jobId, jobTitle: job.title, applicant: u.email, applicantName: u.name, resume, note: note.trim().slice(0, 200), status: 'applied', created: Date.now(), updated: Date.now() };
    // R26: an application to an unclaimed imported job is held; the account that added the job cannot open it.
    if (job.unclaimed) Object.assign(app, { held: true, jobOwner: `unclaimed:${jobId}`, refundDueAt: Date.now() + 10 * DAY });
    db.apps.push(app); if (app.held) this.demoActivity?.(db, 'application', jobId, app.refundDueAt);
    news(db, { to: app.jobOwner || job.owner, kind: 'jobs', actor: u.email }); // R28: a held application tells nobody
    if (u.applicantCounted !== true) { u.applicantCounted = true; db.stats.applicants += 1; } // R23: once per person, in the same save
    save(db); return app;
  },
  myApplications() { const db = load(); const u = me(db); this.demoSweep?.(db); return db.apps.filter(a => a.applicant === u.email).sort((a, b) => b.created - a.created); },
  applicantsFor(jobId) {
    const db = load(); const u = me(db);
    const j = db.jobs.find(x => x.id === jobId && x.owner === u.email);
    return j ? db.apps.filter(a => a.jobId === jobId && !a.held) : [];
  },
  resumeFile(appId) {
    const db = load(); const u = me(db); const a = db.apps.find(x => x.id === appId);
    const j = a && !a.held && db.jobs.find(x => x.id === a.jobId && x.owner === u.email);
    if (!j) throw new Error('Not allowed.');
    return { url: a.resume.data, name: a.resume.name };
  },
  setStatus(appId, status) {
    const db = load(); const u = me(db);
    if (!STATUSES.includes(status)) throw new Error('Unknown status.');
    const a = db.apps.find(x => x.id === appId);
    const j = a && !a.held && db.jobs.find(x => x.id === a.jobId && x.owner === u.email);
    if (!j) throw new Error('Not allowed.');
    if (a.status !== status) news(db, { to: a.applicant, kind: 'status', actor: u.email, id: a.id }); // R28
    a.status = status; a.updated = Date.now();
    if (status === 'offered' && a.offerCounted !== true) { a.offerCounted = true; a.offeredAt = a.updated; db.stats.offersMade += 1; } // once per application, never decremented
    save(db);
  },
};
// R28 demo updates: counts, the email setting and a pretend daily email.
Object.assign(store, demoUpdates({ load, save, me }));
// R26 demo owner import (no real email).
Object.assign(store, demoImports({ load, save, me, id, screenPost, cleanSkills, assertOpen }));
