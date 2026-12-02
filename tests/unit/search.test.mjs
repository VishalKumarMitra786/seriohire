import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('../../firebase/functions/search.js');

const jobs = [
  { id: 'a', title: 'Backend Developer', location: 'Pune', description: 'Build REST APIs in .NET and Azure', created: 3 },
  { id: 'b', title: 'Angular Frontend Engineer', location: 'Bengaluru', description: 'Single page apps with TypeScript', created: 2 },
  { id: 'c', title: 'Accounts Executive', location: 'Mumbai', description: 'GST filing and bookkeeping', created: 1 },
];

test('jobText joins title, location, description and is capped', () => {
  assert.match(S.jobText(jobs[0]), /Backend Developer\. Pune\. Build REST/);
  assert.ok(S.jobText({ title: 'x', description: 'y'.repeat(2000) }).length <= 600);
});

test('queryKey ignores case, spacing, order and stop words', () => {
  assert.equal(S.queryKey('Backend  developer'), S.queryKey('developer BACKEND'));
  assert.equal(S.queryKey('a job in Pune'), S.queryKey('pune'));
  assert.notEqual(S.queryKey('pune'), S.queryKey('mumbai'));
});

test('keywordScore is the fraction of query words present', () => {
  assert.equal(S.keywordScore('dotnet azure', { title: 'x', description: 'azure' }), 0.5);
  assert.equal(S.keywordScore('', jobs[0]), 0);
});

// Golden set: what a good ranking must do. Distances stand in for real embeddings (0 = same meaning).
test('golden: meaning beats exact words (R9)', () => {
  // "accountant" shares no words with job c, but the vector says it is the closest meaning.
  const hits = [{ ...jobs[2], dist: 0.15 }, { ...jobs[0], dist: 0.7 }, { ...jobs[1], dist: 0.8 }];
  const ids = S.blend('accountant', hits).map((h) => h.id);
  assert.equal(ids[0], 'c');
  assert.ok(!ids.includes('b'), 'unrelated job is dropped');
});

test('golden: exact word match lifts a close vector hit', () => {
  const hits = [{ ...jobs[0], dist: 0.35 }, { ...jobs[1], dist: 0.3 }];
  assert.equal(S.blend('azure api', hits)[0].id, 'a');
});

test('keyword fallback ranks and drops non-matches; ties go to newest', () => {
  assert.deepEqual(S.keywordRank('azure', jobs).map((j) => j.id), ['a']);
  assert.deepEqual(S.keywordRank('developer engineer', jobs).map((j) => j.id), ['a', 'b']);
  assert.deepEqual(S.keywordRank('zzz', jobs), []);
});

test('geminiEmbed returns the vector, rejects errors and wrong shapes, sends the key as a header not in the URL', async () => {
  const vec = Array.from({ length: S.DIM }, (_, i) => i / S.DIM);
  let seen;
  const ok = async (url, init) => { seen = { url, init }; return { ok: true, json: async () => ({ embedding: { values: vec } }) }; };
  assert.deepEqual(await S.geminiEmbed('hi', 'KEY', ok), vec);
  assert.ok(!seen.url.includes('KEY') && seen.init.headers['x-goog-api-key'] === 'KEY');
  await assert.rejects(S.geminiEmbed('hi', 'k', async () => ({ ok: false, status: 429 })), /429/);
  await assert.rejects(S.geminiEmbed('hi', 'k', async () => ({ ok: true, json: async () => ({ embedding: { values: [1] } }) })), /shape/);
});

test('stop-word-only queries have no tokens (the function returns early instead of sharing one cache entry)', () => {
  for (const q of ['job', 'the job in', '!!!', '']) assert.equal(S.tokens(q).length, 0, q);
});
