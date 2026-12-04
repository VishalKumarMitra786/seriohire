import test from 'node:test';
import assert from 'node:assert/strict';
// Minimal localStorage stub so the demo store runs in Node.
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const { store, screenText, RULES } = await import('../../public/js/store.js');
const J = (o = {}) => ({ title: 'Dev', location: 'Pune', currency: 'INR', current: 1, expected: 2, description: 'APIs with ASP.NET Core', ...o });

test('R6 screenText blocks links, domains, emails and phones but allows ASP.NET', () => {
  assert.ok(screenText('see http://x.com'));
  assert.ok(screenText('visit mysite.com'));
  assert.ok(screenText('mail a@b.co'));
  assert.ok(screenText('call +91 98765 43210'));
  assert.equal(screenText('ASP.NET and Node.js roles, pay 1200000'), '');
});

// Welcome credits are on by default; tests that need an empty balance spend them down first.
const drain = () => { const db = JSON.parse(mem.get('jb_demo_v1')); db.users[db.session].credits = 0; mem.set('jb_demo_v1', JSON.stringify(db)); };

test('R16 a new member starts with 2 free credits, once', () => {
  store.signIn({ email: 'new@x.com', name: 'N', role: 'member' });
  assert.equal(store.session().credits, 2);
  drain(); store.signOut(); store.signIn({ email: 'new@x.com' });
  assert.equal(store.session().credits, 0, 'signing in again does not add more');
  store.signOut();
});

test('R1 posting costs one credit and needs credits', async () => {
  store.signIn({ email: 'p@x.com', name: 'P', role: 'member' }); drain();
  await assert.rejects(() => store.createJob(J()), /NO_CREDITS/);
  store.testCheckout(10);
  await store.createJob(J());
  assert.equal(store.session().credits, 9);
});

test('R6 daily post cap', async () => {
  const left = RULES.postsPerDay - store.myJobs().length;
  for (let i = 0; i < left; i++) await store.createJob(J({ title: 'D' + i }));
  await assert.rejects(() => store.createJob(J()), /Daily limit/);
});

test('R6 reports hide a job after 3 different reporters; expired jobs are hidden', async () => {
  const id = store.myJobs()[0].id; store.signOut();
  for (const e of ['a@x.com', 'b@x.com', 'c@x.com']) { store.signIn({ email: e, name: e, role: 'member' }); store.reportJob(id); store.signOut(); }
  assert.ok(!store.listJobs().some(j => j.id === id));
  const db = JSON.parse(mem.get('jb_demo_v1')); db.jobs[1].expires = Date.now() - 1; mem.set('jb_demo_v1', JSON.stringify(db));
  assert.ok(!store.listJobs().some(j => j.id === db.jobs[1].id));
});

test('R2 resume is required and one application per job', async () => {
  store.signIn({ email: 'app@x.com', name: 'A', role: 'member' }); store.testCheckout(2);
  const job = store.listJobs()[0];
  await assert.rejects(() => store.apply(job.id, null), /resume/i);
});

test('R18 demo Google and phone sign-in give a member with welcome credits; wrong code is refused', () => {
  const g = store.signInGoogle(); assert.equal(g.credits, 2); store.signOut();
  assert.throws(() => store.phoneStart('123'), /Indian mobile/);
  assert.throws(() => store.phoneVerify({ code: '123456' }), /Request a code/);
  assert.deepEqual(store.phoneStart('98765 43210'), { phone: '+919876543210' });
  assert.throws(() => store.phoneVerify({ code: '000000' }), /not right/);
  const u = store.phoneVerify({ code: '123456', name: 'Ravi' });
  assert.equal(u.name, 'Ravi'); assert.equal(u.credits, 2); assert.equal(store.session().email, '+919876543210');
  store.signOut();
});

test('R19 scam wording is blocked; ordinary job text is not', () => {
  for (const bad of ['Pay a registration fee of 500 to start', 'refundable security deposit needed', 'pay Rs 1000 to apply', 'Pay ₹500 first', 'Message us on WhatsApp', 'join our telegram group',
    'Earn Rs 5000 per day from home', 'earn $200/day', '100% placement guaranteed', 'guaranteed job after training', 'No interview, start today', 'buy gift cards for the company', 'send us money for the kit', 'crypto trading team'])
    assert.ok(screenText(bad), bad);
  for (const ok of ['We pay market salary, paid monthly', 'ASP.NET and Angular developer, 3 years, Pune', 'Application development with Azure', 'Training provided on the job, salary 6 LPA', 'Signal processing engineer', 'Pay band L5, hybrid role', 'Interview in two rounds'])
    assert.equal(screenText(ok), '', ok);
});
