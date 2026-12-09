// R26 demo owner import: the same method names and rules as the Cloud Functions, with a pretend mailer.
// NO email is ever sent: messages are kept in db.outbox. An address starting "fail" pretends the provider refused it.
import { cleanAddress, claimEmail, suggestAddress, HOW } from './import-rules.js';
const DAY = 864e5;
export const DEMO_OWNER = 'owner@example.com';
const L = { jobsPerDay: 50, skillsPerDay: 10, emailsPerDay: 90, resends: 3, jobDays: 30, heldDays: 10 };
const FLAG_KEY = 'jb_demo_import';
// On in the demo only (real projects default to off); a test can switch parts off through localStorage.
const flags = () => { let o = {}; try { o = JSON.parse(localStorage.getItem(FLAG_KEY) || '{}'); } catch { /* ignore */ } return { enabled: true, emailEnabled: true, anyone: true, ai: true, people: true, ...o }; };
const GENERIC = 'This link does not work.';
const token = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function demoImports({ load, save, me, id, screenPost, cleanSkills, assertOpen }) {
  const open = () => { const db = load(); db.imports = db.imports || {}; db.suppressed = db.suppressed || {}; db.addressUse = db.addressUse || {}; db.outbox = db.outbox || []; db.talent = db.talent || []; db.invites = db.invites || []; return db; };
  const owner = (db) => { const u = me(db); if (u.email !== DEMO_OWNER) throw new Error('Owner only.'); return u; };
  const switchedOn = () => { const f = flags(); if (!f.enabled) throw new Error('Import is switched off.'); if (!f.emailEnabled) throw new Error('Email is switched off, so nothing can be published.'); return f; };
  const postOf = (db, i, pid) => (i.kind === 'job' ? db.jobs : db.talent).find((p) => p.id === pid);
  const takeSlot = (db, address) => {
    const k = claimEmail(address); const t = Date.now(); const times = (db.addressUse[k] || []).filter((x) => t - x < 30 * DAY);
    if (times.some((x) => t - x < DAY)) throw new Error('Only one notice a day can go to this address. Try tomorrow.');
    if (times.length >= 3) throw new Error('This address already had 3 notices in 30 days.');
    if (db.outbox.filter((m) => t - m.at < DAY).length >= L.emailsPerDay) throw new Error('Today’s email limit is used up. Try tomorrow.');
    db.addressUse[k] = [...times, t];
  };
  // The pretend send: accepted mail opens a pending post (and counts a job once); refused mail gives the slot back.
  const send = (db, pid) => {
    const i = db.imports[pid]; const p = postOf(db, i, pid);
    if (i.email.startsWith('fail')) { i.error = 'http_422'; db.addressUse[claimEmail(i.email)].pop(); return { sent: false, live: i.status === 'unclaimed' }; }
    const t = token(); i.tokens.push({ token: t, expires: Date.now() + 90 * DAY });
    db.outbox.push({ at: Date.now(), to: i.email, subject: `A ${i.kind === 'job' ? 'job post' : 'skills post'} was added for you on SerioHire`, text: `To see the post, remove it, or stop these emails, open this link:\n${location.origin}/#/remove/${pid}.${t}` });
    i.error = ''; i.sends += 1;
    if (i.status === 'pending' && !db.suppressed[claimEmail(i.email)] && !i.stopEmails && p) {
      i.status = 'unclaimed'; p.open = true; p.created = Date.now(); p.expires = p.created + L.jobDays * DAY;
      if (i.kind === 'job') db.stats.jobsPosted += 1;
    }
    return { sent: true, live: i.status === 'unclaimed' };
  };
  const remove = (db, pid, suppress) => {
    const i = db.imports[pid]; if (!i) throw new Error('Unknown post.');
    if (i.status === 'claimed') throw new Error('This post has been taken over and cannot be removed here.');
    if (suppress) db.suppressed[i.emailHash] = Date.now();
    if (i.status === 'removed') return { ok: true };
    if (i.kind === 'job') {
      const p = postOf(db, i, pid);
      if (p) Object.assign(p, { open: false, title: 'Removed post', location: '', ownerName: '', description: '', expected: 0, current: 0, jd: null });
      db.apps.filter((a) => a.jobId === pid).forEach((a) => {
        a.jobTitle = 'Removed post'; if (!a.held) return;
        if (!a.free && !a.refunded && db.users[a.applicant]) { db.users[a.applicant].credits += 1; a.refunded = true; (db.refunds = db.refunds || []).push({ owner: a.applicant, created: Date.now() }); }
        Object.assign(a, { note: '', resume: null, expired: true, refundDueAt: null });
      });
    } else {
      db.invites = db.invites.filter((x) => x.talentId !== pid); db.talent = db.talent.filter((x) => x.id !== pid);
    }
    i.status = 'removed'; delete i.email;
    return { ok: true };
  };
  const byLink = (db, ref) => {
    const [pid, tok] = String(ref || '').split('.'); const i = Object.prototype.hasOwnProperty.call(db.imports, pid) ? db.imports[pid] : null;
    if (!i || !i.tokens.some((k) => k.token === tok && k.expires > Date.now())) throw new Error(GENERIC);
    return { pid, i };
  };

  return {
    importAccess() { const db = load(); const u = db.session && db.users[db.session]; const mine = !!u && u.email === DEMO_OWNER; const f = flags(); return { owner: mine, enabled: mine && f.enabled, aiEnabled: mine && f.enabled && f.ai, peopleEnabled: mine && f.enabled && f.people }; },
    // R26 part 2 fake extractor: reads "Key: value" lines, never calls Gemini. Same rules as the server: consent, caps, known keys only, screened, nothing published.
    extractImport(d) {
      const db = open(); const u = owner(db); assertOpen(); const f = flags();
      if (!f.enabled || !f.ai) throw new Error('AI fill is switched off. Fill the form by hand.');
      if (d.kind !== 'job' && d.kind !== 'talent') throw new Error('Choose a post type.');
      if (d.kind === 'talent' && !f.people) throw new Error('AI fill for people is switched off. Fill the form by hand.');
      if (d.aiConsent !== true) throw new Error('Tick the box to say they agreed to an AI service reading their document.');
      if (!HOW.some(([v]) => v === d.how)) throw new Error('Choose how they agreed.');
      const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.agreedOn || '') || d.agreedOn > today) throw new Error('Enter the date they agreed. It cannot be in the future.');
      const hasText = typeof d.text === 'string' && d.text.trim() !== '';
      if (hasText === (d.file != null)) throw new Error('Paste text or choose one file, not both.');
      let text = d.text || '';
      if (text.length > 12000) throw new Error('Paste at most 12000 characters.');
      if (d.file) {
        let bin = ''; try { bin = atob(String(d.file.data || '')); } catch { bin = ''; }
        if (bin.length > 2 * 1024 * 1024) throw new Error('The file is over 2 MB.');
        const pdf = bin.startsWith('%PDF-'); const docx = bin.startsWith('PK') && bin.includes('word/document.xml');
        if (!pdf && !docx) throw new Error('Only a PDF or DOCX file can be read. Paste the text instead.');
        text = bin.replace(/[^\x20-\x7e\n]/g, ' ');
      }
      const day = new Date().toISOString().slice(0, 10); const use = (db.aiUse = db.aiUse || {}); const row = (use[day] = use[day] || { n: 0, by: {} });
      if (row.n >= 50) throw new Error('AI fill is used up for today (50 a day). Fill the form by hand.');
      if ((row.by[u.email] || 0) >= 25) throw new Error('You used your 25 AI fills for today. Fill the form by hand.');
      row.n += 1; row.by[u.email] = (row.by[u.email] || 0) + 1;
      const rid = id(); (db.aiRecords = db.aiRecords || {})[rid] = { owner: u.email, kind: d.kind, at: Date.now(), used: false };
      const kv = {}; for (const line of text.split('\n')) { const m = /^\s*([A-Za-z ]{2,20}):\s*(.+)$/.exec(line); if (m) kv[m[1].trim().toLowerCase()] = m[2].trim(); }
      const job = d.kind === 'job'; const skipped = []; const fields = {};
      const keep = (key, label, v, max) => { v = String(v || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max); if (v && screenPost(v)) { skipped.push(label); v = ''; } fields[key] = v; };
      keep('ownerName', 'name', kv.company || kv.employer || kv.name, 60); keep(job ? 'title' : 'headline', job ? 'job title' : 'role wanted', kv.title || kv.role, 80);
      keep('location', 'location', kv.location, 80); keep(job ? 'description' : 'about', job ? 'description' : 'about', kv.description || kv.about, 280);
      if (!job) fields.skills = cleanSkills(kv.skills || '');
      const pay = Number(String(kv.pay || '').replace(/,/g, '')); fields.expected = Number.isFinite(pay) && pay > 0 && pay <= 1e10 ? Math.round(pay) : 0;
      if (!Object.values(fields).some((v) => (Array.isArray(v) ? v.length : v && v !== 0))) { save(db); throw new Error('The AI could not find anything to use. Fill the form by hand.'); }
      save(db); return { recordId: rid, fields, skipped: [...new Set(skipped)] };
    },
    createImport(d) {
      const db = open(); const u = owner(db); assertOpen(); const f = switchedOn();
      if (d.kind !== 'job' && d.kind !== 'talent') throw new Error('Choose a post type.');
      if (d.kind === 'talent' && !f.people) throw new Error('Posts for people are switched off. Only job posts can be added.');
      const email = cleanAddress(d.email);
      if (!email) throw new Error('Enter one email address, with no spaces or other characters.');
      if (cleanAddress(d.emailAgain) !== email) throw new Error('The two email addresses do not match.');
      if (suggestAddress(email) && d.typoOk !== true) throw new Error(`Check the address. Did you mean ${suggestAddress(email)}?`);
      if (!f.anyone && claimEmail(email) !== DEMO_OWNER) throw new Error('On this site, email can go only to owner addresses.');
      if (!HOW.some(([v]) => v === d.how)) throw new Error('Choose how they agreed.');
      const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.agreedOn || '') || d.agreedOn > today) throw new Error('Enter the date they agreed. It cannot be in the future.');
      if (d.agreedPublish !== true || d.agreedEmail !== true) throw new Error('Tick both boxes. Publish only with their agreement.');
      const rec = d.aiRecordId ? (db.aiRecords || {})[d.aiRecordId] : null;
      if (d.aiRecordId && (!rec || rec.owner !== u.email || rec.kind !== d.kind || rec.used || Date.now() - rec.at > DAY)) throw new Error('The AI fill is no longer valid for this post. Fill it again or clear it.');
      const job = d.kind === 'job';
      const text = (v, max, label, required = true) => { const s = String(v || '').trim(); if (required && !s) throw new Error(`${label} is required.`); if (s.length > max) throw new Error(`${label} is limited to ${max} characters.`); return s; };
      const ownerName = text(d.ownerName, 60, job ? 'Employer name' : 'Name');
      const fields = job ? { ownerName, title: text(d.title, 80, 'Job title'), location: text(d.location, 80, 'Location'), description: text(d.description, 280, 'Description', false) }
        : { ownerName, headline: text(d.headline, 80, 'Role wanted'), location: text(d.location, 80, 'Location'), about: text(d.about, 280, 'About', false), skills: cleanSkills(d.skills) };
      if (!job && !fields.skills.length) throw new Error('Add at least one skill.');
      const bad = screenPost(ownerName) || screenPost(job ? `${fields.title} ${fields.location} ${fields.description}` : `${fields.headline} ${fields.location} ${fields.about} ${fields.skills.join(' ')}`);
      if (bad) throw new Error(bad);
      if (db.suppressed[claimEmail(email)]) throw new Error('That address asked us not to email it.');
      const recent = (list) => list.filter((p) => p.owner === u.email && Date.now() - p.created < DAY && (job || p.addedByOwner)).length;
      if (job && recent(db.jobs) >= L.jobsPerDay) throw new Error(`Daily limit reached: ${L.jobsPerDay} job posts.`);
      if (!job && recent(db.talent) >= L.skillsPerDay) throw new Error(`Daily limit reached: ${L.skillsPerDay} skills posts.`);
      takeSlot(db, email);
      const pid = id(); const now = Date.now();
      const base = { id: pid, owner: u.email, addedByOwner: true, unclaimed: true, ownerFree: true, currency: 'INR', expected: Number(d.expected) || 0, open: false, created: now, expires: now + L.jobDays * DAY };
      if (job) db.jobs.push({ ...base, ...fields, current: 0, jd: null, reporters: [] }); else db.talent.push({ ...base, ...fields, laidOff: false });
      db.imports[pid] = { kind: d.kind, status: 'pending', email, emailHash: claimEmail(email), tokens: [], created: now, sends: 0, resends: 0, error: '', stopEmails: false,
        consent: { how: d.how, agreedOn: d.agreedOn, agreedPublish: true, agreedEmail: true, agreedAi: !!rec, recordedAt: now } };
      if (rec) rec.used = true;
      const r = send(db, pid); save(db); return { id: pid, ...r };
    },
    listImports() {
      const db = open(); owner(db);
      return { imports: Object.entries(db.imports).map(([pid, i]) => {
        const p = postOf(db, i, pid); const gone = i.status === 'removed';
        return { id: pid, kind: i.kind, status: i.status, title: gone || !p ? 'Removed post' : (p.title || p.headline), name: gone || !p ? '' : p.ownerName,
          email: i.email ? `${i.email[0]}***@${i.email.split('@')[1]}` : '', created: i.created, live: !!p && p.open === true && p.expires > Date.now(), error: i.error, stopped: i.stopEmails,
          canResend: (i.status === 'pending' || i.status === 'unclaimed') && !i.stopEmails && !!i.email && i.resends < L.resends };
      }).sort((a, b) => b.created - a.created) };
    },
    resendImport(pid) {
      const db = open(); owner(db); assertOpen(); const f = switchedOn(); const i = db.imports[pid];
      if (!i || (i.status !== 'pending' && i.status !== 'unclaimed') || !i.email) throw new Error('This post cannot be emailed again.');
      if (!f.anyone && claimEmail(i.email) !== DEMO_OWNER) throw new Error('On this site, email can go only to owner addresses.');
      if (db.suppressed[i.emailHash] || i.stopEmails) throw new Error('That address asked us not to email it.');
      if (i.resends >= L.resends) throw new Error(`This post was already sent again ${L.resends} times.`);
      takeSlot(db, i.email); i.resends += 1; const r = send(db, pid); save(db); return r;
    },
    revokeImport(pid, suppress) { const db = open(); owner(db); const r = remove(db, pid, suppress === true); save(db); return r; },
    markImportBounced(pid) { const db = open(); owner(db); const r = remove(db, pid, true); save(db); return r; },
    // The remove link: no sign-in needed.
    previewImport(ref) {
      const db = open(); const { pid, i } = byLink(db, ref); const base = { status: i.status, kind: i.kind, stopped: i.stopEmails };
      if (i.status !== 'pending' && i.status !== 'unclaimed') return base;
      const p = postOf(db, i, pid);
      return { ...base, post: { name: p.ownerName, title: p.title || p.headline, location: p.location, text: p.description || p.about || '', skills: p.skills || [], expected: p.expected || 0, currency: p.currency || 'INR' } };
    },
    removeImport(ref) { const db = open(); const { pid } = byLink(db, ref); const r = remove(db, pid, true); save(db); return r; },
    stopImportEmail(ref) { const db = open(); const { i } = byLink(db, ref); i.stopEmails = true; db.suppressed[i.emailHash] = Date.now(); save(db); return { ok: true }; },
  };
}
