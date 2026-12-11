import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { PAGES, INR_PACKS, render } from '../../scripts/build-pages.mjs';
import { LEGAL } from '../../public/js/legal.js';
import { FOOTER, SITE } from '../../scripts/page-shell.mjs';

const require = createRequire(import.meta.url);
const seo = require('../../firebase/functions/seo.js');
const read = (p) => fs.readFileSync(p, 'utf8');
const norm = (s) => s.replace(/\r\n/g, '\n');
const files = [...PAGES.map((p) => p.file), ...Object.values(LEGAL).map((p) => `${p.path}.html`)];
const html = (f) => read(`public/${f}`);
const lds = (h) => [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1].replace(/\\u003c/g, '<')));

test('R22 SEO pages are in sync with scripts/build-pages.mjs (run node scripts/build-pages.mjs)', () => {
  for (const p of PAGES) assert.equal(norm(html(p.file)), norm(render(p)), p.file);
});
test('R22 every static page has a unique title, description and canonical, and one h1', () => {
  const seen = { title: new Set(), desc: new Set(), canon: new Set() };
  for (const f of files) {
    const h = html(f);
    const title = h.match(/<title>(.*?)<\/title>/)[1], desc = h.match(/<meta name="description" content="(.*?)">/)[1], canon = h.match(/<link rel="canonical" href="(.*?)">/)[1];
    assert.ok(title.length >= 10 && title.length <= 70, `${f} title length ${title.length}`);
    assert.ok(desc.length >= 50 && desc.length <= 170, `${f} description length ${desc.length}`);
    assert.equal(canon, `${SITE}/${f}`);
    for (const [k, v] of [['title', title], ['desc', desc], ['canon', canon]]) { assert.ok(!seen[k].has(v), `${f}: duplicate ${k}`); seen[k].add(v); }
    assert.equal((h.match(/<h1[ >]/g) || []).length, 1, `${f} h1 count`);
    assert.equal((h.match(/<main /g) || []).length, 1, f);
    assert.match(h, /<a class="skip" href="#main">/);
    assert.match(h, /<meta name="color-scheme" content="light dark">/);
    for (const re of [/og:title/, /og:description/, /og:url" content="[^"]*"/, /og:image" content="https:\/\/seriohire\.com\/img\/og-image\.png"/, /twitter:card" content="summary_large_image"/, /twitter:title/, /twitter:image/]) assert.match(h, re, `${f} ${re}`);
  }
});
test('R22 JSON-LD on every static page is valid JSON with a breadcrumb that ends at the page itself', () => {
  for (const f of files) {
    const [bc] = lds(html(f));
    assert.equal(bc['@type'], 'BreadcrumbList'); assert.equal(bc.itemListElement.length, 2);
    assert.equal(bc.itemListElement[1].item, `${SITE}/${f}`); assert.equal(bc.itemListElement[0].item, `${SITE}/`);
  }
});
test('R22 the footer lists the new pages on every page, the home page and job pages', () => {
  for (const f of files) assert.ok(html(f).includes(FOOTER), f);
  assert.ok(norm(read('public/index.html')).includes(FOOTER));
  assert.equal(seo.FOOTER, FOOTER);
  assert.ok(seo.renderIndex([]).includes(FOOTER));
  for (const p of PAGES) assert.ok(FOOTER.includes(`href="/${p.file}"`), p.file);
});
test('R22 sitemap lists every static page once and still lists jobs', () => {
  const now = Date.now(), j = { id: 'Ab12', title: 'Cook', location: 'Pune', ownerName: 'Acme', description: 'x', created: now, expires: now + 1e6 };
  const x = seo.renderSitemap([j], 'https://seriohire.com');
  for (const f of files) assert.equal(x.split(`<loc>${SITE}/${f}</loc>`).length - 1, 1, f);
  assert.deepEqual([...seo.STATIC_PAGES].sort(), files.map((f) => `/${f}`).sort());
  assert.ok(x.includes(seo.jobPath(j)));
});
test('R22 pricing page states the packs the server sells, in INR', () => {
  const { PACKS } = require('../../firebase/functions/payments.js');
  assert.deepEqual(INR_PACKS, PACKS.INR);
  const h = html('pricing.html');
  for (const p of PACKS.INR) assert.ok(h.includes(`\u20B9${p.price}`), `pack ${p.credits}`);
  assert.match(h, /1 credit is \u20B910/);
  assert.match(h, /Unused purchased credits can be refunded within 7 days of purchase, on request\. Free credits are not refundable\./);
  assert.doesNotMatch(h, /\$|USD|testimonial/i);
});
test('R22 post and find-people copy matches the code limits', () => {
  const fns = read('firebase/functions/index.js'), tal = require('../../firebase/functions/talent.js').LIMITS;
  assert.match(fns, /jobDays: 30/); assert.equal(tal.days, 30); assert.equal(tal.freeInvitedApps, 2); assert.match(fns, /WELCOME_CREDITS = 2/);
  assert.match(html('post-a-job.html'), /visible for 30 days/); assert.match(html('about.html'), /2 free credits/); assert.match(html('find-people.html'), /Sending an invitation is free/);
});
test('R22 home page has Organization and WebSite JSON-LD with a logo that exists, and a large share image', () => {
  const h = read('public/index.html'), [g] = lds(h), org = g['@graph'].find((n) => n['@type'] === 'Organization'), site = g['@graph'].find((n) => n['@type'] === 'WebSite');
  assert.equal(org.name, 'SerioHire'); assert.equal(site.url, `${SITE}/`); assert.equal(site.publisher['@id'], org['@id']);
  assert.equal(org.logo.url, `${SITE}/img/logo.png`);
  for (const f of ['logo.png', 'og-image.png', 'logo.svg', 'og-image.svg']) assert.ok(fs.statSync(`public/img/${f}`).size > 100, f);
  const png = (f) => { const b = fs.readFileSync(`public/img/${f}`); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  assert.deepEqual(png('logo.png'), [512, 512]); assert.deepEqual(png('og-image.png'), [1200, 630]);
  assert.match(h, /twitter:card" content="summary_large_image"/); assert.match(h, /og:image" content="https:\/\/seriohire\.com\/img\/og-image\.png"/);
  assert.match(h, /<title>[^<]{10,}<\/title>/);
});
test('R22 job pages carry the large share image and a JobPosting with India location', () => {
  const now = Date.now(), base = { id: 'Zz9', title: 'Cook', ownerName: 'Acme', description: 'Make food', created: now, expires: now + 864e5 };
  const page = seo.renderJob({ ...base, location: 'Pune' }, 'https://seriohire.com');
  assert.match(page, /og:image" content="https:\/\/seriohire\.com\/img\/og-image\.png"/); assert.match(page, /twitter:card" content="summary_large_image"/);
  const ld = lds(page)[0];
  assert.equal(ld.jobLocation.address.addressCountry, 'IN'); assert.equal(ld.jobLocation.address.addressLocality, 'Pune');
  assert.ok(!('applicantLocationRequirements' in ld)); assert.equal(ld.hiringOrganization.name, 'Acme'); assert.equal(ld.directApply, false);
  assert.ok(Date.parse(ld.validThrough) > Date.parse(ld.datePosted));
  const remote = lds(seo.renderJob({ ...base, location: 'Remote' }, 'https://seriohire.com'))[0];
  assert.equal(remote.applicantLocationRequirements.name, 'India'); assert.equal(remote.jobLocationType, 'TELECOMMUTE'); assert.ok(!('jobLocation' in remote));
  assert.doesNotMatch(JSON.stringify(remote), /Worldwide/);
  assert.equal(seo.renderJob({ ...base, location: 'Pune', unclaimed: true }, 'https://seriohire.com').includes('JobPosting'), false);
});
test('R22 robots.txt points at the sitemap and has no meaningless fragment rule', () => {
  const r = read('public/robots.txt'); assert.match(r, /Sitemap: https:\/\/seriohire\.com\/sitemap\.xml/); assert.doesNotMatch(r, /#/);
});
test('R22 hosting does not rewrite the new static pages into the app', () => {
  const h = JSON.parse(read('firebase.json')).hosting;
  for (const r of h.rewrites) assert.ok(!('destination' in r) && !/^\*\*|\.html/.test(r.source), `catch-all rewrite ${r.source}`);
});