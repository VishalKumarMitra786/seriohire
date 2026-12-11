import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The Firebase CLI refuses a non-interactive deploy when a defineString/defineBoolean/defineInt
// parameter has no value in the .env file, even if the code gives a default (staging deploy failure,
// OUTREACH_SMTP_HOST / OUTREACH_SMTP_PORT). Catch that before deploy.
const source = readFileSync(new URL('../../firebase/functions/index.js', import.meta.url), 'utf8');
const names = [...source.matchAll(/\bdefine(?:String|Boolean|Int)\(\s*'([A-Z0-9_]+)'/g)].map((m) => m[1]);

test('index.js declares params and finds them', () => {
  assert.ok(names.length >= 15, `found ${names.length}`);
  assert.ok(names.includes('OUTREACH_SMTP_HOST') && names.includes('OUTREACH_ENABLED'));
});

test('every non-secret param has a value in local, staging and production env files', () => {
  for (const f of ['local', 'staging', 'production']) {
    const txt = readFileSync(new URL(`../../firebase/functions/env/${f}.env`, import.meta.url), 'utf8');
    const keys = new Set(txt.split(/\r?\n/).filter((l) => l && !l.startsWith('#') && l.includes('=')).map((l) => l.split('=')[0]));
    for (const n of names) assert.ok(keys.has(n), `${f}.env is missing ${n}`);
  }
});
