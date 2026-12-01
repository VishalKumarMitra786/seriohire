// Demo data layer (localStorage). Same method names as the Firebase version so the UI does not change.
// Every paid action spends 1 credit, atomically with the write (server-side in production).
const KEY = 'jb_demo_v1';
export const STATUSES = ['applied', 'shortlisted', 'interview', 'offered', 'rejected'];
export const LIMITS = { descMax: 280, fileMaxBytes: 700 * 1024 }; // demo cap; production cap is 2 MB in storage.rules
const ALLOWED = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

const load = () => JSON.parse(localStorage.getItem(KEY) || '{"users":{},"jobs":[],"apps":[],"session":null}');
const save = (db) => localStorage.setItem(KEY, JSON.stringify(db));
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

export const store = {
  session() { const db = load(); return db.session ? db.users[db.session] : null; },
  signIn({ email, name, role }) {
    const db = load();
    email = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address.');
    let u = db.users[email];
    if (!u) {
      if (!['poster', 'seeker'].includes(role)) throw new Error('Choose a role.');
      u = db.users[email] = { email, name: name.trim() || email.split('@')[0], role, credits: 0, currency: 'INR' };
    }
    db.session = email; save(db); return u;
  },
  signOut() { const db = load(); db.session = null; save(db); },
  setCurrency(c) { const db = load(); me(db).currency = c; save(db); },

  // Wallet. In production the credit is added by the payment webhook, never by the browser.
  testCheckout(credits) { const db = load(); const u = me(db); u.credits += credits; save(db); return u.credits; },

  listJobs({ q = '', location = '' } = {}) {
    const db = load(); const lc = location.toLowerCase(), qq = q.toLowerCase();
    return db.jobs.filter(j => j.open &&
      (!lc || j.location.toLowerCase().includes(lc)) &&
      (!qq || (j.title + ' ' + j.description).toLowerCase().includes(qq)))
      .sort((a, b) => b.created - a.created);
  },
  getJob(jid) { return load().jobs.find(j => j.id === jid); },
  async createJob({ title, location, currency, current, expected, description }, file) {
    const db = load(); const u = me(db);
    if (u.role !== 'poster') throw new Error('Only posters can post jobs.');
    if (!title.trim() || !location.trim()) throw new Error('Title and location are required.');
    if (description.length > LIMITS.descMax) throw new Error(`Description is limited to ${LIMITS.descMax} characters.`);
    checkFile(file, false);
    const jd = file ? await toDataUrl(file) : null;
    spend(u);
    const job = { id: id(), owner: u.email, ownerName: u.name, title: title.trim(), location: location.trim(), currency,
      current: Number(current) || 0, expected: Number(expected) || 0, description: description.trim(), jd, open: true, created: Date.now() };
    db.jobs.push(job); save(db); return job;
  },
  myJobs() { const db = load(); const u = me(db); return db.jobs.filter(j => j.owner === u.email).sort((a, b) => b.created - a.created); },
  closeJob(jid) { const db = load(); const j = db.jobs.find(x => x.id === jid && x.owner === me(db).email); if (j) { j.open = false; save(db); } },

  async apply(jobId, file, note = '') {
    const db = load(); const u = me(db);
    if (u.role !== 'seeker') throw new Error('Only applicants can apply.');
    const job = db.jobs.find(j => j.id === jobId);
    if (!job || !job.open) throw new Error('This job is no longer open.');
    if (db.apps.some(a => a.jobId === jobId && a.applicant === u.email)) throw new Error('You already applied to this job.');
    checkFile(file, true);
    const resume = await toDataUrl(file);
    spend(u);
    const app = { id: id(), jobId, jobTitle: job.title, applicant: u.email, applicantName: u.name, resume, note: note.trim().slice(0, 200), status: 'applied', created: Date.now(), updated: Date.now() };
    db.apps.push(app); save(db); return app;
  },
  myApplications() { const db = load(); const u = me(db); return db.apps.filter(a => a.applicant === u.email).sort((a, b) => b.created - a.created); },
  applicantsFor(jobId) {
    const db = load(); const u = me(db);
    const j = db.jobs.find(x => x.id === jobId && x.owner === u.email);
    return j ? db.apps.filter(a => a.jobId === jobId) : [];
  },
  setStatus(appId, status) {
    const db = load(); const u = me(db);
    if (!STATUSES.includes(status)) throw new Error('Unknown status.');
    const a = db.apps.find(x => x.id === appId);
    const j = a && db.jobs.find(x => x.id === a.jobId && x.owner === u.email);
    if (!j) throw new Error('Not allowed.');
    a.status = status; a.updated = Date.now(); save(db);
  },
};
