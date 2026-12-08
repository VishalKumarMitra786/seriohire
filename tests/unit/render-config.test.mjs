import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { renderConfig, renderRobots, ENVIRONMENTS } from '../../scripts/render-firebase-config.mjs';
const template = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8'));
const seo = createRequire(import.meta.url)('../../firebase/functions/seo.js');
const headers = (cfg) => cfg.hosting.headers.find((g) => g.source === '**').headers;
const hdr = (cfg, k) => headers(cfg).find((h) => h.key === k)?.value;
const frame = (cfg) => hdr(cfg, 'Content-Security-Policy').match(/frame-src ([^;]*)/)[1].split(' ');

test('R22 staging CSP keeps its auth hosts, Google popup and reCAPTCHA hosts, and no production project', () => {
  const f = frame(renderConfig(template, 'staging'));
  for (const h of ['https://seriohire-staging.firebaseapp.com', 'https://seriohire-staging.web.app', 'https://accounts.google.com', 'https://www.google.com', 'https://recaptcha.google.com', 'https://api.razorpay.com']) assert.ok(f.includes(h), h);
  assert.ok(!f.some((h) => /seriohire\.(web\.app|firebaseapp\.com)|\/seriohire\.com/.test(h)));
});
test('R22 production CSP trusts its own hosts only, never staging', () => {
  const cfg = renderConfig(template, 'production');
  const f = frame(cfg);
  for (const h of ['https://seriohire.firebaseapp.com', 'https://seriohire.web.app', 'https://accounts.google.com', 'https://recaptcha.google.com']) assert.ok(f.includes(h), h);
  assert.ok(!JSON.stringify(cfg).includes('seriohire-staging'));
  assert.ok(!f.includes('https://seriohire.com'), 'apex is not framed while authDomain is firebaseapp.com');
  assert.ok(!f.some((h) => /\/\/(www\.)?seriohire\.com/.test(h)));
});
test('R22 a template that already lists the apex has it stripped for production', () => {
  const t = JSON.parse(JSON.stringify(template));
  const csp = t.hosting.headers.find((g) => g.source === '**').headers.find((h) => h.key === 'Content-Security-Policy');
  csp.value = csp.value.replace(/frame-src /, 'frame-src https://seriohire.com ');
  assert.ok(!frame(renderConfig(t, 'production')).includes('https://seriohire.com'));
});
test('R22 only staging sends X-Robots-Tag noindex', () => {
  assert.match(hdr(renderConfig(template, 'staging'), 'X-Robots-Tag'), /noindex/);
  assert.equal(hdr(renderConfig(template, 'production'), 'X-Robots-Tag'), undefined);
});
test('R22 rendering keeps the rest of the template and does not mutate it', () => {
  const before = JSON.stringify(template);
  const cfg = renderConfig(template, 'production');
  assert.equal(JSON.stringify(template), before);
  assert.deepEqual(cfg.hosting.rewrites, template.hosting.rewrites);
  assert.deepEqual(cfg.firestore, template.firestore);
  const csp = (c) => hdr(c, 'Content-Security-Policy').replace(/frame-src [^;]*/, '');
  assert.equal(csp(cfg), csp(template));
  assert.ok(hdr(cfg, 'X-Content-Type-Options'));
});
test('R22 unknown environment is rejected', () => {
  assert.throws(() => renderConfig(template, 'prod'), /Unknown environment/);
  assert.throws(() => renderRobots('x'), /Unknown environment/);
  for (const k of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) assert.throws(() => renderConfig(template, k), /Unknown environment/, k);
});
test('R22 robots.txt names the right sitemap host', () => {
  assert.match(renderRobots('production'), /Sitemap: https:\/\/seriohire\.com\/sitemap\.xml/);
  assert.match(renderRobots('staging'), /Sitemap: https:\/\/seriohire-staging\.web\.app\/sitemap\.xml/);
});
test('R22 SITE_URL env files match the environment table', () => {
  for (const n of ['staging', 'production']) {
    const txt = readFileSync(new URL(`../../firebase/functions/env/${n}.env`, import.meta.url), 'utf8');
    assert.ok(txt.split('\n').includes(`SITE_URL=${ENVIRONMENTS[n].site}`), n);
  }
});
test('R22 seo site parameter drives canonical, og:url and sitemap; default is production; bad values fall back', () => {
  const now = Date.now();
  const j = { id: 'Ab12', title: 'Dev', location: 'Remote', ownerName: 'A', description: 'd', created: now, expires: now + 1e6 };
  const st = 'https://seriohire-staging.web.app';
  const html = seo.renderJob(j, st);
  assert.ok(html.includes(`rel="canonical" href="${st}/jobs/Ab12-dev"`) && html.includes(`og:url" content="${st}/jobs/Ab12-dev"`));
  assert.ok(seo.renderIndex([j], `${st}/`).includes(`href="${st}/jobs"`));
  assert.ok(seo.renderSitemap([j], st).includes(`<loc>${st}/jobs/Ab12-dev</loc>`));
  assert.ok(!seo.renderSitemap([j], st).includes('seriohire.com'));
  assert.ok(seo.renderSitemap([j]).includes('<loc>https://seriohire.com/jobs</loc>'));
  for (const bad of ['', 'javascript:x', 'http://evil.test', 'https://a.b/"><script>', undefined]) assert.equal(seo.siteOf(bad), 'https://seriohire.com');
});
