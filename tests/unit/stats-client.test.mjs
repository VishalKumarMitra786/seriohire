import test from 'node:test';
import assert from 'node:assert/strict';
// R23 client side: demo store parity, Firebase store reads/caching/setStatus, and the strip's view logic.
// Needs the loader hook: `node --import ./tests/stubs/register.mjs` (npm test does this).
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const ss = new Map(); let ssBroken = false;
globalThis.sessionStorage = { getItem: (k) => { if (ssBroken) throw new Error('blocked'); return ss.get(k) ?? null; }, setItem: (k, v) => { if (ssBroken) throw new Error('blocked'); ss.set(k, String(v)); }, removeItem: (k) => ss.delete(k) };
globalThis.location = { href: 'http://localhost/', origin: 'http://localhost', pathname: '/' };
const { store } = await import('../../public/js/store.js');
const { createStore, cleanStats } = await import('../../public/js/store-firebase.js');
const { statsView, applyStats, STATS_MIN } = await import('../../public/js/stats-strip.js');
const J = (o = {}) => ({ title: 'Dev', location: 'Pune', currency: 'INR', current: 1, expected: 2, description: 'APIs', ...o });
const PDF = { name: 'cv.pdf', type: 'application/pdf', size: 10, async arrayBuffer() { return new ArrayBuffer(1); } };
globalThis.FileReader = class { readAsDataURL() { this.result = 'data:x'; this.onload(); } };

// ---------- demo store ----------
test('R23 demo: starts at 0 and 0, readable signed out', () => {
  assert.deepEqual(store.publicStats(), { jobsPosted: 0, offersMade: 0 });
  assert.deepEqual(store.siteStats(), { jobsPosted: 0, offersMade: 0 });
});
test('R23 demo: a post counts once; rejected posts, hiding and closing never change it', async () => {
  store.signIn({ email: 'p@x.com', name: 'P', role: 'member' }); store.signIn({ email: 'p@x.com' });
  const j = await store.createJob(J()); assert.equal(store.publicStats().jobsPosted, 1);
  await assert.rejects(() => store.createJob(J({ description: 'Registration fee required' })));
  await assert.rejects(() => store.createJob(J({ title: '' })));
  assert.equal(store.publicStats().jobsPosted, 1);
  store.closeJob(j.id); for (const u of ['a@x.com', 'b@x.com', 'c@x.com']) { store.signIn({ email: u, name: 'U', role: 'member' }); store.reportJob(j.id); }
  assert.equal(store.publicStats().jobsPosted, 1); // hidden and closed still count
  store.signOut(); assert.equal(store.publicStats().jobsPosted, 1);
});
test('R23 demo: Offered counts once per application; toggling and re-offering add nothing; only the poster can set it', async () => {
  store.signIn({ email: 'p@x.com' }); const j = await store.createJob(J({ title: 'Second' }));
  store.signIn({ email: 'a@x.com' }); await store.apply(j.id, PDF);
  store.signIn({ email: 'b@x.com' }); await store.apply(j.id, PDF);
  const apps = (() => { store.signIn({ email: 'p@x.com' }); return store.applicantsFor(j.id); })();
  const before = store.publicStats().offersMade; assert.equal(before, 0);
  store.setStatus(apps[0].id, 'shortlisted'); assert.equal(store.publicStats().offersMade, 0);
  store.setStatus(apps[0].id, 'offered'); assert.equal(store.publicStats().offersMade, 1);
  store.setStatus(apps[0].id, 'rejected'); store.setStatus(apps[0].id, 'offered'); store.setStatus(apps[0].id, 'offered'); store.setStatus(apps[0].id, 'applied');
  assert.equal(store.publicStats().offersMade, 1);
  store.setStatus(apps[1].id, 'offered'); assert.equal(store.publicStats().offersMade, 2);
  const a = JSON.parse(mem.get('jb_demo_v1')).apps.find((x) => x.id === apps[0].id); assert.equal(a.offerCounted, true); assert.ok(a.offeredAt > 0);
  store.signIn({ email: 'a@x.com' }); assert.throws(() => store.setStatus(apps[0].id, 'offered'), /Not allowed/);
  store.signIn({ email: 'p@x.com' }); assert.throws(() => store.setStatus(apps[0].id, 'hired'), /Unknown status/);
  assert.equal(store.publicStats().offersMade, 2);
});
test('R23 demo: an old database without stats is migrated once from its data', () => {
  mem.set('jb_demo_v1', JSON.stringify({ users: {}, jobs: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], apps: [{ id: '1', status: 'offered' }, { id: '2', status: 'applied' }, { id: '3', status: 'offered' }], talent: [], invites: [], session: null }));
  assert.deepEqual(store.publicStats(), { jobsPosted: 3, offersMade: 2 });
  mem.set('jb_demo_v1', '{not json'); assert.equal(store.publicStats(), null); // never throws
});

// ---------- Firebase store ----------
function setup({ doc, throws = false, callables = {} } = {}) {
  let reads = 0;
  globalThis.__fb = { auth: { currentUser: null, authStateReady: async () => {} }, callables,
    getDoc: async (r) => { reads++; if (throws) throw new Error('offline'); return r.path === 'stats/public' && doc ? { exists: () => true, data: () => doc } : { exists: () => false }; }, getDocs: async () => ({ docs: [] }) };
  return { store: createStore({ storageBucket: 'b' }), reads: () => reads };
}
test('R23 firebase: publicStats is one read per page load; a second call and a fresh store inside 10 minutes read nothing more', async () => {
  ss.clear(); const a = setup({ doc: { jobsPosted: 12, offersMade: 3, updated: 1 } });
  assert.deepEqual(await a.store.publicStats(), { jobsPosted: 12, offersMade: 3 }); await a.store.siteStats(); await a.store.publicStats();
  assert.equal(a.reads(), 1);
  const b = setup({ doc: { jobsPosted: 99, offersMade: 9 } }); // new page load, same session: from sessionStorage
  assert.deepEqual(await b.store.publicStats(), { jobsPosted: 12, offersMade: 3 }); assert.equal(b.reads(), 0);
  const cache = JSON.parse(ss.get('jb_stats_v1')); cache.at -= 10 * 60 * 1000 + 1; ss.set('jb_stats_v1', JSON.stringify(cache)); // expired
  const c = setup({ doc: { jobsPosted: 99, offersMade: 9 } }); assert.deepEqual(await c.store.publicStats(), { jobsPosted: 99, offersMade: 9 }); assert.equal(c.reads(), 1);
});
test('R23 firebase: any failure is null and is not cached; bad data, missing doc and blocked storage are handled', async () => {
  ss.clear();
  assert.equal(await setup({ throws: true }).store.publicStats(), null); assert.equal(ss.get('jb_stats_v1'), undefined);
  assert.equal(await setup({}).store.publicStats(), null); // missing document
  for (const bad of [{ jobsPosted: -1, offersMade: 0 }, { jobsPosted: 1.5 }, { jobsPosted: '5', offersMade: 1 }, { jobsPosted: 1e300, offersMade: 0 }, { jobsPosted: null, offersMade: 1 }, { offersMade: NaN }])
    assert.equal(await setup({ doc: bad }).store.publicStats(), null, JSON.stringify(bad));
  assert.deepEqual(await setup({ doc: { jobsPosted: 4 } }).store.publicStats(), { jobsPosted: 4, offersMade: 0 }); // one counter not written yet = 0
  ss.set('jb_stats_v1', '{broken'); assert.deepEqual(await setup({ doc: { jobsPosted: 2, offersMade: 1 } }).store.publicStats(), { jobsPosted: 2, offersMade: 1 });
  ss.set('jb_stats_v1', JSON.stringify({ at: Date.now(), v: { jobsPosted: -5, offersMade: 1 } })); // tampered cache is ignored
  assert.deepEqual(await setup({ doc: { jobsPosted: 2, offersMade: 1 } }).store.publicStats(), { jobsPosted: 2, offersMade: 1 });
  ssBroken = true; assert.deepEqual(await setup({ doc: { jobsPosted: 7, offersMade: 0 } }).store.publicStats(), { jobsPosted: 7, offersMade: 0 }); ssBroken = false;
  assert.equal(cleanStats(null), null); assert.equal(cleanStats('x'), null);
});
test('R23 firebase: setStatus calls the setApplicationStatus function (never writes the application directly)', async () => {
  const seen = []; const { store: s } = setup({ callables: { setApplicationStatus: async (d) => { seen.push(d); return { ok: true }; } } });
  await s.setStatus('j1_a', 'offered'); assert.deepEqual(seen, [{ applicationId: 'j1_a', status: 'offered' }]);
  const { store: f } = setup({ callables: { setApplicationStatus: async () => { throw Object.assign(new Error('Not allowed.'), { code: 'functions/permission-denied' }); } } });
  await assert.rejects(() => f.setStatus('j1_a', 'offered'), /Not allowed/);
});

// ---------- strip view ----------
test('R23 strip view: 0 and 0 shows the invitation; 1 shows 1; many use en-IN grouping; one zero hides only that number', () => {
  assert.equal(STATS_MIN, 1);
  assert.deepEqual(statsView({ jobsPosted: 0, offersMade: 0 }), { state: 'ready', jobs: false, offers: false, jobsText: '0', offersText: '0', fresh: true });
  const one = statsView({ jobsPosted: 1, offersMade: 1 }); assert.equal(one.jobsText, '1'); assert.ok(one.jobs && one.offers && !one.fresh);
  const many = statsView({ jobsPosted: 1240, offersMade: 123456 }); assert.equal(many.jobsText, '1,240'); assert.equal(many.offersText, '1,23,456');
  const jobsOnly = statsView({ jobsPosted: 42, offersMade: 0 }); assert.ok(jobsOnly.jobs && !jobsOnly.offers && !jobsOnly.fresh);
  const offersOnly = statsView({ jobsPosted: 0, offersMade: 12 }); assert.ok(!offersOnly.jobs && offersOnly.offers && !offersOnly.fresh);
});
test('R23 strip view: failure or bad data hides the strip, never shows 0', () => {
  for (const bad of [null, undefined, {}, { jobsPosted: 1 }, { jobsPosted: -1, offersMade: 0 }, { jobsPosted: 1.2, offersMade: 0 }, { jobsPosted: '3', offersMade: 0 }, { jobsPosted: NaN, offersMade: 1 }, 5])
    assert.deepEqual(statsView(bad), { state: 'off' });
});
test('R23 applyStats writes text, toggles hidden parts and sets the state', () => {
  const el = (extra = {}) => ({ hidden: false, textContent: '', ...extra });
  const jobsItem = el(), offersItem = el(), jobs = el({ parentElement: jobsItem }), offers = el({ parentElement: offersItem }), body = el(), fresh = el({ hidden: true });
  const map = { '#st-jobs': jobs, '#st-offers': offers, '#stats-body': body, '#stats-new': fresh };
  const root = { dataset: { state: 'load' }, querySelector: (s) => map[s] };
  applyStats(root, statsView({ jobsPosted: 1240, offersMade: 0 }));
  assert.equal(jobs.textContent, '1,240'); assert.equal(jobsItem.hidden, false); assert.equal(offersItem.hidden, true); assert.equal(body.hidden, false); assert.equal(fresh.hidden, true); assert.equal(root.dataset.state, 'ready');
  applyStats(root, statsView({ jobsPosted: 0, offersMade: 0 })); assert.equal(body.hidden, true); assert.equal(fresh.hidden, false);
  applyStats(root, statsView(null)); assert.equal(root.dataset.state, 'off');
});
