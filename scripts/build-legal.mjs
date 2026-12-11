// Generates crawlable static pages public/<page>.html from public/js/legal.js. Run: node scripts/build-legal.mjs
import fs from 'node:fs';
import { LEGAL, UPDATED } from '../public/js/legal.js';
import { shell, esc, FOOTER } from './page-shell.mjs';
export { FOOTER };
export const page = (p) => shell({ title: `${p.title} \u00B7 SerioHire`, description: p.description, file: `${p.path}.html`, crumb: p.title, main: `<h1 id="h">${esc(p.title)}</h1>
<p class="muted">Last updated ${esc(UPDATED)}</p>
${p.sections.map(s => `<section><h2>${esc(s.heading)}</h2>${s.body.map(t => `<p>${esc(t)}</p>`).join('')}</section>`).join('\n')}` });
if (process.argv[1].endsWith('build-legal.mjs'))
  for (const p of Object.values(LEGAL)) fs.writeFileSync(new URL(`../public/${p.path}.html`, import.meta.url), page(p));