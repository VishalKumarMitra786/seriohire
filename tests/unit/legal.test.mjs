import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LEGAL, ROUTES } from '../../public/js/legal.js';
import { page } from '../../scripts/build-legal.mjs';

test('legal content has the four pages and no empty sections', () => {
  assert.deepEqual(ROUTES.sort(), ['contact', 'privacy', 'refunds', 'terms']);
  for (const p of Object.values(LEGAL)) {
    assert.ok(p.title.trim() && p.description.trim(), p.path);
    assert.ok(p.sections.length > 0, p.path);
    for (const s of p.sections) { assert.ok(s.heading.trim(), p.path); assert.ok(s.body.length > 0 && s.body.every(t => t.trim()), `${p.path}: ${s.heading}`); }
  }
});
test('refund page keeps the owner decision marker and has no automatic-refund promise', () => {
  const t = JSON.stringify(LEGAL.refunds);
  assert.match(t, /TO CONFIRM: refund policy for unused credits/); assert.doesNotMatch(t, /14 days|refunded to your credit balance automatically/);
});
test('static pages are in sync with legal.js (run node scripts/build-legal.mjs)', () => {
  for (const p of Object.values(LEGAL)) assert.equal(fs.readFileSync(`public/${p.path}.html`, 'utf8'), page(p), p.path);
});
