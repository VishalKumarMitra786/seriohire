import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Text check only: CI runs no Storage emulator.
const rules = readFileSync(new URL('../../firebase/storage.rules', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');

test('R22 storage rules never allow listing files', () => {
  assert.doesNotMatch(rules, /allow[^:;]*\b(read|list)\b[^:;]*:\s*if\s+(?!false)/);
  assert.match(rules, /match \/jd\/\{uid\}\/\{file\} \{\s*allow get: if true;/);
});
