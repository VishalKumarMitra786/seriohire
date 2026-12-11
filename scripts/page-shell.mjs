// Shared shell for the generated static pages (legal pages and the SEO pages). One place for head tags, header and footer.
export const SITE = 'https://seriohire.com';
export const OG_IMAGE = `${SITE}/img/og-image.png`;
export const LOGO = `${SITE}/img/logo.png`;
export const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const FOOTER = `<footer class="site-foot"><ul class="foot-links"><li><a href="/jobs">Browse all open jobs</a></li><li><a href="/pricing.html">Pricing</a></li><li><a href="/about.html">About</a></li><li><a href="/post-a-job.html">Post a job</a></li><li><a href="/find-people.html">Find people</a></li><li><a href="/terms.html">Terms</a></li><li><a href="/privacy.html">Privacy</a></li><li><a href="/refunds.html">Refunds</a></li><li><a href="/contact.html">Contact</a></li></ul></footer>`;
export const BRAND = `<a class="brand" href="/"><svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><defs><clipPath id="bc"><rect width="40" height="40" rx="11"/></clipPath></defs><g clip-path="url(#bc)"><rect width="40" height="40" fill="#0b1220"/><circle cx="20" cy="23" r="8" fill="#fbbf24"/><path d="M0 27 Q20 19 40 27 V40 H0Z" fill="#0b1220"/></g></svg>SerioHire</a>`;
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
// A page whose canonical is `${SITE}/${file}`. `crumb` is the short name shown in the breadcrumb trail.
export const shell = ({ title, description, file, crumb, main }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(description)}">
<meta name="color-scheme" content="light dark">
<title>${esc(title)}</title>
<link rel="canonical" href="${SITE}/${file}">
<meta property="og:type" content="website"><meta property="og:site_name" content="SerioHire"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${SITE}/${file}">
<meta property="og:image" content="${OG_IMAGE}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="SerioHire: serious jobs, serious applicants">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${OG_IMAGE}">
${ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'SerioHire', item: `${SITE}/` }, { '@type': 'ListItem', position: 2, name: crumb, item: `${SITE}/${file}` }] })}
<link rel="stylesheet" href="css/styles.css">
</head>
<body>
<a class="skip" href="#main">Skip to main content</a>
<header class="site">${BRAND}</header>
<main id="main">
${main}
</main>
${FOOTER}
</body>
</html>
`;