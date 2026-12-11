// R22 automated employer outreach (ADR 0007). The sender runs against an in-memory database and a FAKE transport, so NO real email is ever sent.
// Addresses are built at run time so no email address is written in this file (the repo is public).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { loadFunctions } = require('../stubs/load-functions.cjs');
const outreach = require('../../firebase/functions/outreach.js');
const cap = require('../../firebase/functions/outreachcap.js');
const tpl = require('../../firebase/functions/outreach-templates.js');
const imports = require('../../firebase/functions/imports.js');

const DAY = 864e5;
const HASH_KEY = 'k'.repeat(48);
const AT = '@';
const addr = (local, n) => `${local}${AT}company${n}.example`;
const MAILBOX = ['recruit', 'hire.seriohire.com'].join(AT);
const WED = Date.UTC(2026, 11, 16, 4, 30); // Wednesday 10:00 India
const SAT = Date.UTC(2026, 11, 19, 4, 30);
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const smtpErr = (responseCode, response) => Object.assign(new Error(response), { responseCode, response });
const text = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const hashOf = (a) => imports.emailHashOf(HASH_KEY, a);

// A fresh world: in-memory db, fake transport that records every message, a clock, captured logs.
function world(t, over = {}) {
  const e = loadFunctions();
  const db = require('firebase-admin').firestore();
  const real = { log: console.log, error: console.error, warn: console.warn };
  const logs = []; console.log = console.error = console.warn = (...a) => logs.push(a.join(' '));
  t.after(() => { Object.assign(console, real); e.restore(); });
  const w = { e, db, logs, sent: [], sleeps: [], t: WED, behave: () => null, verify: async () => {}, cfg: { enabled: true, hashKey: HASH_KEY, smtpUser: MAILBOX, smtpPassword: 'p'.repeat(16), ...over } };
  const transport = { verify: async () => w.verify(), sendMail: async (m) => { const n = w.sent.length; w.sent.push(m); const r = w.behave(m, n); if (r instanceof Error) throw r; return { messageId: `<m${n}>` }; } };
  w.lib = outreach.createOutreach({ db, HttpsError, config: () => w.cfg, makeTransport: () => transport, sleep: async (ms) => { w.sleeps.push(ms); }, now: () => w.t });
  w.get = (p) => e.state.data.get(p);
  w.set = (p, v) => e.state.data.set(p, v);
  w.state = (extra = {}) => w.set('outreachState/main', { approvedTemplatesHash: tpl.templatesHash(), paused: false, ...extra });
  w.contacts = (n, extra = {}) => { for (let i = 1; i <= n; i++) w.set(`outreachContacts/c${String(i).padStart(2, '0')}`, { email: addr('info', i), company: `Acme ${i}`, status: 'queued', attempts: 0, ...extra }); };
  w.status = (id) => w.get(`outreachContacts/${id}`).status;
  w.count = (s) => [...e.state.data.keys()].filter((k) => k.startsWith('outreachContacts/') && e.state.data.get(k).status === s).length;
  return w;
}

test('refuses to send when the env switch is off, and does not even read the state', async (t) => {
  const w = world(t, { enabled: false }); w.state(); w.contacts(3);
  const r = await w.lib.run();
  assert.equal(r.skipped, true); assert.equal(w.sent.length, 0);
  assert.ok(w.logs.includes('outreach skipped: switch off'));
});

test('refuses with no state document, a paused flag, an empty or wrong approval hash, a weekend, or missing secrets', async (t) => {
  const w = world(t); w.contacts(3);
  await w.lib.run(); assert.ok(w.logs.includes('outreach skipped: no state'));
  w.state({ paused: true }); await w.lib.run(); assert.ok(w.logs.includes('outreach skipped: paused'));
  w.state({ approvedTemplatesHash: '' }); await w.lib.run(); assert.ok(w.logs.includes('outreach skipped: templates not approved'));
  w.state({ approvedTemplatesHash: 'f'.repeat(64) }); w.logs.length = 0; await w.lib.run(); assert.ok(w.logs.includes('outreach skipped: templates not approved'));
  w.state(); w.t = SAT; await w.lib.run(); assert.ok(w.logs.includes('outreach skipped: weekend'));
  w.t = WED; w.cfg.smtpPassword = 'unset-placeholder'; await w.lib.run(); assert.ok(w.logs.includes('outreach skipped: secrets missing'));
  w.cfg.smtpPassword = 'p'.repeat(16); w.cfg.smtpUser = 'unset-placeholder'; await w.lib.run();
  w.cfg.smtpUser = MAILBOX; w.cfg.hashKey = 'unset-placeholder'; await w.lib.run();
  assert.equal(w.sent.length, 0, 'nothing was sent on any refused run');
  assert.equal(w.count('queued'), 3);
});

test('an edited template stops sending: the approval is for one exact hash', async (t) => {
  const w = world(t); w.contacts(2);
  w.state({ approvedTemplatesHash: tpl.templatesHash({ ...tpl.TEMPLATE, body: `${tpl.TEMPLATE.body} edited` }) });
  await w.lib.run(); assert.equal(w.sent.length, 0);
  assert.notEqual(tpl.templatesHash(), tpl.templatesHash({ ...tpl.TEMPLATE, optOut: 'changed' }));
  assert.notEqual(tpl.templatesHash(), tpl.templatesHash({ ...tpl.TEMPLATE, subject: 'changed' }));
  assert.notEqual(tpl.templatesHash(), tpl.templatesHash({ ...tpl.TEMPLATE, senderName: 'changed' }));
});

test('daily cap: default 10, never above min(dailyCap, 20), resets the next day, and a rerun the same day sends nothing', async (t) => {
  const w = world(t); w.state(); w.contacts(30);
  await w.lib.run(); assert.equal(w.sent.length, 10, 'default cap is 10');
  await w.lib.run(); assert.equal(w.sent.length, 10, 'same day: nothing more');
  w.state({ dailyCap: 500 }); w.t += DAY; await w.lib.run();
  assert.equal(w.sent.length, 30, 'next day: the code ceiling of 20 applies, not 500'); // 10 + 20
  assert.equal(w.count('sent'), 30);
  const lowered = world(t); lowered.state({ dailyCap: 3 }); lowered.contacts(10); await lowered.lib.run();
  assert.equal(lowered.sent.length, 3);
  const broken = world(t); broken.state({ dailyCap: 'lots' }); broken.contacts(10); await broken.lib.run();
  assert.equal(broken.sent.length, 0, 'a bad document cannot raise the cap');
});

test('the hard ceiling is 20 a day whatever dailyCap says, pinned in both places', async (t) => {
  assert.equal(cap.CAPS.day, 20); assert.equal(outreach.LIMITS.hardDaily, 20); assert.equal(cap.CAPS.month, 200);
  const w = world(t); w.state({ dailyCap: 500 }); w.contacts(60);
  for (const day of [1, 2, 3]) { await w.lib.run(); assert.equal(w.sent.length, 20 * day, `exactly 20 on day ${day}`); w.t += DAY; }
  assert.equal(w.count('queued'), 0);
});

test('the budget document: 20 a day and 200 in any 31 days, a slot is never given back', () => {
  let doc = null; let n = 0;
  while ((doc = cap.reserve(doc, WED, 20))) n++;
  assert.equal(n, 20);
  assert.equal(cap.reserve({ days: { [cap.dayOf(WED)]: 3 } }, WED, 3), null);
  assert.ok(cap.reserve({ days: { [cap.dayOf(WED)]: 3 } }, WED, 4));
  assert.equal(cap.reserve({ days: { [cap.dayOf(WED)]: 1 } }, WED, 9999).days[cap.dayOf(WED)], 2, 'a huge limit is still capped at 20');
  const full = { days: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [cap.dayOf(WED - (i + 1) * DAY), 20])) };
  assert.equal(cap.reserve(full, WED), null, '200 in the window stops the day');
  assert.ok(cap.reserve(full, WED + 25 * DAY), 'old days leave the window');
});

test('a second run sends nothing already sent or being sent', async (t) => {
  const w = world(t); w.state(); w.contacts(2); w.set('outreachContacts/c03', { email: addr('info', 3), company: 'Busy', status: 'sending', claimedAt: w.t - 1000, attempts: 0 });
  await w.lib.run(); assert.equal(w.sent.length, 2);
  w.state({ dailyCap: 20 }); await w.lib.run();
  assert.equal(w.sent.length, 2); assert.equal(w.status('c03'), 'sending', 'a recent sending claim is left alone');
});

test('suppression is respected even when the contact is queued, and an opt-out wins the race', async (t) => {
  const w = world(t); w.state(); w.contacts(3);
  w.set(`emailSuppressions/c02`, { at: 1, reason: 'optout' }); w.set(`emailSuppressions/c03`, { at: 1, reason: 'bounce' });
  await w.lib.run();
  assert.equal(w.sent.length, 1); assert.equal(w.status('c01'), 'sent'); assert.equal(w.status('c02'), 'optout'); assert.equal(w.status('c03'), 'bounced');
});

test('at-most-once: an ambiguous failure becomes unknown and is never resent; a refused 4xx retries and fails after three tries', async (t) => {
  const w = world(t); w.state({ dailyCap: 20 }); w.contacts(1);
  w.behave = () => Object.assign(new Error('socket closed'), { code: 'ETIMEDOUT' });
  await w.lib.run(); assert.equal(w.status('c01'), 'unknown'); assert.equal(w.sent.length, 1);
  w.behave = () => null; await w.lib.run(); assert.equal(w.sent.length, 1, 'unknown is never resent');
  const r = world(t); r.state({ dailyCap: 20 }); r.contacts(1); r.behave = () => smtpErr(451, 'try later');
  await r.lib.run(); assert.equal(r.status('c01'), 'queued'); assert.equal(r.get('outreachContacts/c01').attempts, 1);
  r.t += DAY; await r.lib.run(); r.t += DAY; await r.lib.run();
  assert.equal(r.status('c01'), 'failed'); assert.equal(r.get('outreachContacts/c01').attempts, 3);
  r.t += DAY; r.behave = () => null; await r.lib.run(); assert.equal(r.sent.length, 3, 'failed is not tried again');
});

test('M1: a dropped connection or any error with no SMTP reply is unknown and never resent; only login, DNS and refused connections retry', async (t) => {
  for (const err of [Object.assign(new Error('Connection closed unexpectedly'), { code: 'ECONNECTION' }), new Error('Server closed the connection'), Object.assign(new Error('socket hang up'), { code: 'ESOCKET' })]) {
    const w = world(t); w.state({ dailyCap: 20 }); w.contacts(1); w.behave = () => err;
    await w.lib.run(); assert.equal(w.status('c01'), 'unknown'); assert.equal(w.get('outreachContacts/c01').attempts, 0);
    w.t += DAY; w.behave = () => null; await w.lib.run(); assert.equal(w.sent.length, 1, 'never resent');
  }
  for (const code of ['EAUTH', 'EDNS', 'ECONNREFUSED']) {
    const w = world(t); w.state({ dailyCap: 20 }); w.contacts(1); w.behave = () => Object.assign(new Error('x'), { code });
    await w.lib.run(); assert.equal(w.status('c01'), 'queued'); assert.equal(w.get('outreachState/main').paused, false);
  }
});

test('L1: Google\'s daily sending limit is not a bounce: no suppression, the contact stays queued, and sending stops for the rest of the day only', async (t) => {
  const w = world(t); w.state({ dailyCap: 20 }); w.contacts(4);
  w.behave = (m, n) => (n === 1 ? smtpErr(550, '5.4.5 Daily user sending limit exceeded') : null);
  const r = await w.lib.run();
  assert.equal(w.sent.length, 2); assert.equal(r.reason, 'deferred'); assert.equal(r.bounced, 0);
  assert.equal(w.status('c02'), 'queued'); assert.equal(w.get('emailSuppressions/c02'), undefined); assert.equal(w.count('bounced'), 0);
  assert.equal(w.get('outreachState/main').paused, false, 'not a pause: it clears itself');
  w.behave = () => null; await w.lib.run(); assert.equal(w.sent.length, 2, 'nothing more today');
  w.t += DAY; await w.lib.run(); assert.equal(w.sent.length, 5, 'next day it goes on: c02 again, then c03 and c04 (2 + 3)');
});

test('L2: after 90 days the plain address and company are blanked; the keyed id and status stay, so nobody is contacted twice', async (t) => {
  const w = world(t); w.state();
  w.set('outreachContacts/old', { email: addr('info', 1), company: 'Old Co', status: 'sent', created: w.t - 91 * DAY });
  w.set('outreachContacts/oldq', { email: addr('info', 2), company: 'Waiting', status: 'queued', created: w.t - 91 * DAY });
  w.set('outreachContacts/new', { email: addr('info', 3), company: 'New Co', status: 'sent', created: w.t - 10 * DAY });
  const r = await w.lib.housekeeping();
  assert.equal(r.scrubbed, 1);
  assert.deepEqual([w.get('outreachContacts/old').email, w.get('outreachContacts/old').company, w.get('outreachContacts/old').status], ['', '', 'sent']);
  assert.equal(w.get('outreachContacts/oldq').email, addr('info', 2)); assert.equal(w.get('outreachContacts/new').company, 'New Co');
  assert.ok(!w.logs.join('\n').includes(AT));
});

test('M2: every message has exactly one recipient, equal to the stored address; From and Reply-To stay the mailbox; no cc or bcc', async (t) => {
  const w = world(t); w.state({ dailyCap: 20 }); w.contacts(3);
  await w.lib.run();
  assert.equal(w.sent.length, 3);
  w.sent.forEach((m, i) => {
    assert.equal(m.to, addr('info', i + 1)); assert.equal(typeof m.to, 'string');
    assert.equal(m.from.address, MAILBOX); assert.equal(m.replyTo, MAILBOX); assert.ok(m.text.includes(tpl.TEMPLATE.optOut));
    for (const k of ['cc', 'bcc', 'sender', 'envelope', 'attachments', 'html']) assert.ok(!(k in m), `${k} is never set`);
    assert.deepEqual(Object.keys(m).sort(), ['disableFileAccess', 'disableUrlAccess', 'from', 'headers', 'replyTo', 'subject', 'text', 'to']);
  });
});

test('M2: the recipient is re-validated at send time: a list, quotes, spaces, brackets, semicolons, CR/LF, empty or scrubbed addresses are never sent', async (t) => {
  const good = addr('info', 1);
  assert.equal(outreach.recipientOf(good), good);
  for (const bad of [`${good},${addr('hr', 2)}`, `${good} ${addr('hr', 2)}`, `"x"${AT}company.example`, `<${good}>`, `${good};${addr('hr', 2)}`, `${good}\r\nBcc: ${addr('hr', 2)}`, `${good}\n`, ` ${good}`, good.toUpperCase(), '', null, undefined, ['a'], { a: 1 }]) {
    assert.equal(outreach.recipientOf(bad), null, JSON.stringify(bad));
    assert.throws(() => outreach.buildMessage('Acme', MAILBOX, bad), /no valid recipient/);
  }
  const w = world(t); w.state({ dailyCap: 20 });
  w.set('outreachContacts/a', { email: '', company: 'Scrubbed', status: 'queued', attempts: 0 });
  w.set('outreachContacts/b', { email: `${good},${addr('hr', 2)}`, company: 'List', status: 'queued', attempts: 0 });
  w.set('outreachContacts/c', { email: `${good}\r\nBcc: ${addr('hr', 3)}`, company: 'Injected', status: 'queued', attempts: 0 });
  w.set('outreachContacts/d', { email: good, company: 'Fine', status: 'queued', attempts: 0 });
  await w.lib.run();
  assert.equal(w.sent.length, 1); assert.equal(w.sent[0].to, good);
  for (const id of ['a', 'b', 'c']) assert.equal(w.status(id), 'failed');
});

test('L3: only our own Google sending limit is deferred; a full recipient mailbox is a soft failure for that contact, not a bounce or a stop', async (t) => {
  for (const reply of ['5.4.5 Daily user sending limit exceeded', '550 5.4.5 Daily sending quota exceeded']) {
    const w = world(t); w.state({ dailyCap: 20 }); w.contacts(2); w.behave = () => smtpErr(550, reply);
    const r = await w.lib.run(); assert.equal(r.reason, 'deferred'); assert.equal(w.status('c01'), 'queued'); assert.equal(w.sent.length, 1);
  }
  for (const [code, reply] of [[552, '5.2.2 Mailbox quota exceeded'], [552, 'user is over quota'], [452, '4.2.2 mailbox full'], [550, '5.2.2 The email account that you tried to reach is over quota']]) {
    const w = world(t); w.state({ dailyCap: 20 }); w.contacts(2); w.behave = (m, n) => (n === 0 ? smtpErr(code, reply) : null);
    const r = await w.lib.run();
    assert.equal(w.sent.length, 2, `${reply}: the run goes on`); assert.notEqual(r.reason, 'deferred');
    assert.equal(w.status('c01'), 'queued'); assert.equal(w.get('outreachContacts/c01').attempts, 1);
    assert.equal(w.get('emailSuppressions/c01'), undefined); assert.equal(w.count('bounced'), 0); assert.equal(w.get('outreachState/main').deferredDay, undefined);
  }
});

test('a stale sending claim (over an hour) becomes unknown and is never resent', async (t) => {
  const w = world(t); w.state();
  w.set('outreachContacts/old', { email: addr('hr', 1), company: 'Old', status: 'sending', claimedAt: w.t - 2 * 36e5, attempts: 0 });
  w.contacts(1);
  await w.lib.run();
  assert.equal(w.status('old'), 'unknown'); assert.equal(w.sent.length, 1);
  assert.ok(!w.sent.some((m) => m.text.includes('Old')));
});

test('a 5xx on the recipient is a bounce: suppressed and counted; three in the last 20 pauses and stops the run', async (t) => {
  const w = world(t); w.state({ dailyCap: 20 }); w.contacts(6);
  w.behave = (m, n) => (n < 3 ? smtpErr(550, '5.1.1 no such mailbox') : null);
  const r = await w.lib.run();
  assert.equal(w.get('outreachState/main').paused, true); assert.equal(w.get('outreachState/main').pausedReason, 'bounce spike');
  assert.equal(w.sent.length, 3, 'the run stopped mid-way'); assert.equal(r.reason, 'bounce spike'); assert.equal(r.bounced, 3);
  assert.equal(w.count('bounced'), 3); assert.equal(w.count('queued'), 3);
  for (const id of ['c01', 'c02', 'c03']) assert.equal(w.get(`emailSuppressions/${id}`).reason, 'bounce');
  w.t += DAY; await w.lib.run(); assert.equal(w.sent.length, 3, 'still paused the next day: only the owner unpauses');
});

test('two bounces among many sends do not pause', async (t) => {
  const w = world(t); w.state({ dailyCap: 20 }); w.contacts(8);
  w.behave = (m, n) => (n === 1 || n === 5 ? smtpErr(550, 'no such user') : null);
  await w.lib.run(); assert.equal(w.get('outreachState/main').paused, false); assert.equal(w.sent.length, 8);
});

test('any complaint pauses at once; three delayed bounces marked by the owner pause too', async (t) => {
  const w = world(t); w.state(); w.contacts(2);
  const a = addr('info', 1);
  const r = await w.lib.markComplaint({ email: a });
  assert.deepEqual(r, { ok: true, found: false }); assert.equal(w.get('outreachState/main').paused, true); assert.equal(w.get('outreachState/main').pausedReason, 'complaint');
  assert.ok(w.get(`emailSuppressions/${hashOf(a)}`));
  const b = world(t); b.state(); b.contacts(1);
  for (const n of [1, 2]) await b.lib.markBounce({ email: addr('hr', n) });
  assert.equal(b.get('outreachState/main').paused, false);
  await b.lib.markBounce({ email: addr('hr', 3) });
  assert.equal(b.get('outreachState/main').paused, true);
  await b.lib.run(); assert.equal(b.sent.length, 0);
});

test('markOptOut sets the contact and the shared suppression, so a re-import is refused', async (t) => {
  const w = world(t); w.state();
  const email = addr('info', 7);
  w.set(`outreachContacts/${hashOf(email)}`, { email, company: 'Seven', status: 'queued', attempts: 0 });
  const r = await w.lib.markOptOut({ email: email.toUpperCase() });
  assert.deepEqual(r, { ok: true, found: true });
  assert.equal(w.get(`outreachContacts/${hashOf(email)}`).status, 'optout');
  assert.equal(w.get(`emailSuppressions/${hashOf(email)}`).reason, 'optout');
  await assert.rejects(() => w.lib.markOptOut({ email: 'not an address' }), { code: 'invalid-argument' });
  const c = await w.lib.importBatch({ rows: [{ email, company: 'Seven' }] });
  assert.equal(c.accepted, 0); assert.equal(c.duplicate, 1);
  await w.lib.run(); assert.equal(w.sent.length, 0);
});

test('the sender can pause but never approve or unpause', async (t) => {
  const w = world(t); w.state({ dailyCap: 20 }); w.contacts(6);
  w.behave = (m, n) => (n === 0 ? smtpErr(421, '4.7.0 rate limited') : null);
  const r = await w.lib.run();
  const s = w.get('outreachState/main');
  assert.equal(s.paused, true); assert.equal(s.pausedReason, 'policy block'); assert.equal(r.reason, 'policy block');
  assert.equal(s.approvedTemplatesHash, tpl.templatesHash(), 'approval untouched');
  await w.lib.run(); assert.equal(w.get('outreachState/main').paused, true);
  assert.equal(w.sent.length, 1);
  // the code that writes approval and unpause is the owner callables only
  const src = readFileSync('firebase/functions/outreach.js', 'utf8');
  assert.equal((src.match(/paused: false/g) || []).length, 1, 'one place unpauses: setPaused');
  assert.equal((src.match(/approvedTemplatesHash: h\b/g) || []).length, 1, 'one place approves: setApproval');
  assert.ok(!/approvedTemplatesHash:\s*tpl/.test(src));
});

test('a 5xx policy block pauses and the contact is not retried; a login failure before sending claims nothing and two in a row pause', async (t) => {
  const w = world(t); w.state({ dailyCap: 20 }); w.contacts(3);
  w.behave = () => smtpErr(550, '5.7.1 blocked by policy');
  await w.lib.run(); assert.equal(w.get('outreachState/main').paused, true); assert.equal(w.status('c01'), 'failed'); assert.equal(w.sent.length, 1);
  const v = world(t); v.state({ dailyCap: 20 }); v.contacts(2); v.verify = async () => { throw Object.assign(new Error('Invalid login'), { code: 'EAUTH', responseCode: 535 }); };
  await v.lib.run(); assert.equal(v.sent.length, 0); assert.equal(v.count('queued'), 2); assert.equal(v.get('outreachState/main').paused, false);
  assert.equal(v.get(`emailSuppressions/c01`), undefined, 'a login failure is not a bounce');
  v.t += DAY; await v.lib.run(); assert.equal(v.get('outreachState/main').paused, true); assert.equal(v.get('outreachState/main').pausedReason, 'smtp failures');
});

test('every email has the opt-out line, List-Unsubscribe, the company only as text, and no other link or address', async (t) => {
  const w = world(t); w.state({ dailyCap: 20 }); w.contacts(2);
  w.set('outreachContacts/c01', { email: addr('info', 1), company: '{{company}} & <b>Bold</b> Ltd\u2003  Pvt', status: 'queued', attempts: 0 });
  await w.lib.run();
  assert.equal(w.sent.length, 2);
  for (const m of w.sent) {
    assert.ok(m.text.includes(tpl.TEMPLATE.optOut)); assert.equal(m.subject, tpl.TEMPLATE.subject); assert.equal(m.replyTo, MAILBOX); assert.equal(m.from.address, MAILBOX);
    assert.equal(m.headers['List-Unsubscribe'], `<mailto:${MAILBOX}?subject=unsubscribe>`);
    assert.ok(!('html' in m) && !('attachments' in m));
    assert.deepEqual(m.text.match(/https?:\/\/\S+/g), ['https://seriohire.com']);
    assert.ok(!/[\w.-]+@[\w.-]+/.test(m.text), 'no address in the body');
  }
  assert.ok(w.sent[0].text.startsWith('Hello {{company}} & <b>Bold</b> Ltd Pvt,'), 'the company is inserted once, as plain text');
  assert.ok(w.sent[1].text.startsWith('Hello Acme 2,'));
  assert.equal(w.sleeps.length, 1); assert.deepEqual(w.sleeps, [outreach.LIMITS.gapMs], 'a pause between sends');
});

test('no address, company or message id in logs, reports or the lastRun counts, even when SMTP errors contain them', async (t) => {
  const w = world(t); w.state({ dailyCap: 20 }); w.contacts(5);
  w.behave = (m, n) => (n === 0 ? smtpErr(550, `5.1.1 <${addr('info', 1)}> no such user`) : n === 1 ? Object.assign(new Error(`timeout sending to ${addr('info', 2)}`), { code: 'ETIMEDOUT' }) : n === 2 ? smtpErr(451, `slow down ${addr('info', 3)}`) : null);
  await w.lib.run();
  const out = JSON.stringify([w.logs, w.get('outreachState/main').lastRun, await w.lib.status()]);
  assert.ok(!out.includes(AT), 'no address anywhere');
  assert.ok(!/Acme|<m\d>/.test(out), 'no company or message id');
  assert.deepEqual(Object.keys(w.get('outreachState/main').lastRun).sort(), ['at', 'bounced', 'reason', 'sent', 'skipped']);
  const failing = world(t); failing.state(); failing.contacts(1); failing.verify = async () => { throw new Error(`cannot reach ${addr('info', 9)}`); };
  await failing.lib.run(); assert.ok(!failing.logs.join('\n').includes(AT));
});

test('import: at most 20 rows, role addresses only, no free mail, no CR/LF in the company, no duplicates, nothing suppressed, one batch a week', async (t) => {
  const w = world(t); w.state();
  await assert.rejects(() => w.lib.importBatch({ rows: Array.from({ length: 21 }, (_, i) => ({ email: addr('info', i + 1), company: `Co ${i}` })) }), { code: 'invalid-argument' });
  await assert.rejects(() => w.lib.importBatch({ rows: [] }), { code: 'invalid-argument' });
  assert.equal(w.count('queued'), 0);
  w.set(`emailSuppressions/${hashOf(addr('hr', 9))}`, { at: 1, reason: 'optout' });
  const rows = [
    { email: addr('info', 1), company: 'Acme' }, { email: addr('Careers', 2), company: 'Beta' }, { email: addr('info', 1), company: 'Acme again' },
    { email: `info${AT}gmail.com`, company: 'Free' }, { email: addr('jane.doe', 3), company: 'Person' }, { email: 'nonsense', company: 'Bad' },
    { email: addr('hr', 4), company: 'Line\r\nBcc: x' }, { email: addr('hr', 5), company: '   ' }, { email: addr('hr', 9), company: 'Stopped' }, { email: addr('hello', 6), company: 'Sixth' },
  ];
  const r = await w.lib.importBatch({ rows });
  assert.deepEqual(r, { received: 10, accepted: 3, invalid: 1, notRole: 1, freeMail: 1, company: 2, duplicate: 1, suppressed: 1 });
  assert.equal(w.count('queued'), 3);
  const keys = [...w.e.state.data.keys()].filter((k) => k.startsWith('outreachContacts/'));
  assert.ok(keys.every((k) => /^outreachContacts\/[0-9a-f]{64}$/.test(k)), 'ids are keyed hashes, not addresses');
  assert.equal(w.get('outreachState/main').approvedTemplatesHash, tpl.templatesHash(), 'import does not touch approval');
  assert.ok(w.get('outreachState/main').lastBatchAt);
  assert.ok([...w.e.state.data.entries()].some(([k, v]) => k.startsWith('outreachBatches/') && v.size === 3));
  await assert.rejects(() => w.lib.importBatch({ rows: [{ email: addr('jobs', 1), company: 'Next' }] }), { code: 'failed-precondition' });
  w.t += 7 * DAY + 1;
  assert.equal((await w.lib.importBatch({ rows: [{ email: addr('jobs', 1), company: 'Next' }] })).accepted, 1);
  const needKey = world(t, { hashKey: 'unset-placeholder' });
  await assert.rejects(() => needKey.lib.importBatch({ rows: [{ email: addr('info', 1), company: 'A' }] }), { code: 'failed-precondition' });
  const none = world(t); await none.lib.importBatch({ rows: [{ email: 'bad', company: 'A' }] });
  assert.equal(none.get('outreachState/main'), undefined, 'a batch with nothing valid does not use up the week');
});

test('approval must match this deploy\'s templates hash; pause and unpause are explicit', async (t) => {
  const w = world(t);
  await assert.rejects(() => w.lib.setApproval({ templatesHash: 'nope' }), { code: 'invalid-argument' });
  await assert.rejects(() => w.lib.setApproval({ templatesHash: 'a'.repeat(64) }), { code: 'failed-precondition' });
  await w.lib.setApproval({ templatesHash: tpl.templatesHash() });
  assert.equal(w.get('outreachState/main').approvedTemplatesHash, tpl.templatesHash());
  await assert.rejects(() => w.lib.setPaused({ paused: 'yes' }), { code: 'invalid-argument' });
  await w.lib.setPaused({ paused: true }); assert.equal(w.get('outreachState/main').paused, true);
  w.set('outreachState/main', { ...w.get('outreachState/main'), recent: ['bounce', 'bounce'], failedRuns: 1 });
  await w.lib.setPaused({ paused: false }); const s = w.get('outreachState/main');
  assert.equal(s.paused, false); assert.deepEqual(s.recent, []); assert.equal(s.failedRuns, 0); assert.equal(s.approvedTemplatesHash, tpl.templatesHash());
  const st = await w.lib.status(); assert.equal(st.approved, true); assert.equal(st.templatesHash, tpl.templatesHash());
});

test('every owner callable refuses anyone who is not the verified owner; the schedule does nothing while the switch is off', async (t) => {
  const w = world(t); const e = w.e;
  const owner = ['boss', 'x.invalid'].join(AT);
  Object.assign(e.state.secrets, { OWNER_EMAILS: owner, IMPORT_HASH_KEY: HASH_KEY, OUTREACH_SMTP_USER: MAILBOX, OUTREACH_SMTP_PASSWORD: 'p'.repeat(16) });
  const guest = { uid: 'g', token: { email: addr('hr', 1), email_verified: true } };
  const spoof = { uid: 'o', token: { email: owner, email_verified: false } };
  for (const name of ['importOutreachBatch', 'markOptOut', 'markBounce', 'markComplaint', 'setOutreachApproval', 'setOutreachPaused', 'outreachStatus']) {
    for (const auth of [undefined, guest, spoof]) await assert.rejects(() => e.fns[name]({ auth, data: { rows: [], email: addr('hr', 1), templatesHash: tpl.templatesHash(), paused: true } }), (x) => x.code === 'permission-denied' || x.code === 'unauthenticated', `${name}`);
  }
  assert.equal(w.get('outreachState/main'), undefined, 'nothing was written');
  const ok = { uid: 'o', token: { email: owner, email_verified: true } };
  await e.fns.setOutreachApproval({ auth: ok, data: { templatesHash: tpl.templatesHash() } });
  await e.fns.setOutreachPaused({ auth: ok, data: { paused: true } });
  assert.equal((await e.fns.outreachStatus({ auth: ok, data: {} })).paused, true);
  const key = await e.fns.importOutreachBatch({ auth: ok, data: { rows: [{ email: addr('hr', 1), company: 'Acme' }] } });
  assert.equal(key.accepted, 1);
  await e.fns.sendOutreach(); // OUTREACH_ENABLED defaults to false
  assert.ok(w.logs.includes('outreach skipped: switch off'));
});

test('the real transport settings are TLS only with timeouts, and the scheduler is weekdays 10:00 India with one instance', () => {
  const src = readFileSync('firebase/functions/index.js', 'utf8');
  assert.match(src, /defineBoolean\('OUTREACH_ENABLED', \{ default: false \}\)/);
  assert.match(src, /exports\.sendOutreach = onSchedule\(\{ schedule: '0 10 \* \* 1-5', timeZone: 'Asia\/Kolkata', secrets: \[OUTREACH_SMTP_USER, OUTREACH_SMTP_PASSWORD, IMPORT_HASH_KEY\], maxInstances: 1/);
  assert.match(src, /defineString\('OUTREACH_SMTP_HOST', \{ default: 'smtp\.gmail\.com' \}\)/);
  assert.match(src, /requireTLS: true, pool: false/); assert.match(src, /rejectUnauthorized: true/);
  const fns = JSON.parse(readFileSync('firebase/functions/package.json', 'utf8')).dependencies;
  assert.match(fns.nodemailer, /^\d+\.\d+\.\d+$/, 'nodemailer is pinned to an exact version');
});

test('OUTREACH_ENABLED is false in every env file, and the deploy workflows copy the two secrets with a placeholder', () => {
  for (const f of ['local', 'staging', 'production']) {
    const t = readFileSync(`firebase/functions/env/${f}.env`, 'utf8');
    assert.match(t, /^OUTREACH_ENABLED=false\r?$/m, `${f}.env`); assert.ok(!/OUTREACH_ENABLED=(true|1|yes)/i.test(t));
  }
  for (const f of ['staging', 'production']) {
    const t = readFileSync(`.github/workflows/set-secrets-${f}.yml`, 'utf8');
    for (const n of ['OUTREACH_SMTP_USER', 'OUTREACH_SMTP_PASSWORD']) {
      assert.ok(t.includes(`${n}: \${{ secrets.${n} }}`), `${f} reads ${n}`);
      assert.ok(new RegExp(`for name in [^\\n]*\\b${n}\\b`).test(t), `${f} loops ${n}`);
      assert.ok(t.includes(`[ "$name" = "${n}" ]`) && t.includes('val="unset-placeholder"'), `${f} placeholder for ${n}`);
    }
  }
});

test('the template is a text placeholder, mirrored in docs, with the opt-out line, and no address or real company in the new files', () => {
  const doc = text('docs/growth/templates/employer-v1.txt');
  assert.match(doc, /NOT YET APPROVED/);
  assert.ok(doc.includes(tpl.TEMPLATE.body) && doc.includes(tpl.TEMPLATE.optOut) && doc.includes(tpl.TEMPLATE.subject) && doc.includes(`id: ${tpl.TEMPLATE.id}`));
  assert.match(tpl.TEMPLATE.subject, /NOT YET APPROVED/); assert.match(tpl.TEMPLATE.body, /NOT YET APPROVED/);
  assert.match(tpl.TEMPLATE.optOut, /STOP/); assert.match(tpl.templatesHash(), /^[0-9a-f]{64}$/);
  const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/g;
  for (const f of ['firebase/functions/outreach.js', 'firebase/functions/outreachcap.js', 'firebase/functions/outreach-templates.js', 'docs/growth/templates/employer-v1.txt', 'tests/unit/outreach.test.mjs']) {
    const found = (text(f).match(EMAIL) || []).filter((a) => a !== MAILBOX);
    assert.deepEqual(found, [], `${f} has no email address`);
  }
});
