import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateGate } from '../../scripts/pr-gate.mjs';
const body = 'Requirement R16\n- [x] done\n- [x] tested';
const rec = (v) => () => `Review\nVerdict: ${v}\n`;

test('gate: docs-only change needs only an ID and ticked boxes', () => {
  assert.equal(evaluateGate({ body, changed: ['docs/sdlc/PROCESS.md'] }).ok, true);
});
test('gate: missing requirement ID and unticked boxes are refused', () => {
  const r = evaluateGate({ body: '- [ ] a\n- [x] b', changed: [] });
  assert.equal(r.ok, false); assert.equal(r.problems.length, 2);
});
test('gate: code change needs a QA record with PASS', () => {
  assert.equal(evaluateGate({ body, changed: ['public/js/app.js'] }).ok, false);
  assert.equal(evaluateGate({ body, changed: ['public/js/app.js', 'docs/sdlc/reviews/x-qa.md'], read: rec('PASS') }).ok, true);
  assert.equal(evaluateGate({ body, changed: ['public/js/app.js', 'docs/sdlc/reviews/x-qa.md'], read: rec('BLOCK') }).ok, false);
  assert.equal(evaluateGate({ body, changed: ['public/js/app.js', 'docs/sdlc/reviews/x-qa.md'], read: rec('PASS WITH FIXES') }).ok, false, 'fixes must land and be re-reviewed');
});
test('gate: sensitive change needs a security record too', () => {
  const files = ['firebase/functions/index.js', 'docs/sdlc/reviews/x-qa.md'];
  assert.equal(evaluateGate({ body, changed: files, read: rec('PASS') }).ok, false);
  assert.equal(evaluateGate({ body, changed: [...files, 'docs/sdlc/reviews/x-security.md'], read: rec('PASS') }).ok, true);
});
test('gate: a QA record cannot stand in for the security record', () => {
  const r = evaluateGate({ body, changed: ['firebase/firestore.rules', 'docs/sdlc/reviews/a-qa.md', 'docs/sdlc/reviews/b-qa.md'], read: rec('PASS') });
  assert.equal(r.ok, false); assert.match(r.problems.join(' '), /security/);
});
