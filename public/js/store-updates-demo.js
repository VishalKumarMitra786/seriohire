// R28 demo updates: the same method names and rules as the Cloud Functions, with a pretend mailer.
// NO email is ever sent: messages are kept in db.outbox. Email is off, as on every server, until localStorage jb_demo_updates is "1".
const GENERIC = 'This link does not work.';
const LINES = { jobs: 'New applications on your jobs', invites: 'New invitations to apply', status: 'Status changes on your applications' };
const emailOn = () => { try { return localStorage.getItem('jb_demo_updates') === '1'; } catch { return false; } };
const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
const token = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unseen = (n, k) => (k === 'status' ? Object.keys((n && n.status) || {}).length : (n && n[k]) || 0);

// Called by the demo store before it saves the action. A held (unclaimed) id has no account, so nobody is told.
export function record(db, { to, kind, actor, id }) {
  if (!to || to === actor || to.startsWith('unclaimed:')) return;
  const n = ((db.notices = db.notices || {})[to] = db.notices[to] || {});
  if (kind === 'status') n.status = { ...n.status, [id]: true }; else n[kind] = (n[kind] || 0) + 1;
  if (emailOn()) { const q = ((db.queue = db.queue || {})[to] = db.queue[to] || {}); q[kind] = true; q.at = Date.now(); }
}

export function demoUpdates({ load, save, me }) {
  return {
    newCounts() { const db = load(); const u = db.session && db.users[db.session]; if (!u) return null; const n = (db.notices || {})[u.email]; return { jobs: unseen(n, 'jobs'), invites: unseen(n, 'invites'), status: unseen(n, 'status') }; },
    seenNews(kinds) { const db = load(); const n = (db.notices || {})[me(db).email]; if (!n) return; kinds.forEach((k) => { n[k] = k === 'status' ? {} : 0; }); save(db); },
    setEmailUpdates(on) { const db = load(); me(db).emailOff = on !== true; save(db); },
    stopUpdateEmail(ref) {
      const db = load(); const hit = Object.entries(db.stopTokens || {}).find(([email, t]) => `${email}.${t}` === ref);
      if (!hit || !db.users[hit[0]]) throw new Error(GENERIC);
      db.users[hit[0]].emailOff = true; save(db); return { ok: true };
    },
    // Stands in for the daily task (tests call it). At most one pretend email per person per day.
    runUpdateDigest() {
      if (!emailOn()) return { sent: 0 };
      const db = load(); db.outbox = db.outbox || []; db.stopTokens = db.stopTokens || {}; let sent = 0;
      for (const [email, q] of Object.entries(db.queue || {})) {
        if (!q.at || q.sentDay === today()) continue;
        const u = db.users[email];
        const kinds = Object.keys(LINES).filter((k) => q[k] && unseen((db.notices || {})[email], k) > 0);
        if (!u || u.emailOff || !email.includes('@') || (db.suppressed || {})[email] || !kinds.length) { db.queue[email] = { sentDay: q.sentDay }; continue; }
        if (db.outbox.filter((m) => Date.now() - m.at < 864e5).length >= 95) break; // the shared daily cap
        const t = (db.stopTokens[email] = db.stopTokens[email] || token());
        db.outbox.push({ at: Date.now(), to: email, subject: 'You have updates on SerioHire', text: ['There is something new for you:', ...kinds.map((k) => `- ${LINES[k]}`),
          `${location.origin}/`, 'To stop these emails, open this link (no sign-in needed):', `${location.origin}/#/stop-email/${email}.${t}`].join('\n') });
        db.queue[email] = { sentDay: today() }; sent += 1;
      }
      save(db); return { sent };
    },
  };
}
