// Server-rendered, crawlable pages. The app itself is a client-side SPA, which search engines cannot index job by job.
const DEFAULT_SITE = 'https://seriohire.com';
// Host for canonical URLs and the sitemap. Production default; staging sets SITE_URL (firebase/functions/env/staging.env). Invalid values fall back to production.
const siteOf = (v) => { const s = String(v || '').trim().replace(/\/+$/, ''); return /^https:\/\/[a-z0-9.-]+$/i.test(s) ? s : DEFAULT_SITE; };
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const jobPath = (j) => `/jobs/${j.id}-${slug(j.title)}`;
const iso = (ms) => new Date(ms).toISOString();

// Google for Jobs structured data. baseSalary is deliberately omitted until "current/expected package" is defined as the pay on offer;
// wrong salary data can get structured data ignored or penalised.
function jobPostingLd(j) {
  const remote = /remote/i.test(j.location);
  const ld = { '@context': 'https://schema.org/', '@type': 'JobPosting', title: j.title, description: `<p>${esc(j.description)}</p>`,
    datePosted: iso(j.created), validThrough: iso(j.expires), directApply: false, identifier: { '@type': 'PropertyValue', name: 'SerioHire', value: j.id },
    hiringOrganization: { '@type': 'Organization', name: j.ownerName || 'Employer' },
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: j.location } } };
  if (remote) { ld.jobLocationType = 'TELECOMMUTE'; ld.applicantLocationRequirements = { '@type': 'Country', name: 'Worldwide' }; }
  return ld;
}
// R26: an unclaimed imported job says who added it and carries no JobPosting structured data.
const addedLabel = (j) => `Added by SerioHire for ${j.ownerName}, with their permission`;
const ldScript = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

const page = ({ title, desc, path, body, ld = '', site = DEFAULT_SITE }) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${site}${path}">
<meta property="og:type" content="website"><meta property="og:site_name" content="SerioHire"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${site}${path}">
<meta name="twitter:card" content="summary"><link rel="stylesheet" href="/css/styles.css">${ld}</head><body>
<a class="skip" href="#main">Skip to main content</a><header class="site"><a class="brand" href="/">SerioHire</a><nav aria-label="Main"><ul><li><a href="/jobs">All jobs</a></li><li><a href="/#/signin">Sign in</a></li></ul></nav></header>
<main id="main">${body}</main></body></html>`;

function renderJob(j, site) {
  const t = `${j.title} in ${j.location} | SerioHire`;
  return page({ title: t, desc: `${j.title} in ${j.location}. ${j.description}`.slice(0, 155), path: jobPath(j), site: siteOf(site), ld: j.unclaimed ? '' : ldScript(jobPostingLd(j)), body: `
<article><h1>${esc(j.title)}</h1>${j.unclaimed ? `\n<p class="added">${esc(addedLabel(j))}</p>` : ''}
<dl class="meta"><dt>Location</dt><dd>${esc(j.location)}</dd>${j.unclaimed ? '' : `<dt>Posted by</dt><dd>${esc(j.ownerName)}</dd>`}<dt>Posted</dt><dd>${new Date(j.created).toDateString()}</dd></dl>
<p>${esc(j.description)}</p><p><a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="/#/apply/${esc(j.id)}">Apply on SerioHire</a></p></article>` });
}
function renderIndex(jobs, site) {
  return page({ title: 'Open jobs | SerioHire', desc: 'Browse open jobs from serious employers. Every post and application on SerioHire is paid, so there is no spam.', path: '/jobs', site: siteOf(site),
    body: `<h1>Open jobs</h1>${jobs.map(j => `<article class="card"><h2 style="margin:0"><a href="${jobPath(j)}">${esc(j.title)}</a></h2><p class="muted">${esc(j.location)}</p>${j.unclaimed ? `<p class="added">${esc(addedLabel(j))}</p>` : ''}<p>${esc(j.description)}</p></article>`).join('') || '<p>No open jobs right now.</p>'}` });
}
function renderSitemap(jobs, site) {
  const host = siteOf(site);
  const u = (loc, last) => `<url><loc>${host}${loc}</loc>${last ? `<lastmod>${iso(last).slice(0, 10)}</lastmod>` : ''}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u('/')}${u('/jobs')}${jobs.map(j => u(jobPath(j), j.created)).join('')}</urlset>`;
}
module.exports = { siteOf, DEFAULT_SITE, jobPath, jobPostingLd, renderJob, renderIndex, renderSitemap, slug };
