// Generates crawlable static pages public/<page>.html from public/js/legal.js. Run: node scripts/build-legal.mjs
import fs from 'node:fs';
import { LEGAL, UPDATED } from '../public/js/legal.js';
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const FOOTER = `<footer class="site-foot"><ul class="foot-links"><li><a href="/jobs">Browse all open jobs</a></li><li><a href="/terms.html">Terms</a></li><li><a href="/privacy.html">Privacy</a></li><li><a href="/refunds.html">Refunds</a></li><li><a href="/contact.html">Contact</a></li></ul></footer>`;
export const page = (p) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(p.description)}">
<meta name="color-scheme" content="light dark">
<title>${esc(p.title)} · SerioHire</title>
<link rel="canonical" href="https://seriohire.com/${p.path}.html">
<link rel="stylesheet" href="css/styles.css">
</head>
<body>
<a class="skip" href="#main">Skip to main content</a>
<header class="site"><a class="brand" href="/">SerioHire</a></header>
<main id="main">
<h1 id="h">${esc(p.title)}</h1>
<p class="muted">Last updated ${esc(UPDATED)}</p>
${p.sections.map(s => `<section><h2>${esc(s.heading)}</h2>${s.body.map(t => `<p>${esc(t)}</p>`).join('')}</section>`).join('\n')}
</main>
${FOOTER}
</body>
</html>
`;
if (process.argv[1].endsWith('build-legal.mjs'))
  for (const p of Object.values(LEGAL)) fs.writeFileSync(new URL(`../public/${p.path}.html`, import.meta.url), page(p));
