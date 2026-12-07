// Renders per-environment Hosting config from firebase.json (the template). R22, ADR 0001 decision 5.
//   node scripts/render-firebase-config.mjs <staging|production>
// Writes firebase.<env>.json (gitignored) in the repo root and rewrites public/robots.txt for that host.
// Deploy with: firebase deploy --project <id> --config firebase.<env>.json
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ENVIRONMENTS = {
  staging: { project: 'seriohire-staging', site: 'https://seriohire-staging.web.app', authHosts: ['seriohire-staging.firebaseapp.com', 'seriohire-staging.web.app'], noindex: true },
  production: { project: 'seriohire-prod', site: 'https://seriohire.com', authHosts: ['seriohire-prod.firebaseapp.com', 'seriohire-prod.web.app'], noindex: false },
};
const ALL_AUTH_HOSTS = Object.values(ENVIRONMENTS).flatMap((e) => e.authHosts);
// Production's custom domain is deliberately NOT in frame-src: authDomain stays <project>.firebaseapp.com (ADR 0001 decision 4).
// Add it, with a test, in the change that moves authDomain to seriohire.com.

const env = (name) => { const e = Object.hasOwn(ENVIRONMENTS, name) ? ENVIRONMENTS[name] : undefined; if (!e) throw new Error(`Unknown environment "${name}". Use one of: ${Object.keys(ENVIRONMENTS).join(', ')}`); return e; };

export function frameSrc(csp, name) {
  const e = env(name);
  const hosts = e.authHosts.map((h) => `https://${h}`);
  return csp.replace(/frame-src ([^;]*)/, (_, list) => {
    const kept = list.split(/\s+/).filter((t) => t && !ALL_AUTH_HOSTS.some((h) => t === `https://${h}`) && t !== 'https://seriohire.com');
    return `frame-src ${[...kept, ...hosts].join(' ')}`;
  });
}

export function renderConfig(template, name) {
  const e = env(name);
  const cfg = JSON.parse(JSON.stringify(template));
  const groups = cfg.hosting.headers;
  const all = groups.find((g) => g.source === '**');
  if (!all) throw new Error('firebase.json template has no "**" header group');
  const csp = all.headers.find((h) => h.key === 'Content-Security-Policy');
  if (!csp || !/frame-src /.test(csp.value)) throw new Error('firebase.json template has no CSP frame-src');
  csp.value = frameSrc(csp.value, name);
  all.headers = all.headers.filter((h) => h.key !== 'X-Robots-Tag');
  if (e.noindex) all.headers.push({ key: 'X-Robots-Tag', value: 'noindex, nofollow' });
  return cfg;
}

export const renderRobots = (name) => `User-agent: *\nAllow: /\nDisallow: /#/\nSitemap: ${env(name).site}/sitemap.xml\n`;

function main(name) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const cfg = renderConfig(JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8')), name);
  const out = join(root, `firebase.${name}.json`);
  writeFileSync(out, JSON.stringify(cfg, null, 2) + '\n');
  writeFileSync(join(root, 'public/robots.txt'), renderRobots(name));
  console.log(`rendered ${out} and public/robots.txt for ${name} (${env(name).project})`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv[2]); } catch (err) { console.error(err.message); process.exit(1); }
}
