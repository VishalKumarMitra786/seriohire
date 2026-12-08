import test from 'node:test';
import assert from 'node:assert/strict';
// R23 client side: demo store parity, Firebase store reads/caching/setStatus, and the home page cards.
// Needs the loader hook: `node --import ./tests/stubs/register.mjs` (npm test does this).
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const ss = new Map(); let ssBroken = false;
globalThis.sessionStorage = { getItem: (k) => { if (ssBroken) throw new Error('blocked'); return ss.get(k) ?? null; }, setItem: (k, v) => { if (ssBroken) throw new Error('blocked'); ss.set(k, String(v)); }, removeItem: (k) => ss.delete(k) };
globalThis.location = { href: 'http://localhost/', origin: 'http://localhost', pathname: '/' };
const { store } = await import('../../public/js/store.js');
const { createStore, cleanStats } = await import('../../public/js/store-firebase.js');
const { statsView, statsHtml, applyStats, STATS_MIN } = await import('../../public/js/stats-cards.js');
const J = (o = {}) => ({ title: 'Dev', location: 'Pune', currency: 'INR', current: 1, expected: 2, description: 'APIs', ...o });
const offers = () => JSON.parse(mem.get('jb_demo_v1')).stats.offersMade;
const PDF = { name: 'cv.pdf', type: 'application/pdf', size: 10, async arrayBuffer() { return new ArrayBuffer(1); } };
globalThis.FileReader = class { readAsDataURL() { this.result = 'data:x'; this.onload(); } };

// ---------- demo store ----------
test('R23 demo: starts at 0 and 0, readable signed out', () => {
  assert.deepEqual(store.publicStats(), { jobsPosted: 0, applicants: 0 });
  assert.deepEqual(store.siteStats(), { jobsPosted: 0, applicants: 0 });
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
  const before = offers(); assert.equal(before, 0);
  store.setStatus(apps[0].id, 'shortlisted'); assert.equal(offers(), 0);
  store.setStatus(apps[0].id, 'offered'); assert.equal(offers(), 1);
  store.setStatus(apps[0].id, 'rejected'); store.setStatus(apps[0].id, 'offered'); store.setStatus(apps[0].id, 'offered'); store.setStatus(apps[0].id, 'applied');
  assert.equal(offers(), 1);
  store.setStatus(apps[1].id, 'offered'); assert.equal(offers(), 2);
  const a = JSON.parse(mem.get('jb_demo_v1')).apps.find((x) => x.id === apps[0].id); assert.equal(a.offerCounted, true); assert.ok(a.offeredAt > 0);
  store.signIn({ email: 'a@x.com' }); assert.throws(() => store.setStatus(apps[0].id, 'offered'), /Not allowed/);
  store.signIn({ email: 'p@x.com' }); assert.throws(() => store.setStatus(apps[0].id, 'hired'), /Unknown status/);
  assert.equal(offers(), 2);
});
test('R23 demo: applicants counts each person once, whatever they apply to', async () => {
  mem.clear();
  store.signIn({ email: 'p@x.com', name: 'P', role: 'member' }); const one = await store.createJob(J()); const two = await store.createJob(J({ title: 'Two' }));
  store.signIn({ email: 'a@x.com', name: 'A', role: 'member' }); await store.testCheckout?.(5);
  await store.apply(one.id, PDF); assert.equal(store.publicStats().applicants, 1);
  await store.apply(two.id, PDF); assert.equal(store.publicStats().applicants, 1);
  await assert.rejects(() => store.apply(one.id, PDF)); assert.equal(store.publicStats().applicants, 1);
  store.signIn({ email: 'b@x.com', name: 'B', role: 'member' }); await store.apply(one.id, PDF); assert.equal(store.publicStats().applicants, 2);
});
test('R23 demo: an old database without stats, or without the applicants number, is migrated once from its data', () => {
  const apps = [{ id: '1', applicant: 'a', status: 'offered' }, { id: '2', applicant: 'a', status: 'applied' }, { id: '3', applicant: 'b', status: 'offered' }];
  const base = { users: { a: {}, b: {} }, jobs: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], apps, talent: [], invites: [], session: null };
  mem.set('jb_demo_v1', JSON.stringify(base)); assert.deepEqual(store.publicStats(), { jobsPosted: 3, applicants: 2 });
  mem.set('jb_demo_v1', JSON.stringify({ ...base, stats: { jobsPosted: 9, offersMade: 4 } })); assert.deepEqual(store.publicStats(), { jobsPosted: 9, applicants: 2 });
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
  ss.clear(); const a = setup({ doc: { jobsPosted: 12, applicants: 3, updated: 1 } });
  assert.deepEqual(await a.store.publicStats(), { jobsPosted: 12, applicants: 3 }); await a.store.siteStats(); await a.store.publicStats();
  assert.equal(a.reads(), 1);
  const b = setup({ doc: { jobsPosted: 99, applicants: 9 } }); // new page load, same session: from sessionStorage
  assert.deepEqual(await b.store.publicStats(), { jobsPosted: 12, applicants: 3 }); assert.equal(b.reads(), 0);
  const cache = JSON.parse(ss.get('jb_stats_v2')); cache.at -= 10 * 60 * 1000 + 1; ss.set('jb_stats_v2', JSON.stringify(cache)); // expired
  const c = setup({ doc: { jobsPosted: 99, applicants: 9 } }); assert.deepEqual(await c.store.publicStats(), { jobsPosted: 99, applicants: 9 }); assert.equal(c.reads(), 1);
});
test('R23 firebase: any failure is null and is not cached; bad data, missing doc and blocked storage are handled', async () => {
  ss.clear();
  assert.equal(await setup({ throws: true }).store.publicStats(), null); assert.equal(ss.get('jb_stats_v2'), undefined);
  assert.equal(await setup({}).store.publicStats(), null); // missing document
  for (const bad of [{ jobsPosted: -1, applicants: 0 }, { jobsPosted: 1.5 }, { jobsPosted: '5', applicants: 1 }, { jobsPosted: 1e300, applicants: 0 }, { jobsPosted: null, applicants: 1 }, { applicants: NaN }])
    assert.equal(await setup({ doc: bad }).store.publicStats(), null, JSON.stringify(bad));
  assert.deepEqual(await setup({ doc: { jobsPosted: 4 } }).store.publicStats(), { jobsPosted: 4, applicants: 0 }); // one counter not written yet = 0
  ss.set('jb_stats_v2', '{broken'); assert.deepEqual(await setup({ doc: { jobsPosted: 2, applicants: 1 } }).store.publicStats(), { jobsPosted: 2, applicants: 1 });
  ss.set('jb_stats_v2', JSON.stringify({ at: Date.now(), v: { jobsPosted: -5, applicants: 1 } })); // tampered cache is ignored
  assert.deepEqual(await setup({ doc: { jobsPosted: 2, applicants: 1 } }).store.publicStats(), { jobsPosted: 2, applicants: 1 });
  ssBroken = true; assert.deepEqual(await setup({ doc: { jobsPosted: 7, applicants: 0 } }).store.publicStats(), { jobsPosted: 7, applicants: 0 }); ssBroken = false;
  assert.equal(cleanStats(null), null); assert.equal(cleanStats('x'), null);
});
test('R23 firebase: setStatus calls the setApplicationStatus function (never writes the application directly)', async () => {
  const seen = []; const { store: s } = setup({ callables: { setApplicationStatus: async (d) => { seen.push(d); return { ok: true }; } } });
  await s.setStatus('j1_a', 'offered'); assert.deepEqual(seen, [{ applicationId: 'j1_a', status: 'offered' }]);
  const { store: f } = setup({ callables: { setApplicationStatus: async () => { throw Object.assign(new Error('Not allowed.'), { code: 'functions/permission-denied' }); } } });
  await assert.rejects(() => f.setStatus('j1_a', 'offered'), /Not allowed/);
});

// ---------- home page cards ----------
test('R23 cards view: nothing yet is "fresh"; real numbers show from 1 in en-IN grouping; a zero is never written', () => {
  assert.equal(STATS_MIN, 1);
  assert.deepEqual(statsView({ jobsPosted: 0, applicants: 0 }), { state: 'fresh' });
  assert.deepEqual(statsView({ jobsPosted: 1, applicants: 1 }), { state: 'ready', jobs: '1', applicants: '1' });
  assert.deepEqual(statsView({ jobsPosted: 1240, applicants: 123456 }), { state: 'ready', jobs: '1,240', applicants: '1,23,456' });
  assert.deepEqual(statsView({ jobsPosted: 42, applicants: 0 }), { state: 'ready', jobs: '42', applicants: '' });
});
test('R23 cards view: failure or bad data is "off", never 0', () => {
  for (const bad of [null, undefined, {}, { jobsPosted: 1 }, { jobsPosted: -1, applicants: 0 }, { jobsPosted: 1.2, applicants: 0 }, { jobsPosted: '3', applicants: 0 }, { jobsPosted: NaN, applicants: 1 }, 5])
    assert.deepEqual(statsView(bad), { state: 'off' });
});
test('R23 cards markup: labels Jobs and Applicants, no offers, no zero, no live region; "off" renders nothing', () => {
  const html = statsHtml(statsView({ jobsPosted: 42, applicants: 0 }));
  assert.match(html, /<dt>Jobs<\/dt><dd>42<\/dd>/); assert.match(html, /class="cal none"><dt>Applicants<\/dt><dd>&nbsp;<\/dd>/);
  assert.doesNotMatch(html, />0<|Offers|aria-live|role=/);
  assert.match(statsHtml({ state: 'load' }), /data-state="load"/);
  assert.match(statsHtml(statsView({ jobsPosted: 1, applicants: 123456 })), /<dd class="long">1,23,456<\/dd>/);
  assert.equal(statsHtml({ state: 'off' }), '');
});
test('R23 applyStats fills the reserved box, or leaves it empty on failure', () => {
  const el = () => ({ dataset: { state: 'load' }, outerHTML: '' });
  const ok = el(); applyStats(ok, statsView({ jobsPosted: 7, applicants: 3 })); assert.match(ok.outerHTML, /data-state="ready"/);
  const bad = el(); applyStats(bad, statsView(null)); assert.equal(bad.dataset.state, 'off'); assert.equal(bad.outerHTML, '');
});
