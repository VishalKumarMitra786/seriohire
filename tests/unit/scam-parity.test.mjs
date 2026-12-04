import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// R19: the demo store and the Cloud Functions must use the exact same scam rules (the block between the markers).
const block = (f) => { const t = readFileSync(new URL(f, import.meta.url), 'utf8'); const a = t.indexOf('// --- scam screen'), b = t.indexOf('// --- end scam screen ---'); assert.ok(a > 0 && b > a, f); return t.slice(a, b).replace('export function screenPost', 'function screenPost'); };
test('R19 scam screen block is identical in demo store and functions', () => {
  assert.equal(block('../../public/js/store.js'), block('../../firebase/functions/index.js'));
});
