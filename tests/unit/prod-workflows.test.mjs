import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import yaml from 'js-yaml';

const load = (f) => { const text = readFileSync(`.github/workflows/${f}`, 'utf8'); return { text, doc: yaml.load(text) }; };
const IF = "github.ref == 'refs/heads/main' && inputs.confirm == 'PRODUCTION'";
const INPUT_RE = { 'deploy-production.yml': "re='^[a-z]+(,[a-z]+)*$'", 'set-secrets-production.yml': "re='^(true|false)$'" };
const INPUT_VAR = { 'deploy-production.yml': 'ONLY', 'set-secrets-production.yml': 'DEPLOY' };
const DEPLOY_CMD = { 'deploy-production.yml': '--only "$ONLY"', 'set-secrets-production.yml': '--only functions' };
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
    assert.equal(job.if, IF);
    assert.equal(job.environment, 'production');
    assert.equal(on.workflow_dispatch.inputs.confirm.required, true);
  });
  test(`${f}: targets only the seriohire project, never staging; free-text inputs are validated and not interpolated into shell`, () => {
    assert.match(text, /--project seriohire(?![-\w])/);
    assert.ok(!/staging/i.test(text.replace(/^#.*$/gm, '')), 'no staging reference outside comments');
    for (const step of job.steps) if (step.run) assert.ok(!step.run.includes('${{'), `no expression in run: ${step.run}`);
  });
  test(`${f}: inputs are matched whole-value with the exact regex (newline rejected), no grep line matching`, () => {
    const v = job.steps[0].run;
    assert.ok(v.includes(INPUT_RE[f]), INPUT_RE[f]);
    assert.ok(v.includes(`[[ $${INPUT_VAR[f]} =~ $re ]]`));
    assert.ok(!/grep/.test(v));
    assert.deepEqual(Object.keys(on.workflow_dispatch.inputs).sort(), ['confirm', INPUT_VAR[f] === 'ONLY' ? 'only' : 'deploy'].sort());
  });
  test(`${f}: fails early on empty Razorpay secrets without printing values`, () => {
    const step = job.steps[0];
    for (const n of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']) {
      assert.equal(step.env[n], `\${{ secrets.${n} }}`);
      assert.ok(step.run.includes(n));
    }
    assert.ok(step.run.includes('[ -n "$(printenv "$n")" ]') && step.run.includes('exit 1'));
    assert.ok(!/echo[^\n]*\$\(?\{?(printenv|RAZORPAY)/.test(step.run.replace('echo "$n is empty', '')));
  });
  test(`${f}: steps run in order checkout, installs, scan, test, auth, render, copy env, deploy with rendered config`, () => {
    const idx = (pred) => job.steps.findIndex(pred);
    const run = (frag) => idx((s) => s.run && s.run.includes(frag));
    const order = [
      idx((s) => s.uses?.startsWith('actions/checkout@')),
      idx((s) => s.uses?.startsWith('actions/setup-node@')),
      idx((s) => s.run === 'npm ci'),
      run('npm ci --prefix firebase/functions'),
      run('npm run scan'),
      idx((s) => s.run === 'npm test'),
      idx((s) => s.uses?.startsWith('google-github-actions/auth@')),
      idx((s) => s.run === 'node scripts/render-firebase-config.mjs production'),
      run('cp firebase/functions/env/production.env'),
      run('firebase-tools deploy'),
    ];
    assert.ok(order.every((i) => i >= 0), JSON.stringify(order));
    assert.deepEqual(order, [...order].sort((a, b) => a - b), 'order');
    assert.equal(new Set(order).size, order.length);
    assert.equal(idx((s) => s.run && s.run.includes('firebase-tools deploy')), job.steps.length - 1);
    const dep = job.steps.at(-1).run;
    assert.ok(dep.includes('--config firebase.production.json') && dep.includes(DEPLOY_CMD[f]));
    assert.ok(!/firebase\.json/.test(dep.replace('firebase.production.json', '')));
  });
  test(`${f}: runs the fixed install, scan, test, and env file copy; echoes no secrets`, () => {
    const runs = job.steps.map((s) => s.run).filter(Boolean).join('\n');
    assert.ok(runs.includes('npm ci --prefix firebase/functions'));
    assert.ok(runs.includes('npm run scan') && runs.includes('npm test'));
    assert.match(runs, /cp firebase\/functions\/env\/production\.env firebase\/functions\/\.env\.seriohire(?![-\w])/);
    assert.ok(!/echo[^\n]*(\$\{?(RAZORPAY|GEMINI|OWNER|WEB_CONFIG|FIREBASE)|secrets\.)/.test(runs));
    assert.ok(!/set -x|--debug/.test(text));
    for (const [k, v] of Object.entries(text.match(/\$\{\{[^}]*\}\}/g) ?? [])) assert.match(v, /secrets\.|inputs\.|vars\./, k);
  });
}
test('production secret names match the staging workflow', () => {
  const names = (f) => [...new Set([...load(f).text.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1]))].sort().join();
  assert.equal(names('set-secrets-production.yml'), names('set-secrets-staging.yml'));
  const extra = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']; // production deploy also guards these
  assert.equal(names('deploy-production.yml'), [...names('deploy-staging.yml').split(','), ...extra].sort().join());
});
// "seriohire" is also the start of "seriohire-staging", so every form is matched with a boundary.
const PRODUCTION_REF = /(--project|-P|firebase(-tools)? use|GCLOUD_PROJECT|GOOGLE_CLOUD_PROJECT|project_id)[=:\s]+["']?(seriohire|production)(?![-\w])|\.env\.seriohire(?![-\w])|seriohire\.(web\.app|firebaseapp\.com)/;
test('R22 the production reference pattern catches each form and leaves staging alone', () => {
  for (const s of ['--project seriohire', '--project=seriohire', '--project "seriohire"', "-P 'seriohire'", '--project production', 'firebase use seriohire', 'GCLOUD_PROJECT: seriohire', '.env.seriohire', 'seriohire.web.app']) assert.match(s, PRODUCTION_REF, s);
  for (const s of ['--project seriohire-staging', '--project=seriohire-staging', '.env.seriohire-staging', 'seriohire-staging.web.app', 'https://seriohire.com']) assert.doesNotMatch(s, PRODUCTION_REF, s);
});
test('R22 the production alias and rendered config name the seriohire project', () => {
  assert.equal(JSON.parse(readFileSync('.firebaserc', 'utf8')).projects.production, 'seriohire');
  assert.match(readFileSync('scripts/render-firebase-config.mjs', 'utf8'), /production: \{ project: 'seriohire',/);
});
test('no other workflow can deploy to production', () => {
  for (const f of readdirSync('.github/workflows')) {
    if (FILES.includes(f)) continue;
    assert.doesNotMatch(load(f).text, PRODUCTION_REF, f);
  }
});
test('production env files never contain the staging host and keep passkeys off', () => {
  const prod = readFileSync('firebase/functions/env/production.env', 'utf8');
  assert.ok(!/staging/i.test(prod));
  assert.match(prod, /^PASSKEY_ORIGIN=https:\/\/seriohire\.com$/m);
  assert.match(prod, /^PASSKEY_ENABLED=false$/m);
});
test('staging SIGNIN_METHODS is matched whole-value (newline rejected)', () => {
  const run = load('deploy-staging.yml').doc.jobs.deploy.steps.find((s) => s.env?.SIGNIN_METHODS).run;
  assert.ok(run.includes(String.raw`re='^\[("[a-z]+"(, ?)?)*\]$'`));
  assert.ok(run.includes('[[ $SIGNIN_METHODS =~ $re ]]') && !/grep/.test(run));
});

// Runs the real validation step in bash. On Windows, point npm_config_script_shell at Git's bash.
const BASH = /bash(\.exe)?$/i.test(process.env.npm_config_script_shell ?? '') ? process.env.npm_config_script_shell : 'bash';
const bash = (script, env) => spawnSync(BASH, ['-e', '-c', script], { env: { ...process.env, ...env }, encoding: 'utf8' });
const noBash = process.platform === 'win32' && bash('printenv PROBE', { PROBE: 'ok' }).stdout?.trim() !== 'ok' && 'no usable bash';

test('R22 production secrets workflow accepts only a live Razorpay key id and never prints it', { skip: noBash }, () => {
  const { run } = load('set-secrets-production.yml').doc.jobs.secrets.steps[0];
  const check = (id) => bash(run, { DEPLOY: 'true', RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: 'dummy-a', RAZORPAY_WEBHOOK_SECRET: 'dummy-b' });
  const ok = check('rzp_live_dummy');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  for (const id of ['rzp_test_dummy', 'RZP_LIVE_dummy', ' rzp_live_dummy', 'x-rzp_live_dummy', 'dummy\nrzp_live_dummy', 'dummy']) {
    const r = check(id);
    assert.equal(r.status, 1, JSON.stringify(id));
    assert.ok(!(r.stdout + r.stderr).includes('dummy'), 'value printed');
    assert.match(r.stdout, /must start with rzp_live_/);
  }
});

test('R22 every action is pinned to a full commit SHA with a version comment', () => {
  for (const f of readdirSync('.github/workflows')) {
    const lines = load(f).text.split('\n').filter((l) => /^\s*(- )?["']?uses["']?\s*:/.test(l));
    const steps = Object.values(load(f).doc.jobs).flatMap((j) => [j, ...(j.steps ?? [])]).filter((s) => s.uses);
    assert.equal(lines.length, steps.length, `${f}: every uses must be on its own line`);
    for (const l of lines) assert.match(l.trim(), /^(- )?uses: [\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+(;.*)?$/, `${f}: ${l.trim()}`);
  }
});

test('R22 Dependabot watches the GitHub actions', () => {
  const doc = yaml.load(readFileSync('.github/dependabot.yml', 'utf8'));
  assert.equal(doc.version, 2);
  const u = doc.updates.find((x) => x['package-ecosystem'] === 'github-actions');
  assert.equal(u.directory, '/');
  assert.ok(u.schedule.interval);
});
