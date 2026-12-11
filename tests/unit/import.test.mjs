// R26 owner import, first slice. The functions run against an in-memory database; fetch is replaced, so NO real email is ever sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as client from '../../public/js/import-rules.js';
const require = createRequire(import.meta.url);
const { loadFunctions } = require('../stubs/load-functions.cjs');
const imports = require('../../firebase/functions/imports.js');
const seo = require('../../firebase/functions/seo.js');

const DAY = 864e5;
const HASH_KEY = 'k'.repeat(48);
const MAIL_KEY = ['fake', 'mail', 'key'].join('-');
const OWNER = 'boss@x.com';
const asOwner = { uid: 'o', token: { email: OWNER, email_verified: true } };
const asUser = (uid, email = `${uid}@x.com`) => ({ uid, token: { email, email_verified: true } });
const code = (c, re) => (e) => { assert.equal(e.code, c, e.message); if (re) assert.match(e.message, re); return true; };

// A fresh module and database per test, everything switched on, and a fake mail provider (outbox) in place of fetch.
const env = (fn, { params = {}, secrets = {} } = {}) => async () => {
  const e = loadFunctions();
  const realFetch = globalThis.fetch, warn = console.warn, log = console.log, error = console.error;
  const logs = [];
  console.warn = console.log = console.error = (...a) => logs.push(a.join(' '));
  e.logs = logs; e.outbox = []; e.reply = () => ({ ok: true, status: 200 });
  globalThis.fetch = async (url, o) => {
    assert.equal(url, 'https://api.resend.com/emails', 'only the fake provider is called');
    const mail = { ...JSON.parse(o.body), key: o.headers['Idempotency-Key'], auth: o.headers.Authorization };
    e.outbox.push(mail); return e.reply(mail);
  };
  e.search.geminiEmbed = async () => [1, 2, 3];
  Object.assign(e.state.secrets, { OWNER_EMAILS: OWNER, RESEND_API_KEY: MAIL_KEY, IMPORT_HASH_KEY: HASH_KEY, ...secrets });
  e.state.params = { OWNER_IMPORT_ENABLED: true, IMPORT_EMAIL_ENABLED: true, IMPORT_EMAIL_ANYONE: true, IMPORT_AI_PEOPLE_ENABLED: true, SITE_URL: 'https://site.invalid', ...params };
  e.state.data.set('users/o', { name: 'Boss', credits: 0 });
  e.get = (p) => e.state.data.get(p);
  e.set = (p, v) => e.state.data.set(p, v);
  e.keys = (prefix) => [...e.state.data.keys()].filter((k) => k.startsWith(prefix));
  e.call = (name, auth, data) => e.fns[name]({ auth, data });
  try { await fn(e); } finally { globalThis.fetch = realFetch; console.warn = warn; console.log = log; console.error = error; e.restore(); }
};

const jobInput = (o = {}) => ({ kind: 'job', ownerName: 'Asha Traders', title: 'Shop assistant', location: 'Pune', description: 'Help at the counter.', expected: 240000,
  email: 'asha@shop.in', emailAgain: 'asha@shop.in', how: 'phone', agreedOn: '2026-01-02', agreedPublish: true, agreedEmail: true, ...o });
const talentInput = (o = {}) => ({ ...jobInput(), kind: 'talent', ownerName: 'Ravi K', headline: 'Electrician', skills: 'Wiring, Repair', about: 'Ten years.', email: 'ravi@mail.in', emailAgain: 'ravi@mail.in', ...o });
const publish = (e, input = jobInput()) => e.call('createImport', asOwner, input);
const refOf = (mail) => mail.text.match(/\/#\/remove\/(\S+)/)[1];
const seeker = (e, uid = 's1', credits = 3) => e.set(`users/${uid}`, { name: 'Sam', credits });
const apply = (e, jobId, uid = 's1') => e.call('applyToJob', asUser(uid), { jobId, resumePath: `resumes/${uid}/cv.pdf`, note: 'Hello' });
// Moves an import's clock back so the daily limits and housekeeping can be tested.
const nextDay = (e) => { for (const k of e.keys('emailAddressUse/')) { const u = e.get(k); u.times = u.times.map((t) => t - DAY - 1000); } };

test('R26 owner only: signed out, unverified and non-owner callers are refused on every owner function', env(async (e) => {
  for (const name of ['createImport', 'resendImportEmail', 'listImports', 'revokeImport', 'markImportBounced']) {
    await assert.rejects(() => e.call(name, null, {}), code('unauthenticated'), name);
    await assert.rejects(() => e.call(name, { uid: 'o', token: { email: OWNER, email_verified: false } }, jobInput()), code('permission-denied'), name);
    await assert.rejects(() => e.call(name, asUser('s1'), jobInput()), code('permission-denied'), name);
  }
  assert.equal(e.outbox.length, 0); assert.equal(e.keys('imports/').length, 0);
}));

for (const [label, o, re] of [
  ['import switch off', { params: { OWNER_IMPORT_ENABLED: false } }, /switched off/],
  ['email switch off', { params: { IMPORT_EMAIL_ENABLED: false } }, /Email is switched off/],
  ['email secret is a placeholder', { secrets: { RESEND_API_KEY: 'unset-placeholder' } }, /not set up/],
  ['hash secret is a placeholder', { secrets: { IMPORT_HASH_KEY: 'unset-placeholder' } }, /not set up/],
  ['hash secret is missing', { secrets: { IMPORT_HASH_KEY: undefined } }, /not set up/],
]) {
  test(`R26 switches: nothing is published or sent when the ${label}`, env(async (e) => {
    await assert.rejects(() => publish(e), code('failed-precondition', re));
    assert.equal(e.outbox.length, 0); assert.equal(e.keys('jobs/').length, 0); assert.equal(e.keys('imports/').length, 0);
  }, o));
}

test('R26 every switch is off by default, in code and in each environment file', () => {
  const index = readFileSync('firebase/functions/index.js', 'utf8');
  for (const name of ['OWNER_IMPORT_ENABLED', 'IMPORT_EMAIL_ENABLED', 'IMPORT_EMAIL_ANYONE']) {
    assert.match(index, new RegExp(`defineBoolean\\('${name}', \\{ default: false \\}\\)`));
  }
  // Owner decision 2026-12-11: staging has exactly these three on for the import test. Production and local stay false for every switch.
  const STAGING_ON = ['OWNER_IMPORT_ENABLED', 'IMPORT_EMAIL_ENABLED', 'IMPORT_AI_ENABLED'];
  for (const name of ['OWNER_IMPORT_ENABLED', 'IMPORT_EMAIL_ENABLED', 'IMPORT_EMAIL_ANYONE', 'IMPORT_AI_ENABLED', 'IMPORT_AI_PEOPLE_ENABLED']) {
    for (const file of ['local', 'staging', 'production']) {
      const want = file === 'staging' && STAGING_ON.includes(name) ? 'true' : 'false';
      assert.match(readFileSync(`firebase/functions/env/${file}.env`, 'utf8'), new RegExp(`^${name}=${want}\\r?$`, 'm'), `${file} ${name}`);
    }
  }
  assert.match(readFileSync('firebase/functions/env/staging.env', 'utf8'), /^PASSKEY_ENABLED=false\r?$/m, 'staging passkeys off');
  for (const file of ['set-secrets-staging.yml', 'set-secrets-production.yml']) {
    const y = readFileSync(`.github/workflows/${file}`, 'utf8');
    assert.match(y, /RESEND_API_KEY: \$\{\{ secrets\.RESEND_API_KEY \}\}/); assert.match(y, /IMPORT_HASH_KEY: \$\{\{ secrets\.IMPORT_HASH_KEY \}\}/);
    assert.match(y, /"\$name" = "RESEND_API_KEY" \] \|\| \[ "\$name" = "IMPORT_HASH_KEY" \]/);
  }
});

test('R26 without IMPORT_EMAIL_ANYONE, email goes only to owner addresses', env(async (e) => {
  await assert.rejects(() => publish(e), code('failed-precondition', /only to owner addresses/));
  assert.equal(e.outbox.length, 0);
  assert.equal((await publish(e, jobInput({ email: OWNER, emailAgain: OWNER }))).live, true);
  assert.deepEqual(e.outbox[0].to, [OWNER]);
}, { params: { IMPORT_EMAIL_ANYONE: false } }));

test('R26 publish: hidden until the provider accepts, then live, free, labelled, counted once, with a write-once consent record', env(async (e) => {
  let seen;
  e.reply = () => { const id = e.keys('imports/')[0].split('/')[1]; seen = { ...e.get(`jobs/${id}`), status: e.get(`imports/${id}`).status, jobs: e.get('stats/public')?.jobsPosted || 0 }; return { ok: true, status: 200 }; };
  const r = await publish(e);
  assert.deepEqual([r.sent, r.live], [true, true]);
  assert.deepEqual([seen.open, seen.status, seen.jobs], [false, 'pending', 0], 'not visible and not counted while the email is sending');
  const job = e.get(`jobs/${r.id}`);
  assert.deepEqual([job.open, job.owner, job.ownerName, job.addedByOwner, job.unclaimed, job.ownerFree, job.currency], [true, 'o', 'Asha Traders', true, true, true, 'INR']);
  assert.ok(job.expires - job.created === 30 * DAY && job.embedding);
  assert.equal(e.get('stats/public').jobsPosted, 1);
  assert.equal(e.get('users/o').credits, 0);
  const imp = e.get(`imports/${r.id}`);
  assert.deepEqual([imp.status, imp.email, imp.sends], ['unclaimed', 'asha@shop.in', 1]);
  assert.match(imp.emailHash, /^[0-9a-f]{64}$/);
  const consent = e.get(`importConsents/${r.id}`);
  assert.deepEqual([consent.agreedPublish, consent.agreedEmail, consent.agreedAi, consent.how, consent.agreedOn, consent.emailHash], [true, true, false, 'phone', '2026-01-02', imp.emailHash]);
  assert.match(consent.fieldsHash, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(JSON.stringify([job, consent]), /asha@shop/, 'the address is never on the post or the consent record');
}));

test('R26 email: fixed subject and body, no text from the post, one recipient, link built from SITE_URL, token stored only as a hash', env(async (e) => {
  const r = await publish(e, jobInput({ ownerName: 'Zebra Co', title: 'Quokka keeper', description: 'Mango season work.' }));
  const [mail] = e.outbox;
  assert.deepEqual(mail.to, ['asha@shop.in']);
  assert.equal(mail.subject, 'A job post was added for you on SerioHire');
  assert.equal(mail.from, imports.FROM); assert.equal(mail.reply_to, 'support@seriohire.com');
  assert.equal(mail.html, undefined, 'plain text only: nothing to track');
  assert.doesNotMatch(mail.text, /Zebra|Quokka|Mango/);
  assert.deepEqual(mail.text.match(/https?:\/\/\S+/g), [`https://site.invalid/#/remove/${refOf(mail)}`]);
  assert.match(mail.text, /open this link:\nhttps:/);
  const token = refOf(mail).split('.')[1];
  assert.equal(token.length, 43);
  assert.doesNotMatch(JSON.stringify([...e.state.data]), new RegExp(token));
  assert.match(mail.key, new RegExp(`^import/${r.id}/`));
  assert.doesNotMatch(e.logs.join('\n'), /asha@shop|remove\//);
}));

test('R26 a refused send leaves nothing live, keeps "Send again", and gives the slot back; the resend then publishes and counts once', env(async (e) => {
  e.reply = () => ({ ok: false, status: 422 });
  const r = await publish(e);
  assert.deepEqual([r.sent, r.live], [false, false]);
  assert.equal(e.get(`jobs/${r.id}`).open, false);
  assert.equal(e.get(`imports/${r.id}`).status, 'pending');
  assert.equal(e.get(`imports/${r.id}`).lastEmailError, 'http_422');
  assert.equal(e.get('stats/public'), undefined);
  assert.equal((await e.call('listImports', asOwner)).imports[0].canResend, true);
  e.reply = () => ({ ok: true, status: 200 });
  assert.deepEqual(await e.call('resendImportEmail', asOwner, { id: r.id }), { sent: true, live: true });
  assert.equal(e.get(`jobs/${r.id}`).open, true);
  assert.equal(e.get('stats/public').jobsPosted, 1);
  assert.notEqual(e.outbox[1].key, e.outbox[0].key);
}));

test('R26 a retry after a timeout repeats the same idempotency key and body, so it cannot deliver twice', env(async (e) => {
  e.reply = () => { const x = new Error('slow'); x.name = 'TimeoutError'; throw x; };
  const r = await publish(e);
  assert.equal(e.get(`imports/${r.id}`).lastEmailError, 'timeout');
  e.reply = () => ({ ok: true, status: 200 });
  assert.equal((await e.call('resendImportEmail', asOwner, { id: r.id })).live, true);
  const { auth: a1, ...first } = e.outbox[0]; const { auth: a2, ...second } = e.outbox[1];
  assert.deepEqual(second, first);
  assert.equal(e.keys('emailAddressUse/').map((k) => e.get(k).times.length)[0], 1);
}));

test('R26 N1: a post removed while the email is sending is never reopened', env(async (e) => {
  e.reply = async (mail) => { await e.call('removeImport', null, { ref: refOf(mail) }); return { ok: true, status: 200 }; };
  const r = await publish(e);
  assert.equal(r.live, false);
  assert.deepEqual([e.get(`jobs/${r.id}`).open, e.get(`jobs/${r.id}`).title, e.get(`imports/${r.id}`).status], [false, 'Removed post', 'removed']);
  assert.equal(e.get('stats/public'), undefined);
}));

test('R26 N1: a resend never reopens a post that reports or the owner account closed, nor a removed one', env(async (e) => {
  const r = await publish(e);
  e.get(`jobs/${r.id}`).open = false; nextDay(e);
  await e.call('resendImportEmail', asOwner, { id: r.id });
  assert.equal(e.get(`jobs/${r.id}`).open, false);
  await e.call('revokeImport', asOwner, { id: r.id });
  await assert.rejects(() => e.call('resendImportEmail', asOwner, { id: r.id }), code('failed-precondition'));
  assert.equal(e.outbox.length, 2);
}));

test('R26 N5: resends count towards the per-address limit (1 a day, 3 in 30 days); at most 3 resends a post', env(async (e) => {
  const r = await publish(e);
  const again = () => e.call('resendImportEmail', asOwner, { id: r.id });
  await assert.rejects(again, code('resource-exhausted', /one notice a day/i));
  nextDay(e); await again(); nextDay(e); await again(); nextDay(e);
  await assert.rejects(again, code('resource-exhausted', /3 notices in 30 days/));
  e.state.data.delete(e.keys('emailAddressUse/')[0]);
  await again(); e.state.data.delete(e.keys('emailAddressUse/')[0]);
  await assert.rejects(again, code('resource-exhausted', /already sent again 3 times/));
  assert.equal(e.outbox.length, 4);
}));

test('R26 limits: the same canonical address (googlemail, dots, +tag) is one address; 90 emails a day; 10 skills posts a day; 50 jobs a day', env(async (e) => {
  await publish(e, jobInput({ email: 'a.sha+1@googlemail.com', emailAgain: 'a.sha+1@googlemail.com' }));
  await assert.rejects(() => publish(e, jobInput({ email: 'asha@gmail.com', emailAgain: 'asha@gmail.com' })), code('resource-exhausted', /one notice a day/i));
  const day = e.keys('importUsage/')[0];
  e.set(day, { ...e.get(day), live: 90 });
  await assert.rejects(() => publish(e), code('resource-exhausted', /email limit/));
  e.set(day, { ...e.get(day), live: 0, skills: 10 });
  await assert.rejects(() => publish(e, talentInput()), code('resource-exhausted', /10 skills posts/));
  for (let i = 0; i < 50; i++) e.set(`jobs/seed${i}`, { owner: 'o', created: Date.now() });
  await assert.rejects(() => publish(e), code('resource-exhausted', /50 job posts/));
  assert.equal(e.outbox.length, 1);
}));

test('R26 N6: only one strict ASCII address passes, typed twice, with a typo check', env(async (e) => {
  const bad = ['', 'a', 'a@b', 'a b@x.com', 'a@x.com,b@x.com', 'a@x.com;b@x.com', 'a:b@x.com', 'a(b)@x.com', 'a@@x.com', 'a@b@x.com', '<a@x.com>', '"a"@x.com', 'a@x.com\nbcc: z@x.com', 'a@x.com\u0000', 'K@x.com', 'ä@x.com', '.a@x.com', 'a..b@x.com', 'a@-x.com', '+tag@gmail.com', 'a@x.123'];
  for (const email of bad) {
    assert.equal(imports.cleanAddress(email), null, JSON.stringify(email));
    assert.equal(client.cleanAddress(email), null, `client ${JSON.stringify(email)}`);
    await assert.rejects(() => publish(e, jobInput({ email, emailAgain: email })), code('invalid-argument', /one email address/), JSON.stringify(email));
  }
  await assert.rejects(() => publish(e, jobInput({ emailAgain: 'other@shop.in' })), code('invalid-argument', /do not match/));
  await assert.rejects(() => publish(e, jobInput({ email: 'a@gmial.com', emailAgain: 'a@gmial.com' })), code('invalid-argument', /a@gmail\.com/));
  assert.equal(e.outbox.length, 0);
  assert.equal((await publish(e, jobInput({ email: ' A@GMIAL.com ', emailAgain: 'a@gmial.com', typoOk: true }))).live, true);
  assert.deepEqual(e.outbox[0].to, ['a@gmial.com']);
}));

test('R26 the address rules are identical in the browser and the server', () => {
  const block = (f) => readFileSync(f, 'utf8').replace(/\r/g, '').split('// --- address rules')[1].split('// --- end address rules ---')[0];
  assert.equal(block('public/js/import-rules.js'), block('firebase/functions/imports.js'));
  assert.equal(client.claimEmail('A.B+x@GoogleMail.com'), 'ab@gmail.com');
  assert.equal(imports.claimEmail('a.b+x@shop.in'), 'a.b+x@shop.in', '+tag and dots are kept outside Gmail');
});

test('R26 consent: how, a date that is not in the future and both ticks are required', env(async (e) => {
  for (const o of [{ how: '' }, { how: 'rumour' }, { agreedOn: '' }, { agreedOn: '2999-01-01' }, { agreedOn: '2026-13-40' }, { agreedPublish: false }, { agreedEmail: 'yes' }]) {
    await assert.rejects(() => publish(e, jobInput(o)), code('invalid-argument'), JSON.stringify(o));
  }
  assert.equal(e.outbox.length, 0); assert.equal(e.keys('jobs/').length, 0);
}));

test('R26 screening: every field, the name included, is checked as for members; nothing is replaced or cut', env(async (e) => {
  for (const o of [{ ownerName: 'visit www.scam.com' }, { ownerName: 'x'.repeat(61) }, { ownerName: '' }, { title: 'Pay a registration fee' }, { location: 'call 98765 43210' }, { description: 'WhatsApp group only' }]) {
    await assert.rejects(() => publish(e, jobInput(o)), code('invalid-argument'), JSON.stringify(o));
  }
  await assert.rejects(() => publish(e, talentInput({ skills: 'earn 5000 daily' })), code('invalid-argument'));
  const r = await publish(e, talentInput({ laidOff: true, unclaimed: false, owner: 'x' }));
  const t = e.get(`talent/${r.id}`);
  assert.deepEqual([t.laidOff, t.unclaimed, t.owner, t.skills], [false, true, 'o', ['Wiring', 'Repair']]);
  assert.equal(e.get('stats/public'), undefined, 'skills posts are not counted');
}));

test('R26 held application: it goes to nobody but the applicant, with a due date; the owner account cannot open or change it', env(async (e) => {
  const r = await publish(e); seeker(e);
  await apply(e, r.id);
  const a = e.get(`applications/${r.id}_s1`);
  assert.equal(a.jobOwner, `unclaimed:${r.id}`);
  assert.ok(Math.abs(a.refundDueAt - a.created - 10 * DAY) < 1000);
  assert.equal(e.get('users/s1').credits, 2);
  await assert.rejects(() => e.call('getFileUrl', asOwner, { applicationId: `${r.id}_s1` }), code('permission-denied'));
  await assert.rejects(() => e.call('setApplicationStatus', asOwner, { applicationId: `${r.id}_s1`, status: 'offered' }), code('permission-denied'));
  await assert.rejects(() => apply(e, r.id, 'o'), code('failed-precondition', /your own job/));
}));

test('R26 invitations: none from an added job; one to an added skills post is held', env(async (e) => {
  const job = await publish(e); const skills = await publish(e, talentInput());
  e.set('talent/other', { owner: 's1', open: true, expires: Date.now() + DAY });
  await assert.rejects(() => e.call('inviteSeeker', asOwner, { talentId: 'other', jobId: job.id }), code('failed-precondition', /added for someone else/));
  e.set('users/p', { name: 'P', credits: 1 });
  e.set('jobs/mine', { owner: 'p', title: 'Mine', open: true, expires: Date.now() + DAY });
  await e.call('inviteSeeker', asUser('p'), { talentId: skills.id, jobId: 'mine' });
  assert.equal(e.get(`invites/mine_${skills.id}`).talentOwner, `unclaimed:${skills.id}`);
  const listed = (await e.call('listTalent', asUser('p'), {})).talent.find((x) => x.id === skills.id);
  assert.equal(listed.unclaimed, true);
  assert.doesNotMatch(JSON.stringify(listed), /ravi@mail/);
}));

test('R26 remove link: opening changes nothing; a wrong, expired or malformed link gets one generic message', env(async (e) => {
  const r = await publish(e);
  const ref = refOf(e.outbox[0]);
  const before = JSON.stringify([...e.state.data]);
  const p = await e.call('previewImport', null, { ref });
  assert.deepEqual([p.status, p.kind, p.post.title, p.post.name], ['unclaimed', 'job', 'Shop assistant', 'Asha Traders']);
  assert.doesNotMatch(JSON.stringify(p), /asha@shop|createdBy|"o"/);
  assert.equal(JSON.stringify([...e.state.data]), before);
  const [id, token] = ref.split('.');
  const wrong = [undefined, '', 'x', `${id}.short`, `${id}.${'a'.repeat(43)}`, `nothing.${token}`, `../users/o.${token}`, `${id}.${token}x`, { id }];
  for (const x of wrong) for (const name of ['previewImport', 'removeImport', 'stopImportEmail']) {
    await assert.rejects(() => e.call(name, null, { ref: x }), code('not-found', /^This link does not work\.$/), `${name} ${JSON.stringify(x)}`);
  }
  e.get(`imports/${r.id}`).tokens[0].expires = Date.now() - 1;
  await assert.rejects(() => e.call('previewImport', null, { ref }), code('not-found'));
}));

test('R26 removing by link: job closed and blanked, held applications refunded once, resumes and notes deleted; running it again is harmless', env(async (e) => {
  const r = await publish(e); seeker(e); seeker(e, 's2', 1);
  await apply(e, r.id); await apply(e, r.id, 's2');
  const ref = refOf(e.outbox[0]);
  await e.call('removeImport', null, { ref });
  const job = e.get(`jobs/${r.id}`);
  assert.deepEqual([job.open, job.title, job.location, job.ownerName, job.description, 'embedding' in job], [false, 'Removed post', '', '', '', false]);
  for (const uid of ['s1', 's2']) {
    const a = e.get(`applications/${r.id}_${uid}`);
    assert.deepEqual([a.jobTitle, a.note, a.resumePath, a.refunded, a.expired], ['Removed post', '', null, true, true]);
    assert.equal(e.get(`ledger/unclaimed_${r.id}_${uid}`).reason, 'unclaimed-job-refund');
  }
  assert.deepEqual([e.get('users/s1').credits, e.get('users/s2').credits], [3, 1]);
  assert.deepEqual(e.state.deletedFiles.sort(), ['resumes/s1/cv.pdf', 'resumes/s2/cv.pdf']);
  const imp = e.get(`imports/${r.id}`);
  assert.deepEqual([imp.status, 'email' in imp], ['removed', false]);
  assert.ok(imp.endedAt && e.get(`importConsents/${r.id}`).endedAt);
  assert.equal(e.get(`emailSuppressions/${imp.emailHash}`).reason, 'link');
  await e.call('removeImport', null, { ref });
  assert.deepEqual([e.get('users/s1').credits, e.keys('ledger/').length], [3, 2]);
  assert.equal((await e.call('previewImport', null, { ref })).status, 'removed');
  await assert.rejects(() => publish(e), code('failed-precondition', /asked us not to email/));
  const history = (await e.call('myHistory', asUser('s1'))).rows;
  assert.ok(history.some((h) => h.title === 'Credit returned' && h.credits === 1));
}));

test('R26 an interrupted removal stays "removing" and the daily task finishes it, without a second refund', env(async (e) => {
  const r = await publish(e); seeker(e); await apply(e, r.id);
  e.state.deleteError = new Error('storage down');
  await assert.rejects(() => e.call('revokeImport', asOwner, { id: r.id }));
  assert.equal(e.get(`imports/${r.id}`).status, 'removing');
  assert.equal(e.get(`jobs/${r.id}`).open, false);
  assert.equal(e.get(`applications/${r.id}_s1`).expired, true, 'N3: marked before the file delete');
  assert.equal(e.get(`applications/${r.id}_s1`).resumePath, 'resumes/s1/cv.pdf', 'kept until the file is really gone');
  e.state.deleteError = null;
  await e.fns.cleanOrphanFiles();
  assert.equal(e.get(`imports/${r.id}`).status, 'removed');
  assert.equal(e.get(`applications/${r.id}_s1`).resumePath, null);
  assert.equal(e.get('users/s1').credits, 3);
}));

test('R26 removing a skills post deletes it and its held invitations', env(async (e) => {
  const r = await publish(e, talentInput());
  e.set('invites/mine_x', { talentId: r.id, talentOwner: `unclaimed:${r.id}`, jobOwner: 'p' });
  await e.call('removeImport', null, { ref: refOf(e.outbox[0]) });
  assert.equal(e.get(`talent/${r.id}`), undefined);
  assert.equal(e.get('invites/mine_x'), undefined);
}));

test('R26 a claimed post cannot be removed, resent or bounced; its link only stops email', env(async (e) => {
  const r = await publish(e);
  const ref = refOf(e.outbox[0]);
  e.get(`imports/${r.id}`).status = 'claimed'; // claiming arrives in a later change
  for (const [name, auth, data] of [['removeImport', null, { ref }], ['revokeImport', asOwner, { id: r.id }], ['markImportBounced', asOwner, { id: r.id }], ['resendImportEmail', asOwner, { id: r.id }]]) {
    await assert.rejects(() => e.call(name, auth, data), code('failed-precondition'), name);
  }
  assert.equal(e.get(`jobs/${r.id}`).open, true);
  assert.deepEqual(await e.call('previewImport', null, { ref }), { status: 'claimed', kind: 'job', stopped: false });
  await e.call('stopImportEmail', null, { ref });
  assert.equal(e.get(`imports/${r.id}`).stopEmails, true);
}));

test('R26 stop emailing: suppresses the address and keeps the post; works with every switch off', env(async (e) => {
  const r = await publish(e);
  e.state.params = { OWNER_IMPORT_ENABLED: false, IMPORT_EMAIL_ENABLED: false };
  const ref = refOf(e.outbox[0]);
  await e.call('stopImportEmail', null, { ref });
  assert.equal(e.get(`jobs/${r.id}`).open, true);
  assert.equal(e.get(`emailSuppressions/${e.get(`imports/${r.id}`).emailHash}`).reason, 'stop');
  await e.call('removeImport', null, { ref });
  assert.equal(e.get(`imports/${r.id}`).status, 'removed');
}));

test('R26 owner removal: revoke does not suppress unless asked; "Address bounced" removes and suppresses; ids are checked', env(async (e) => {
  const a = await publish(e);
  await e.call('revokeImport', asOwner, { id: a.id });
  assert.equal(e.keys('emailSuppressions/').length, 0);
  const b = await publish(e, talentInput());
  await e.call('markImportBounced', asOwner, { id: b.id });
  assert.equal(e.get(e.keys('emailSuppressions/')[0]).reason, 'bounced');
  await assert.rejects(() => e.call('revokeImport', asOwner, { id: 'a/../b' }), code('invalid-argument'));
  const rows = (await e.call('listImports', asOwner)).imports;
  assert.deepEqual(rows.map((x) => [x.status, x.title, x.email, x.canResend]), [['removed', 'Removed post', '', false], ['removed', 'Removed post', '', false]]);
}));

test('R26 list masks the address', env(async (e) => {
  await publish(e);
  const [row] = (await e.call('listImports', asOwner)).imports;
  assert.equal(row.email, 'a***@shop.in');
  assert.doesNotMatch(JSON.stringify(row), /asha@shop/);
}));

test('R26 deleting the account that added posts removes its unclaimed imports first and refunds applicants', env(async (e) => {
  e.state.auth = { deleteUser: async () => {} };
  const r = await publish(e); seeker(e); await apply(e, r.id);
  await e.call('deleteMyData', asOwner);
  assert.equal(e.get(`imports/${r.id}`).status, 'removed');
  assert.equal(e.get(`jobs/${r.id}`).title, 'Removed post');
  assert.equal(e.get('users/s1').credits, 3);
}));

test('R26 housekeeping: stale pending posts go after 7 days; the address after 90 days with held invitations; records 12 months after the post ends', env(async (e) => {
  e.reply = () => ({ ok: false, status: 500 });
  const stale = await publish(e);
  e.reply = () => ({ ok: true, status: 200 });
  const live = await publish(e, talentInput());
  e.set('invites/x', { talentId: live.id, talentOwner: `unclaimed:${live.id}` });
  await e.fns.cleanOrphanFiles();
  assert.equal(e.get(`imports/${stale.id}`).status, 'pending', 'not yet');
  Object.assign(e.get(`imports/${stale.id}`), { created: Date.now() - 8 * DAY, nextCheck: Date.now() - 1 });
  Object.assign(e.get(`imports/${live.id}`), { claimEndsAt: Date.now() - 1, nextCheck: Date.now() - 1 });
  e.get(`talent/${live.id}`).expires = Date.now() - 60 * DAY;
  e.set('emailAddressUse/old', { times: [], last: Date.now() - 31 * DAY });
  e.set('importUsage/2020-01-01', { live: 1, at: Date.now() - 8 * DAY });
  await e.fns.cleanOrphanFiles();
  assert.equal(e.get(`imports/${stale.id}`).status, 'removed');
  const imp = e.get(`imports/${live.id}`);
  assert.equal('email' in imp, false);
  assert.ok(imp.endedAt < Date.now() - 59 * DAY && e.get(`importConsents/${live.id}`).endedAt === imp.endedAt);
  assert.equal(imp.nextCheck, imp.endedAt + 365 * DAY);
  assert.equal(e.get('invites/x'), undefined);
  assert.equal(e.get('emailAddressUse/old'), undefined);
  assert.equal(e.get('importUsage/2020-01-01'), undefined);
  Object.assign(imp, { endedAt: Date.now() - 366 * DAY, nextCheck: Date.now() - 1 });
  await e.fns.cleanOrphanFiles();
  assert.equal(e.get(`imports/${live.id}`), undefined);
  assert.equal(e.get(`importConsents/${live.id}`), undefined);
}));

test('R26 owner check tells only an owner that import is on', env(async (e) => {
  assert.deepEqual(await e.call('ownerCheck', asOwner), { owner: true, importEnabled: true, aiEnabled: false, peopleEnabled: true }); // R26 part 2: AI off by default; this env turns the people switch on
  assert.deepEqual(await e.call('ownerCheck', asUser('s1')), { owner: false });
  e.state.params.OWNER_IMPORT_ENABLED = false;
  assert.deepEqual(await e.call('ownerCheck', asOwner), { owner: true });
}));

test('R26 server-rendered pages label an unclaimed job and give it no JobPosting data', () => {
  const j = { id: 'a1', title: 'Cook', location: 'Pune', description: 'x', ownerName: '<Asha>', unclaimed: true, created: 0, expires: 1 };
  for (const html of [seo.renderJob(j, 'https://seriohire.com'), seo.renderIndex([j], 'https://seriohire.com')]) {
    assert.match(html, /Added by SerioHire for &lt;Asha&gt;, with their permission/);
    assert.doesNotMatch(html, /JobPosting|<Asha>|Posted by/);
  }
  const normal = seo.renderJob({ ...j, unclaimed: false }, 'https://seriohire.com');
  assert.match(normal, /JobPosting/); assert.doesNotMatch(normal, /Added by SerioHire/);
});

test('R26 the demo store mirrors publish, held rows, refusal, removal and refund without sending email', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  globalThis.location = { origin: 'http://demo.invalid' };
  const realFetch = globalThis.fetch; globalThis.fetch = () => { throw new Error('the demo must never call out'); };
  try {
    const { store } = await import('../../public/js/store.js');
    const db = () => JSON.parse(mem.get('jb_demo_v1'));
    store.signIn({ email: 'someone@example.com', name: 'S' });
    assert.deepEqual(store.importAccess(), { owner: false, enabled: false, aiEnabled: false, peopleEnabled: false });
    assert.throws(() => store.createImport(jobInput()), /Owner only/);
    store.signIn({ email: 'owner@example.com', name: 'Boss' });
    assert.deepEqual(store.importAccess(), { owner: true, enabled: true, aiEnabled: true, peopleEnabled: true });
    const failed = store.createImport(jobInput({ email: 'fail@shop.in', emailAgain: 'fail@shop.in' }));
    assert.equal(failed.live, false); assert.equal(store.listJobs().length, 0);
    const r = store.createImport(jobInput());
    assert.equal(r.live, true); assert.equal(store.listJobs()[0].unclaimed, true); assert.equal(store.publicStats().jobsPosted, 1);
    store.signIn({ email: 'sam@example.com', name: 'Sam' });
    await store.apply(r.id, { name: 'cv.pdf', type: 'application/pdf', size: 10 }, 'hi').catch(async () => {
      globalThis.FileReader = class { readAsDataURL() { this.result = 'data:x'; this.onload(); } };
      await store.apply(r.id, { name: 'cv.pdf', type: 'application/pdf', size: 10 }, 'hi');
    });
    assert.equal(store.myApplications()[0].jobOwner, `unclaimed:${r.id}`);
    store.signIn({ email: 'owner@example.com', name: 'Boss' });
    assert.equal(store.applicantsFor(r.id).length, 0, 'the owner account cannot see a held application');
    const ref = db().outbox.at(-1).text.match(/remove\/(\S+)/)[1];
    assert.equal(store.previewImport(ref).post.title, 'Shop assistant');
    store.removeImport(ref);
    assert.equal(db().users['sam@example.com'].credits, 2);
    assert.equal(db().apps[0].resume, null);
    assert.throws(() => store.createImport(jobInput()), /asked us not to email/);
  } finally { globalThis.fetch = realFetch; }
});
