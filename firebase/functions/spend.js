// R27 monthly spend pause (docs/sdlc/adr/0005-spend-pause.md). Cloud Billing budget -> Pub/Sub -> this state.
// It only writes two Firestore documents: it never touches billing or IAM. No Firebase imports, so it is unit tested directly.
// spendState/current is server only (the owner may set `override` in the console); siteStatus/public is the one flag clients read.
'use strict';

const TOPIC = 'seriohire-budget';
const STATE = 'spendState/current';
const PUBLIC = 'siteStatus/public';
const DEFAULT_LIMIT = 5000;
// Keep identical to PAUSED_MSG in public/js/store.js (a test enforces it).
const PAUSED_MSG = 'Paused for now: no new posts, applications, invitations or payments. Nothing was charged. Please try again later.';

const limitOf = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : DEFAULT_LIMIT; };

// Cloud Billing budget months run on US Pacific time.
const PACIFIC = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' });
function monthOf(ms) {
  const p = Object.fromEntries(PACIFIC.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}`;
}

// `data` is the base64 Pub/Sub payload of a budget notification. Returns { month, cost } or { error }.
function parseBudget(data) {
  let m;
  try { m = JSON.parse(Buffer.from(String(data || ''), 'base64').toString('utf8')); } catch { return { error: 'not-json' }; }
  if (!m || typeof m !== 'object') return { error: 'not-json' };
  if (m.currencyCode !== 'INR') return { error: 'not-inr' };
  const start = typeof m.costIntervalStart === 'string' ? Date.parse(m.costIntervalStart) : NaN;
  if (typeof m.costAmount !== 'number' || !Number.isFinite(m.costAmount) || m.costAmount < 0 || !Number.isFinite(start)) return { error: 'bad-fields' };
  return { month: monthOf(start + 12 * 36e5), cost: m.costAmount }; // +12 h: safe whether the start is midnight Pacific or UTC
}

const overrideOf = (s) => String((s && s.override) || '').trim().toLowerCase();
function isPaused(s) {
  const o = overrideOf(s);
  if (o === 'pause') return true;
  if (o === 'resume') return false;
  return !!s && s.auto === true;
}

// Order and duplicates do not matter: only the current budget month counts, and within it the highest cost seen.
function nextState(prev, { month, cost }, limit, now) {
  const current = monthOf(now);
  if (month < current || (prev && prev.month > month)) return { skip: 'old-month' };
  if (month > current) return { skip: 'future-month' };
  const same = !!prev && prev.month === month;
  const highest = same ? Math.max(Number(prev.cost) || 0, cost) : cost;
  const state = { ...(prev || {}), month, cost: highest, limit, auto: highest >= limit, updatedAt: now };
  if (!same && prev && prev.month && overrideOf(prev) === 'resume') delete state.override; // a manual resume lasts for its month only
  return { state };
}

function createSpend({ db, HttpsError, limit, now = Date.now, log = console }) {
  const read = async () => (await db.doc(STATE).get()).data();
  const paused = async () => isPaused(await read());
  const assertOpen = async () => { if (await paused()) throw new HttpsError('failed-precondition', PAUSED_MSG); };
  const flipped = (before, after, how) => { if (before !== after) log.error(after ? 'SPEND PAUSE ON' : 'SPEND PAUSE OFF', how); };

  async function onBudget(data) {
    const msg = parseBudget(data);
    if (msg.error) { log.error('SPEND BUDGET IGNORED', msg.error); return { ignored: msg.error }; }
    const r = await db.runTransaction(async (tx) => {
      const prev = (await tx.get(db.doc(STATE))).data();
      const n = nextState(prev, msg, limitOf(limit()), now());
      if (n.skip) return n;
      tx.set(db.doc(STATE), n.state);
      tx.set(db.doc(PUBLIC), { paused: isPaused(n.state) });
      return { ...n, before: isPaused(prev) };
    });
    if (r.skip) { log[r.skip === 'old-month' ? 'warn' : 'error']('SPEND BUDGET IGNORED', r.skip); return { ignored: r.skip }; }
    const after = isPaused(r.state);
    flipped(r.before, after, `month ${r.state.month} cost ${r.state.cost} limit ${r.state.limit}`);
    return { paused: after };
  }

  // Runs on every write to the state document, so a change made by hand in the console reaches the public flag.
  // Reads the document again, so late or repeated events cannot put back an old value.
  async function mirror() {
    const r = await db.runTransaction(async (tx) => {
      const [state, pub] = await Promise.all([tx.get(db.doc(STATE)), tx.get(db.doc(PUBLIC))]);
      const after = isPaused(state.data());
      const before = pub.exists ? pub.data().paused === true : false;
      if (!pub.exists || pub.data().paused !== after) tx.set(db.doc(PUBLIC), { paused: after });
      return { before, after, override: overrideOf(state.data()) };
    });
    if (r.override && r.override !== 'pause' && r.override !== 'resume') log.error('SPEND OVERRIDE UNKNOWN: use pause or resume, or delete the field');
    flipped(r.before, r.after, 'manual change');
    return { paused: r.after };
  }

  return { paused, assertOpen, onBudget, mirror };
}

module.exports = { createSpend, parseBudget, nextState, isPaused, monthOf, limitOf, TOPIC, STATE, PUBLIC, DEFAULT_LIMIT, PAUSED_MSG };
