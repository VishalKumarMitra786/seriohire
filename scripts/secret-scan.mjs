// Blocks credentials from entering git. Usage:
//   node scripts/secret-scan.mjs --staged   (pre-commit: scans the staged version of each file)
//   node scripts/secret-scan.mjs --all      (CI: scans every tracked file)
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const RULES = [
  ['Google/Firebase API key', /AIza[0-9A-Za-z_-]{35}/],
  ['Razorpay key', /\brzp_(test|live)_[0-9A-Za-z]{10,}/],
  ['Razorpay/webhook secret assignment', /(RAZORPAY_[A-Z_]*(SECRET|KEY)|webhook[_-]?secret|key_secret)\s*[:=]\s*['"][^'"\s]{12,}['"]/i],
  ['Private key block', /-----BEGIN (RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/],
  ['Service account JSON', /"type"\s*:\s*"service_account"/],
  ['GitHub token', /\b(ghp|gho|ghu|ghs|ghr|github_pat)_[0-9A-Za-z_]{20,}/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Slack token', /\bxox[abprs]-[0-9A-Za-z-]{10,}/],
  ['Generic secret assignment', /\b(api[_-]?key|secret|password|token)\b\s*[:=]\s*['"][A-Za-z0-9/+_-]{20,}['"]/i],
];
const BLOCKED_FILES = [/(^|\/)\.env(\..*)?$/, /(^|\/)config\.local\.js$/, /serviceAccount.*\.json$/i, /firebase-adminsdk.*\.json$/i, /\.(pem|key|p12)$/i, /\.runtimeconfig\.json$/];
const SKIP = [/^package-lock\.json$/, /\.(png|jpg|jpeg|gif|ico|pdf|woff2?)$/i, /^scripts\/secret-scan\.mjs$/, /^tests\/unit\/secret-scan\.test\.mjs$/];

export function scanText(path, text) {
  const hits = [];
  if (BLOCKED_FILES.some((r) => r.test(path))) hits.push({ path, line: 0, rule: 'Forbidden file name (never commit this file)' });
  if (SKIP.some((r) => r.test(path))) return hits;
  text.split('\n').forEach((l, i) => {
    if (/secret-scan:allow/.test(l)) return;
    for (const [rule, re] of RULES) if (re.test(l)) hits.push({ path, line: i + 1, rule });
  });
  return hits;
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 << 20 });

function run(mode) {
  const files = (mode === '--staged' ? git('diff', '--cached', '--name-only', '--diff-filter=ACMR') : git('ls-files')).split('\n').filter(Boolean);
  const hits = [];
  for (const f of files) {
    let text = '';
    try { text = mode === '--staged' ? git('show', `:${f}`) : git('show', `HEAD:${f}`); }
    catch { hits.push({ path: f, line: 0, rule: 'Could not read file for scanning (failing closed)' }); continue; }
    hits.push(...scanText(f, text));
  }
  if (hits.length) {
    console.error('\nSECRET GUARD: commit blocked. Possible credentials found:\n');
    for (const h of hits) console.error(`  ${h.path}${h.line ? ':' + h.line : ''}  ${h.rule}`);
    console.error('\nMove the value to Firebase secrets / config.local.js (gitignored). A reviewed false positive can carry "secret-scan:allow" on its line.\n');
    process.exit(1);
  }
  console.log(`secret-scan: ${files.length} files clean`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run(process.argv[2] || '--all');
