// Pure search logic (R9, ADR-004). No Firebase imports, so it is unit tested without emulators.
const crypto = require('crypto');

const DIM = 768;
const STOP = new Set(['a', 'an', 'the', 'and', 'or', 'for', 'in', 'at', 'of', 'to', 'with', 'job', 'jobs', 'role', 'work']);
const tokens = (s) => String(s || '').toLowerCase().split(/[^a-z0-9#+.]+/).filter((t) => t && !STOP.has(t));

// What we embed for a job: the words a person would search by.
const jobText = (j) => [j.title, j.location, j.description].filter(Boolean).join('. ').slice(0, 600);

// Same question asked twice (case, spacing) must hit the same cache entry.
const queryKey = (q) => crypto.createHash('sha256').update(tokens(q).sort().join(' ')).digest('hex').slice(0, 32);

// Fraction of query words found in the job text (0..1). Keyword half of the hybrid, also the fallback.
function keywordScore(q, j) {
  const qt = [...new Set(tokens(q))]; if (!qt.length) return 0;
  const hay = new Set(tokens(`${j.title} ${j.location} ${j.description}`));
  return qt.filter((t) => hay.has(t)).length / qt.length;
}

// hits: [{ id, dist, ...job }] from vector search (cosine distance, 0 = identical).
// Blend meaning (vector) and exact words (keyword); drop hits that match neither.
function blend(q, hits, { wVec = 0.7, wKey = 0.3, minScore = 0.35 } = {}) {
  return hits
    .map((h) => ({ ...h, score: wVec * Math.max(0, 1 - h.dist) + wKey * keywordScore(q, h) }))
    .filter((h) => h.score >= minScore)
    .sort((a, b) => b.score - a.score);
}

// Used when the embedding service is down or no key is set: plain keyword ranking.
function keywordRank(q, jobs) {
  return jobs.map((j) => ({ ...j, score: keywordScore(q, j) })).filter((j) => j.score > 0).sort((a, b) => b.score - a.score || b.created - a.created);
}

// Gemini embedding over REST. `fetchFn` is injected so tests never touch the network.
async function geminiEmbed(text, key, fetchFn = fetch) {
  const r = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ content: { parts: [{ text }] }, outputDimensionality: DIM }),
  });
  if (!r.ok) throw new Error(`embedding failed: ${r.status}`);
  const v = (await r.json())?.embedding?.values;
  if (!Array.isArray(v) || v.length !== DIM) throw new Error('embedding has wrong shape');
  return v;
}

module.exports = { DIM, tokens, jobText, queryKey, keywordScore, blend, keywordRank, geminiEmbed };
