import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const seo = createRequire(import.meta.url)('../../firebase/functions/seo.js');
const now = Date.now();
const job = { id: 'Ab12', title: 'Dev <script>x</script>', location: 'Remote', ownerName: 'Acme', description: 'Build </script><b>x</b>', created: now, expires: now + 864e5 };

test('R8 job page has valid JobPosting JSON-LD and cannot break out of the script tag', () => {
  const html = seo.renderJob(job);
  const raw = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1];
  const ld = JSON.parse(raw.replace(/\\u003c/g, '<'));
  assert.equal(ld['@type'], 'JobPosting');
  assert.equal(ld.jobLocationType, 'TELECOMMUTE');
  assert.ok(!('baseSalary' in ld));
  assert.ok(!/<script>x/.test(html));
});

test('R8 sitemap and index link to job URLs', () => {
  const path = seo.jobPath(job);
  assert.ok(seo.renderSitemap([job]).includes(path));
  assert.ok(seo.renderIndex([job]).includes(`href="${path}"`));
});
