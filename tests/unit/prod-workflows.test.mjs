import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import yaml from 'js-yaml';

const load = (f) => { const text = readFileSync(`.github/workflows/${f}`, 'utf8'); return { text, doc: yaml.load(text) }; };
const FILES = ['deploy-production.yml', 'set-secrets-production.yml'];

for (const f of FILES) {
  const { text, doc } = load(f);
  const on = doc.on ?? doc[true];
  const job = Object.values(doc.jobs)[0];
  test(`${f}: only workflow_dispatch, read-only token`, () => {
    assert.deepEqual(Object.keys(on), ['workflow_dispatch']);
    assert.deepEqual(doc.permissions, { contents: 'read' });
    assert.equal(Object.keys(doc.jobs).length, 1);
  });
  test(`${f}: main only, typed PRODUCTION confirmation, production environment`, () => {
    assert.match(job.if, /github\.ref == 'refs\/heads\/main'/);
    assert.match(job.if, /inputs\.confirm == 'PRODUCTION'/);
    assert.equal(job.environment, 'production');
    assert.equal(on.workflow_dispatch.inputs.confirm.required, true);
  });
  test(`${f}: targets only seriohire-prod, never staging; free-text inputs are validated and not interpolated into shell`, () => {
    assert.ok(text.includes('--project seriohire-prod'));
    assert.ok(!/staging/i.test(text.replace(/^#.*$/gm, '')), 'no staging reference outside comments');
    for (const step of job.steps) if (step.run) assert.ok(!step.run.includes('${{'), `no expression in run: ${step.run}`);
    assert.match(text, /grep -Eq '\^/);
  });
  test(`${f}: runs the fixed install, scan, test, and env file copy; echoes no secrets`, () => {
    const runs = job.steps.map((s) => s.run).filter(Boolean).join('\n');
    assert.ok(runs.includes('npm ci --prefix firebase/functions'));
    assert.ok(runs.includes('npm run scan') && runs.includes('npm test'));
    assert.ok(runs.includes('cp firebase/functions/env/production.env firebase/functions/.env.seriohire-prod'));
    assert.ok(!/echo[^\n]*(\$\{?(RAZORPAY|GEMINI|OWNER|WEB_CONFIG|FIREBASE)|secrets\.)/.test(runs));
    assert.ok(!/set -x|--debug/.test(text));
    for (const [k, v] of Object.entries(text.match(/\$\{\{[^}]*\}\}/g) ?? [])) assert.match(v, /secrets\.|inputs\.|vars\./, k);
  });
}
test('production secret names match the staging workflow', () => {
  const names = (f) => [...load(f).text.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1]).sort().join();
  assert.equal(names('set-secrets-production.yml'), names('set-secrets-staging.yml'));
  assert.equal(names('deploy-production.yml'), names('deploy-staging.yml').replace('FIREBASE_SERVICE_ACCOUNT,FIREBASE_WEB_CONFIG', 'FIREBASE_SERVICE_ACCOUNT,FIREBASE_WEB_CONFIG'));
});
test('no other workflow can deploy to production', () => {
  for (const f of readdirSync('.github/workflows')) {
    if (FILES.includes(f)) continue;
    assert.ok(!load(f).text.includes('seriohire-prod'), f);
  }
});
test('production env files never contain the staging host and keep passkeys off', () => {
  const prod = readFileSync('firebase/functions/env/production.env', 'utf8');
  assert.ok(!/staging/i.test(prod));
  assert.match(prod, /^PASSKEY_ORIGIN=https:\/\/seriohire\.com$/m);
  assert.match(prod, /^PASSKEY_ENABLED=false$/m);
});
