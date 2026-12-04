import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateGate, recordPasses, requirementIds } from '../../scripts/pr-gate.mjs';
const boxes = Array.from({ length: 8 }, (_, i) => `- [x] item ${i}`).join('\n');
const body = `Requirement R16\n${boxes}`;
const F = (filename, status = 'modified') => ({ filename, status });
const rec = (v) => () => `Review\nVerdict: ${v}\n`;
const ids = new Set(['R16']);

test('gate: docs-only change needs only a real ID and the ticked checklist', () => {
  assert.equal(evaluateGate({ body, files: [F('docs/sdlc/ROADMAP.md')], ids }).ok, true);
});
test('gate: an empty file list fails closed', () => { assert.equal(evaluateGate({ body, files: [], ids }).ok, false); });
test('gate: missing or unknown requirement ID is refused', () => {
  assert.equal(evaluateGate({ body: boxes, files: [F('a.md')], ids }).ok, false);
  assert.equal(evaluateGate({ body: `R9999\n${boxes}`, files: [F('a.md')], ids }).ok, false);
});
test('gate: unticked boxes in any list style, or a missing checklist, are refused', () => {
  for (const mark of ['- [ ]', '* [ ]', '+ [ ]', '1. [ ]', '- [  ]']) assert.equal(evaluateGate({ body: `${body}\n${mark} x`, files: [F('a.md')], ids }).ok, false, mark);
  assert.equal(evaluateGate({ body: 'R16', files: [F('a.md')], ids }).ok, false);
});
test('gate: code change needs a NEW QA record with PASS', () => {
  assert.equal(evaluateGate({ body, files: [F('public/js/app.js')], ids }).ok, false);
  const withQa = [F('public/css/styles.css'), F('docs/sdlc/reviews/x-qa.md', 'added')];
  assert.equal(evaluateGate({ body, files: withQa, read: rec('PASS'), ids }).ok, true);
  assert.equal(evaluateGate({ body, files: withQa, read: rec('BLOCK'), ids }).ok, false);
  assert.equal(evaluateGate({ body, files: withQa, read: rec('PASS WITH FIXES'), ids }).ok, false);
  assert.equal(evaluateGate({ body, files: [F('public/css/styles.css'), F('docs/sdlc/reviews/x-qa.md', 'modified')], read: rec('PASS'), ids }).ok, false, 'an old record edited does not count');
});
test('gate: sensitive change needs a NEW security record too, and QA cannot stand in for it', () => {
  const qaOnly = [F('firebase/functions/index.js'), F('docs/sdlc/reviews/a-qa.md', 'added'), F('docs/sdlc/reviews/b-qa.md', 'added')];
  assert.equal(evaluateGate({ body, files: qaOnly, read: rec('PASS'), ids }).ok, false);
  assert.equal(evaluateGate({ body, files: [...qaOnly, F('docs/sdlc/reviews/a-security.md', 'added')], read: rec('PASS'), ids }).ok, true);
  for (const f of ['firebase.json', '.github/workflows/ci.yml', 'package.json', 'public/js/app.js', 'scripts/x.mjs', '.githooks/pre-commit', 'CLAUDE.md']) {
    assert.equal(evaluateGate({ body, files: [F(f), F('docs/sdlc/reviews/a-qa.md', 'added')], read: rec('PASS'), ids }).ok, false, f);
  }
});
test('gate: renaming a file OUT of a sensitive path still needs both records', () => {
  const moved = [{ filename: 'docs/x.md', previous_filename: 'firebase/firestore.rules', status: 'renamed' }, F('docs/sdlc/reviews/a-qa.md', 'added')];
  assert.equal(evaluateGate({ body, files: moved, read: rec('PASS'), ids }).ok, false);
  assert.equal(evaluateGate({ body, files: [...moved, F('docs/sdlc/reviews/a-security.md', 'added')], read: rec('PASS'), ids }).ok, true);
});
test('gate: default-deny covers .claude, root dotfiles and new top-level folders', () => {
  for (const f of ['.claude/agents/qa-engineer.md', '.npmrc', '.gitignore', 'newdir/thing.js', 'Dockerfile', 'public/sw.js', 'public/vendor/x.js', 'tests/rules/firestore.rules.test.mjs', 'tests/stubs/load-functions.cjs', 'playwright.config.js']) {
    assert.equal(evaluateGate({ body, files: [F(f), F('docs/sdlc/reviews/a-qa.md', 'added')], read: rec('PASS'), ids }).ok, false, f);
  }
  for (const f of ['public/css/styles.css', 'tests/unit/a.test.mjs']) assert.equal(evaluateGate({ body, files: [F(f), F('docs/sdlc/reviews/a-qa.md', 'added')], read: rec('PASS'), ids }).ok, true, f);
  assert.equal(evaluateGate({ body, files: [F('docs/sdlc/ROADMAP.md'), F('README.md')], ids }).ok, true);
});
test('gate: a verdict must be one clean PASS line', () => {
  assert.equal(recordPasses('Verdict: PASS'), true); assert.equal(recordPasses('x\r\nVerdict: PASS\r\n'), true);
  assert.equal(recordPasses('Verdict: BLOCK\nVerdict: PASS'), false); assert.equal(recordPasses('```\nVerdict: PASS\n```\nVerdict: BLOCK'), false);
  assert.equal(recordPasses('Verdict:\nPASS'), false); assert.equal(recordPasses('The Verdict: PASS is near'), false);
  assert.equal(recordPasses('Verdict: PASSED'), false); assert.equal(recordPasses('verdict: pass'), false); assert.equal(recordPasses(''), false);
});
test('gate: requirement IDs are read from table rows and bullets', () => {
  assert.deepEqual([...requirementIds('| R1 | story |\n- R14 Something\nnot R3')].sort(), ['R1', 'R14']);
});
