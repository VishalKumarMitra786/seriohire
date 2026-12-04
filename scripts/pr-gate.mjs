// PR gate: refuses a pull request that skipped the SDLC steps. Pure logic (evaluateGate) so it is unit-tested.
// It runs from the BASE branch (workflow pr-gate.yml, pull_request_target), so a PR cannot edit the gate that judges it.
// Rules: (1) a real requirement ID; (2) the template checklist present and fully ticked; (3) any code change needs a NEWLY ADDED QA record
// with a single "Verdict: PASS"; (4) a change to a sensitive area also needs a newly added security record with "Verdict: PASS"; (5) an empty file list fails.
import fs from 'node:fs';
import path from 'node:path';

// Default-deny: everything is code that needs a QA record, and sensitive (needs a security record too), EXCEPT the allow-lists below.
// New top-level folders, root dotfiles, .claude/ and the process docs therefore land on the strict side automatically.
export const DOCS = [/^docs\/(?!sdlc\/PROCESS\.md$)/, /^README\.md$/, /^LICENSE(\.md)?$/];                                   // no code, no security record
export const PLAIN_CODE = [/^public\/(?!js\/).*\.(css|html|png|jpe?g|svg|ico|webp|woff2?|txt|xml|webmanifest)$/, /^tests\/(unit|e2e)\//]; // inert files and ordinary tests: QA record only. Any other script under public/ (e.g. a service worker), tests/rules, tests/stubs and the Playwright config are sensitive.
export const isDoc = (f) => DOCS.some((r) => r.test(f));
export const isCode = (f) => !isDoc(f);
export const isSensitive = (f) => !isDoc(f) && !PLAIN_CODE.some((r) => r.test(f));
const REVIEW = (kind) => new RegExp(`^docs/sdlc/reviews/[A-Za-z0-9._-]+-${kind}\\.md$`);
const MIN_TICKED = 8; // the PR template has 8 boxes

export function requirementIds(text) { return new Set([...String(text).matchAll(/^(?:\|\s*|-\s+)(R\d+)\b/gm)].map((m) => m[1])); }

// A record passes only with exactly one "Verdict:" line, and it says exactly PASS.
export function recordPasses(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').filter((l) => /^\s*Verdict\s*:/i.test(l));
  return lines.length === 1 && /^Verdict:[ \t]*PASS[ \t]*$/.test(lines[0]);
}

// files: [{ filename, status, previous_filename? }] from the GitHub "list pull request files" API.
export function evaluateGate({ body = '', files = [], read = () => '', ids = null }) {
  const problems = [];
  if (!files.length) return { ok: false, problems: ['No changed files were listed. The file list failed to load, so the gate refuses to pass.'] };
  const text = String(body);
  const found = [...text.matchAll(/\bR\d+\b/g)].map((m) => m[0]);
  if (!found.length) problems.push('Name the requirement ID (for example R16) in the PR description.');
  else if (ids && !found.some((i) => ids.has(i))) problems.push(`None of ${[...new Set(found)].join(', ')} is a requirement in docs/sdlc/REQUIREMENTS.md.`);
  const unticked = (text.match(/^\s*(?:[-*+]|\d+[.)])\s+\[\s*\]/gm) || []).length;
  const ticked = (text.match(/^\s*(?:[-*+]|\d+[.)])\s+\[[xX]\]/gm) || []).length;
  if (unticked) problems.push(`${unticked} checklist item(s) are not ticked. Tick them only when true.`);
  if (ticked < MIN_TICKED) problems.push(`Keep the PR template checklist: at least ${MIN_TICKED} ticked boxes are required (found ${ticked}).`);
  // A rename counts under BOTH its old and new path, so moving a file out of a sensitive folder does not hide it.
  const names = files.flatMap((f) => [f.filename, f.previous_filename].filter(Boolean));
  const needsQa = names.some(isCode);
  const needsSec = names.some(isSensitive);
  const ok = (kind) => files.filter((f) => f.status === 'added' && REVIEW(kind).test(f.filename)).some((f) => recordPasses(read(f.filename)));
  if (needsQa && !ok('qa')) problems.push('Code changed: add a NEW docs/sdlc/reviews/<name>-qa.md from the qa-engineer with exactly one line "Verdict: PASS".');
  if (needsSec && !ok('security')) problems.push('Sensitive area changed (functions, rules, firebase.json, workflows, scripts, public/js, package files, process docs): add a NEW docs/sdlc/reviews/<name>-security.md from the security-reviewer with exactly one line "Verdict: PASS".');
  return { ok: problems.length === 0, problems };
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const files = JSON.parse(fs.readFileSync(process.env.CHANGED_FILES_JSON, 'utf8'));
  const dir = process.env.REVIEWS_DIR || 'reviews';
  const read = (f) => { const p = path.join(dir, path.basename(f)); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
  const ids = requirementIds(fs.readFileSync(process.env.REQUIREMENTS_FILE || 'docs/sdlc/REQUIREMENTS.md', 'utf8'));
  const r = evaluateGate({ body: `${event.pull_request.title}\n${event.pull_request.body || ''}`, files, read, ids });
  if (!r.ok) { console.error('PR gate failed:\n- ' + r.problems.join('\n- ')); process.exit(1); }
  console.log('PR gate passed.');
}
