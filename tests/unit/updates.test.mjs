// R28 updates. The functions run against an in-memory database; fetch is replaced, so NO real email is ever sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { loadFunctions } = require('../stubs/load-functions.cjs');
const updates = require('../../firebase/functions/updates.js');
const mailcap = require('../../firebase/functions/mailcap.js');
const imports = require('../../firebase/functions/imports.js');

const DAY = 864e5;
const HASH_KEY = 'k'.repeat(48);
const MAIL_KEY = ['fake', 'mail', 'key'].join('-');
const auth = (uid) => ({ uid, token: { email: `${uid}@x.com`, email_verified: true } });
const today = () => new Date().toISOString().slice(0, 10);

const env = (fn, { params = {}, secrets = {} } = {}) => async () => {
  const e = loadFunctions();
  const real = { fetch: globalThis.fetch, warn: console.warn, log: console.log, error: console.error, timer: globalThis.setTimeout };
  e.logs = []; console.warn = console.log = console.error = (...a) => e.logs.push(a.join(' '));
  e.outbox = []; e.reply = () => ({ ok: true, status: 200 });
  globalThis.fetch = async (url, o) => {
    assert.equal(url, 'https://api.resend.com/emails', 'only the fake provider is called');
    const mail = { ...JSON.parse(o.body), key: o.headers['Idempotency-Key'] };
    e.outbox.push(mail); return e.reply(mail);
  };
  globalThis.setTimeout = (f, ms, ...a) => real.timer(f, ms === updates.LIMITS.gapMs ? 0 : ms, ...a); // no real pause between sends
  e.search.geminiEmbed = async () => [1];
  Object.assign(e.state.secrets, { OWNER_EMAILS: 'boss@x.com', RESEND_API_KEY: MAIL_KEY, IMPORT_HASH_KEY: HASH_KEY, ...secrets });
  e.state.params = { UPDATE_EMAIL_ENABLED: true, UPDATE_EMAIL_ANYONE: true, SITE_URL: 'https://site.invalid', ...params };
  e.accounts = {};
  e.state.auth = { getUser: async (uid) => e.accounts[uid] || { email: `${uid}@x.com`, emailVerified: true } };
  e.get = (p) => e.state.data.get(p);
  e.set = (p, v) => e.state.data.set(p, v);
  e.keys = (prefix) => [...e.state.data.keys()].filter((k) => k.startsWith(prefix));
  e.call = (name, a, data) => e.fns[name]({ auth: a, data });
  e.run = () => e.fns.refundUnanswered();
  // A poster "pat" with one open job, a seeker "sam" with a skills post. All text is distinctive so leaks show.
  e.set('users/pat', { name: 'Patricia Poster', credits: 5 });
  e.set('users/sam', { name: 'Samuel Seeker', credits: 5 });
  e.set('jobs/j1', { owner: 'pat', ownerName: 'Patricia Poster', title: 'Zebra keeper', location: 'Pune', description: 'Stripes', open: true, expires: Date.now() + DAY });
  e.set('talent/t1', { owner: 'sam', headline: 'Giraffe groomer', open: true, expires: Date.now() + DAY });
  e.apply = () => e.call('applyToJob', auth('sam'), { jobId: 'j1', resumePath: 'resumes/sam/zebra-cv.pdf', note: 'Walrus note' });
  e.status = (s) => e.call('setApplicationStatus', auth('pat'), { applicationId: 'j1_sam', status: s });
  e.invite = () => e.call('inviteSeeker', auth('pat'), { jobId: 'j1', talentId: 't1' });
  try { await fn(e); } finally { Object.assign(globalThis, { fetch: real.fetch, setTimeout: real.timer }); Object.assign(console, { warn: real.warn, log: real.log, error: real.error }); e.restore(); }
};
const to = (e, uid) => e.outbox.filter((m) => m.to[0] === `${uid}@x.com`);

test('R28 email is off by default, in code and in every environment file', () => {
  const index = readFileSync('firebase/functions/index.js', 'utf8');
  for (const name of ['UPDATE_EMAIL_ENABLED', 'UPDATE_EMAIL_ANYONE']) {
    assert.match(index, new RegExp(`defineBoolean\\('${name}', \\{ default: false \\}\\)`));
    for (const file of ['local', 'staging', 'production']) assert.match(readFileSync(`firebase/functions/env/${file}.env`, 'utf8'), new RegExp(`^${name}=false\\r?$`, 'm'), `${file} ${name}`);
  }
});

test('R28 counts: application, invitation and status change; one application changed twice counts once; the same status counts nothing', env(async (e) => {
  await e.apply();
  assert.deepEqual(e.get('notices/pat'), { jobs: 1 });
  assert.equal(e.get('notices/sam'), undefined);
  await e.status('applied');
  assert.equal(e.get('notices/sam'), undefined, 'nothing changed');
  await e.status('shortlisted'); await e.status('interview');
  await e.invite();
  assert.deepEqual(e.get('notices/sam'), { status: { j1_sam: true }, invites: 1 });
  assert.equal(updates.unseen(e.get('notices/sam'), 'status'), 1);
}));

test('R28 a refused application or status change tells nobody', env(async (e) => {
  e.set('users/sam', { name: 'S', credits: 0 });
  await assert.rejects(() => e.apply());
  await assert.rejects(() => e.call('setApplicationStatus', auth('sam'), { applicationId: 'j1_sam', status: 'offered' }));
  assert.equal(e.keys('notices/').length + e.keys('emailQueue/').length, 0);
}));

test('R28 with email off the counts still work, nothing is queued and the daily task reads and sends nothing', env(async (e) => {
  await e.apply(); await e.status('offered'); await e.run();
  assert.deepEqual(e.get('notices/pat'), { jobs: 1 });
  assert.equal(e.keys('emailQueue/').length, 0); assert.equal(e.keys('mailBudget/').length, 0); assert.equal(e.outbox.length, 0);
}, { params: { UPDATE_EMAIL_ENABLED: false } }));

for (const [label, secrets] of [['email key is a placeholder', { RESEND_API_KEY: 'unset-placeholder' }], ['hash key is missing', { IMPORT_HASH_KEY: undefined }]]) {
  test(`R28 nothing is sent when the ${label}`, env(async (e) => { await e.apply(); await e.run(); assert.equal(e.outbox.length, 0); assert.ok(e.get('emailQueue/pat').at); }, { secrets }));
}

test('R28 one grouped email a day with fixed text: no names, titles, notes or files', env(async (e) => {
  await e.apply(); await e.status('shortlisted'); await e.invite();
  assert.equal(e.outbox.length, 0, 'nothing is sent by the action itself');
  await e.run();
  assert.equal(e.outbox.length, 2);
  const [p] = to(e, 'pat'), [s] = to(e, 'sam');
  assert.equal(p.subject, updates.SUBJECT); assert.equal(s.subject, updates.SUBJECT);
  assert.equal(p.from, updates.FROM); assert.equal(p.key, `updates/pat/${imports.todayIST(Date.now())}`);
  assert.match(p.text, /- New applications on your jobs/); assert.doesNotMatch(p.text, /invitations|Status changes/);
  assert.match(s.text, /- New invitations to apply\n- Status changes on your applications/);
  for (const m of e.outbox) {
    assert.doesNotMatch(m.text + m.subject, /Patricia|Samuel|Zebra|Giraffe|Walrus|zebra-cv|Stripes|Pune|shortlisted|@x\.com/i);
    for (const url of m.text.match(/https?:\/\/\S+/g)) assert.ok(url.startsWith('https://site.invalid/'), url);
    assert.match(m.text, /https:\/\/site\.invalid\/#\/stop-email\/(pat|sam)\.[A-Za-z0-9_-]{43}/);
  }
  assert.doesNotMatch(e.logs.join('\n'), /@x\.com|stop-email/);
  await e.run(); await e.status('offered'); await e.run();
  assert.equal(e.outbox.length, 2, 'at most one a day per person');
  assert.ok(e.get('emailQueue/sam').at, 'the later update waits');
  e.set('emailQueue/sam', { ...e.get('emailQueue/sam'), sentDay: '2000-01-01' }); await e.run();
  assert.equal(to(e, 'sam').length, 2, 'and goes the next day');
  assert.equal(e.get('mailBudget/shared').days[today()].updates, 3);
}));

test('R28 an application to an unclaimed imported job never counts for or emails the account that added it', env(async (e) => {
  e.set('users/boss', { name: 'Boss', credits: 0 });
  e.set('jobs/j1', { ...e.get('jobs/j1'), owner: 'boss', unclaimed: true, addedByOwner: true });
  e.accounts.boss = { email: 'boss@x.com', emailVerified: true };
  await e.apply(); await e.run();
  assert.equal(e.get('notices/boss'), undefined); assert.equal(e.keys('emailQueue/').length, 0); assert.equal(e.outbox.length, 0);
}));

test('R28 an invitation through an unclaimed imported skills post tells nobody', env(async (e) => {
  e.set('talent/t1', { ...e.get('talent/t1'), owner: 'boss', unclaimed: true });
  await e.invite(); await e.run();
  assert.equal(e.keys('notices/').length + e.keys('emailQueue/').length, 0); assert.equal(e.outbox.length, 0);
}));

for (const [label, arrange] of [
  ['an unverified address', (e) => { e.accounts.pat = { email: 'pat@x.com', emailVerified: false }; }],
  ['a disabled account', (e) => { e.accounts.pat = { email: 'pat@x.com', emailVerified: true, disabled: true }; }],
  ['no email (phone only)', (e) => { e.accounts.pat = { emailVerified: false }; }],
  ['the setting off', (e) => e.set('users/pat', { ...e.get('users/pat'), emailOff: true })],
  ['a deleted account', (e) => e.set('users/pat', { ...e.get('users/pat'), deleted: true })],
  ['an address that said stop (R26)', (e) => e.set(`emailSuppressions/${imports.emailHashOf(HASH_KEY, 'pat@x.com')}`, { at: 1 })],
  ['the update already opened on the site', (e) => e.set('notices/pat', { jobs: 0 })],
  ['an update more than 3 days old', (e) => e.set('emailQueue/pat', { jobs: true, at: Date.now() - 4 * DAY })],
]) {
  test(`R28 no email with ${label}`, env(async (e) => {
    await e.apply(); arrange(e); await e.run();
    assert.equal(e.outbox.length, 0); assert.equal(e.get('emailQueue/pat').at, undefined, 'dropped'); assert.equal(e.keys('mailBudget/').length, 0);
  }));
}

test('R28 without UPDATE_EMAIL_ANYONE only owner addresses get email', env(async (e) => {
  e.accounts.sam = { email: 'boss@x.com', emailVerified: true };
  await e.apply(); await e.status('offered'); await e.run();
  assert.deepEqual(e.outbox.map((m) => m.to[0]), ['boss@x.com']);
}, { params: { UPDATE_EMAIL_ANYONE: false } }));

test('R28 shared budget: the caps hold, and the month is a rolling 31 days', () => {
  const now = Date.UTC(2026, 11, 15, 12);
  const fill = (n, kind, doc = {}) => { let d = doc, ok = 0; for (let i = 0; i < n; i++) { const next = mailcap.reserve(d, now, kind); if (!next) break; d = next; ok++; } return { d, ok }; };
  assert.equal(fill(200, 'updates').ok, mailcap.CAPS.updatesDay);
  assert.equal(fill(200, 'import', fill(200, 'updates').d).ok, mailcap.CAPS.day - mailcap.CAPS.updatesDay);
  assert.equal(fill(200, 'updates', fill(200, 'import').d).ok, 0);
  assert.ok(mailcap.CAPS.day < 100 && mailcap.CAPS.month < 3000, 'inside the free plan');
  const day = (back) => new Date(now - back * DAY).toISOString().slice(0, 10);
  const days = (back, n) => ({ days: Object.fromEntries(back.map((b) => [day(b), n])) });
  assert.equal(mailcap.reserve(days([...Array(30).keys()].map((i) => i + 1), { all: 97, updates: 0 }), now, 'import'), null, 'month cap');
  assert.equal(mailcap.reserve(days([30], { all: 2900, updates: 0 }), now, 'import'), null, '30 days ago still counts');
  assert.deepEqual(mailcap.reserve(days([31], { all: 2900, updates: 0 }), now, 'import'), { days: { [day(0)]: { all: 1, updates: 0 } } }, 'older days drop out');
});

test('R28 with the budget used up nothing is sent and the updates wait', env(async (e) => {
  e.set('mailBudget/shared', { days: { [today()]: { all: mailcap.CAPS.day, updates: 0 } } });
  await e.apply(); await e.run();
  assert.equal(e.outbox.length, 0); assert.ok(e.get('emailQueue/pat').at);
}));

test('R28 the last slot goes to one person only', env(async (e) => {
  e.set('mailBudget/shared', { days: { [today()]: { all: mailcap.CAPS.day - 1, updates: 0 } } });
  await e.apply(); await e.status('offered'); await e.run();
  assert.equal(e.outbox.length, 1);
}));

test('R28 R26 notices take from the same budget and are refused when it is used up', env(async (e) => {
  e.set('users/boss', { name: 'Boss', credits: 0 });
  const input = { kind: 'job', ownerName: 'Asha Traders', title: 'Shop assistant', location: 'Pune', description: 'Counter.', email: 'a@shop.in', emailAgain: 'a@shop.in', how: 'phone', agreedOn: '2026-01-02', agreedPublish: true, agreedEmail: true };
  const boss = { uid: 'boss', token: { email: 'boss@x.com', email_verified: true } };
  await e.call('createImport', boss, input);
  assert.deepEqual(e.get('mailBudget/shared').days[today()], { all: 1, updates: 0 });
  e.set('mailBudget/shared', { days: { [today()]: { all: mailcap.CAPS.day, updates: 0 } } });
  await assert.rejects(() => e.call('createImport', boss, { ...input, email: 'b@shop.in', emailAgain: 'b@shop.in' }), /email limit is used up/);
  assert.equal(e.outbox.length, 1);
}, { params: { OWNER_IMPORT_ENABLED: true, IMPORT_EMAIL_ENABLED: true, IMPORT_EMAIL_ANYONE: true } }));

test('R28 a refused send is tried the next day; after a server error it is not repeated; a rate limit stops the run', env(async (e) => {
  e.reply = () => ({ ok: false, status: 422 });
  await e.apply(); await e.run();
  assert.equal(e.get('emailQueue/pat').jobs, true); assert.ok(e.get('emailQueue/pat').at);
  await e.run(); assert.equal(e.outbox.length, 1, 'not again the same day');
  e.set('emailQueue/pat', { ...e.get('emailQueue/pat'), sentDay: '2000-01-01' });
  e.reply = () => ({ ok: false, status: 500 }); await e.run();
  assert.equal(e.outbox.length, 2); assert.equal(e.get('emailQueue/pat').at, undefined);
  e.set('emailQueue/pat', { jobs: true, at: Date.now() - 1000 }); e.set('emailQueue/sam', { status: true, at: Date.now() });
  e.set('notices/sam', { status: { j1_sam: true } });
  e.reply = () => ({ ok: false, status: 429 }); await e.run();
  assert.equal(e.outbox.length, 3, 'the second person is not tried');
}));

test('R28 stop link: no sign-in, works with email off, only the right token, and only turns email off', env(async (e) => {
  const ref = `pat.${updates.stopToken(HASH_KEY, 'pat')}`;
  for (const bad of ['', 'pat', `sam.${ref.split('.')[1]}`, `${ref}x`, `pat.${'A'.repeat(43)}`, 'a/b.c', null, { a: 1 }]) {
    await assert.rejects(() => e.call('stopUpdateEmail', null, { ref: bad }), (x) => x.code === 'not-found' && x.message === 'This link does not work.', String(bad));
  }
  assert.equal(e.get('users/pat').emailOff, undefined);
  assert.deepEqual(await e.call('stopUpdateEmail', null, { ref }), { ok: true });
  assert.equal(e.get('users/pat').emailOff, true); assert.equal(e.get('users/pat').credits, 5);
  assert.deepEqual(await e.call('stopUpdateEmail', null, { ref }), { ok: true }, 'again is harmless');
}, { params: { UPDATE_EMAIL_ENABLED: false } }));

test('R28 account deletion removes the counts and the queued email', env(async (e) => {
  e.state.auth.deleteUser = async () => {};
  await e.apply(); await e.status('offered');
  await e.call('deleteMyData', auth('sam'), {});
  assert.equal(e.get('notices/sam'), undefined); assert.equal(e.get('emailQueue/sam'), undefined);
}));

test('R28 the demo mailer uses the same subject and lines, and is off by default', async () => {
  const store = new Map();
  const had = { localStorage: globalThis.localStorage, location: globalThis.location };
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  globalThis.location = { origin: 'http://demo.invalid' };
  try {
    const demo = await import('../../public/js/store-updates-demo.js');
    let db = { users: { 'a@x.com': { email: 'a@x.com' } }, session: 'a@x.com' };
    const api = demo.demoUpdates({ load: () => db, save: (d) => { db = d; }, me: (d) => d.users[d.session] });
    demo.record(db, { to: 'unclaimed:j', kind: 'jobs', actor: 'b' }); demo.record(db, { to: 'a@x.com', kind: 'jobs', actor: 'b' });
    assert.deepEqual(Object.keys(db.notices), ['a@x.com']); assert.equal(db.queue, undefined); assert.deepEqual(api.runUpdateDigest(), { sent: 0 });
    store.set('jb_demo_updates', '1');
    for (const kind of ['jobs', 'invites', 'status']) demo.record(db, { to: 'a@x.com', kind, actor: 'b', id: 'x' });
    assert.deepEqual(api.runUpdateDigest(), { sent: 1 }); assert.deepEqual(api.runUpdateDigest(), { sent: 0 });
    assert.equal(db.outbox[0].subject, updates.SUBJECT);
    for (const line of Object.values(updates.LINES)) assert.ok(db.outbox[0].text.includes(`- ${line}`), line);
  } finally { Object.assign(globalThis, had); }
});

test('R28 the badge shows nothing for zero and caps large numbers', async () => {
  const { badge } = await import('../../public/js/news.js');
  assert.equal(badge(0), ''); assert.match(badge(3), />3 new</); assert.match(badge(250), />99\+ new</);
});
