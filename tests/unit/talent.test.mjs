import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const T = createRequire(import.meta.url)('../../firebase/functions/talent.js');
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { store, RULES } = await import('../../public/js/store.js');
const NOW = 1e12;

test('R13 cleanSkills trims, de-duplicates ignoring case and caps the list', () => {
  assert.deepEqual(T.cleanSkills(' React, node.js ,react,, SQL '), ['React', 'node.js', 'SQL']);
  assert.equal(T.cleanSkills(Array.from({ length: 30 }, (_, i) => 's' + i).join(',')).length, T.LIMITS.skillsMax);
  assert.deepEqual(T.cleanSkills(undefined), []);
  assert.equal(T.cleanSkills('x'.repeat(100))[0].length, T.LIMITS.skillLen);
});

test('R13 laid-off people are listed first, then newest; closed and expired are hidden', () => {
  const t = (id, o) => ({ id, open: true, created: 1, expires: NOW + 1, laidOff: false, ...o });
  const out = T.visibleTalent([t('old', { created: 1 }), t('new', { created: 9 }), t('laid', { laidOff: true, created: 2 }), t('closed', { open: false }), t('exp', { expires: NOW - 1 })], NOW);
  assert.deepEqual(out.map((x) => x.id), ['laid', 'new', 'old']);
});

test('R13 public view never exposes owner uid or email', () => {
  const p = T.publicTalent('a', { owner: 'uid1', email: 'x@y.com', headline: 'Dev', location: 'Pune', skills: ['C#'], ownerName: 'Asha', created: 1 });
  assert.equal('owner' in p, false); assert.equal('email' in p, false); assert.equal(p.headline, 'Dev');
});

test('R13 keyword match covers skills and location', () => {
  const t = { headline: 'Backend dev', skills: ['ASP.NET', 'Azure'], about: '', location: 'Pune' };
  assert.ok(T.matchesTalent(t, 'azure', '')); assert.ok(T.matchesTalent(t, 'backend azure', 'pun')); assert.ok(!T.matchesTalent(t, 'java', ''));
});

const P = (o = {}) => ({ headline: 'Backend developer', location: 'Pune', skills: 'C#, Azure', about: 'Ten years of APIs', currency: 'INR', expected: 1, laidOff: true, ...o });

test('R13 seeker post costs 1 credit, poster invites, seeker applies (1 more credit)', async () => {
  store.signIn({ email: 'boss@x.com', name: 'Boss', role: 'member' }); store.testCheckout(5);
  const job = await store.createJob({ title: 'Dev', location: 'Pune', currency: 'INR', current: 1, expected: 2, description: 'APIs' });
  store.signOut();
  store.signIn({ email: 'a@x.com', name: 'Asha', role: 'member' });
  { const db = JSON.parse(localStorage.getItem('jb_demo_v1')); db.users['a@x.com'].credits = 0; localStorage.setItem('jb_demo_v1', JSON.stringify(db)); }
  await assert.rejects(async () => store.createTalent(P()), /NO_CREDITS/);
  store.testCheckout(3); store.createTalent(P());
  assert.equal(store.session().credits, 2);
  assert.throws(() => store.createTalent(P({ about: 'mail me a@b.co' })), /Email/);
  assert.throws(() => store.createTalent(P({ skills: '' })), /skill/);
  assert.equal(store.session().credits, 2, 'rejected posts are not charged');
  store.signOut();
  store.signIn({ email: 'boss@x.com' });
  const list = store.listTalent({ q: 'azure' }); assert.equal(list.length, 1);
  assert.equal('owner' in list[0], false, 'poster never gets the seeker email');
  store.invite(list[0].id, job.id);
  assert.throws(() => store.invite(list[0].id, job.id), /already invited/);
  assert.equal(store.session().credits, 6, 'inviting is free (2 welcome + 5 bought - 1 job)');
  store.signOut();
  store.signIn({ email: 'a@x.com' });
  assert.equal(store.myInvites().length, 1);
});

test('R13 any member can post skills, browse people and invite; daily cap', () => {
  store.signIn({ email: 'a@x.com' });
  assert.doesNotThrow(() => store.listTalent());
  store.testCheckout(10);
  const left = RULES.talentPerDay - store.myTalent().length;
  for (let i = 0; i < left; i++) store.createTalent(P({ headline: 'H' + i }));
  assert.throws(() => store.createTalent(P()), /Daily limit/);
});

test('R13 first 2 invited applications are free, then they cost 1 credit; free apps are not refundable', async () => {
  const L = createRequire(import.meta.url)('../../firebase/functions/lifecycle.js');
  assert.equal(L.refundEligible({ status: 'applied', refunded: false, free: true, created: 0 }, 1e12), false);
  assert.equal(T.freeInviteAvailable({ freeInvitedApps: 1 }, { talentOwner: 'u' }, 'u'), true);
  assert.equal(T.freeInviteAvailable({ freeInvitedApps: 2 }, { talentOwner: 'u' }, 'u'), false);
  assert.equal(T.freeInviteAvailable({ freeInvitedApps: 0 }, { talentOwner: 'other' }, 'u'), false, 'invite must be for this user');
  assert.equal(T.freeInviteAvailable({}, null, 'u'), false);
  // demo store end to end
  const f = { name: 'r.pdf', type: 'application/pdf', size: 10 }; globalThis.FileReader = class { readAsDataURL() { this.result = 'data:x'; this.onload(); } };
  store.signIn({ email: 'b2@x.com', name: 'B', role: 'member' }); store.testCheckout(10);
  const jobs = []; for (let i = 0; i < 3; i++) jobs.push(await store.createJob({ title: 'J' + i, location: 'Pune', currency: 'INR', current: 1, expected: 2, description: 'x' }));
  store.signOut(); store.signIn({ email: 'c@x.com', name: 'Chi', role: 'member' }); store.testCheckout(5); const t = store.createTalent(P());
  store.signOut(); store.signIn({ email: 'b2@x.com' }); jobs.forEach((j) => store.invite(t.id, j.id));
  store.signOut(); store.signIn({ email: 'c@x.com' }); const before = store.session().credits;
  await store.apply(jobs[0].id, f); await store.apply(jobs[1].id, f);
  assert.equal(store.session().credits, before, 'two invited applications are free');
  await store.apply(jobs[2].id, f);
  assert.equal(store.session().credits, before - 1, 'the third costs a credit');
});
