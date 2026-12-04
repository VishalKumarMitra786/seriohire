// PR gate: refuses a pull request that skipped the SDLC steps. Pure logic (evaluateGate) so it is unit-tested; the CLI reads the GitHub event.
// Rules: (1) a requirement ID (R<number>) in the PR text; (2) every checklist box ticked;
// (3) any code change needs a QA review record and a PASS verdict; (4) a change to a sensitive area also needs a security review record with PASS.
// Review records are files added in the same PR: docs/sdlc/reviews/<name>-qa.md and docs/sdlc/reviews/<name>-security.md, each containing a line "Verdict: PASS".
import fs from 'node:fs';

export const SENSITIVE = [/^firebase\/functions\//, /^firebase\/.*\.rules$/, /^firebase\.json$/, /^\.github\/workflows\//, /^public\/js\/store-firebase\.js$/, /^scripts\//, /^\.githooks\//];
export const CODE = [/^public\//, /^firebase\//, /^tests\//, /^scripts\//, /^\.github\/workflows\//, /^package(-lock)?\.json$/];
const isReview = (f, kind) => new RegExp(`^docs/sdlc/reviews/[^/]+-${kind}\\.md$`).test(f);

export function evaluateGate({ body = '', changed = [], read = () => '' }) {
  const problems = [];
  if (!/\bR\d+\b/.test(body)) problems.push('Name the requirement ID (for example R16) in the PR description.');
  const unchecked = (body.match(/^\s*- \[ \]/gm) || []).length;
  if (unchecked) problems.push(`${unchecked} checklist item(s) are not ticked. Tick them only when true.`);
  const needsQa = changed.some((f) => CODE.some((r) => r.test(f)));
  const needsSec = changed.some((f) => SENSITIVE.some((r) => r.test(f)));
  const passes = (kind) => changed.filter((f) => isReview(f, kind)).some((f) => /^Verdict:\s*PASS\s*$/m.test(read(f)));
  if (needsQa && !passes('qa')) problems.push('Code changed: add docs/sdlc/reviews/<name>-qa.md from the qa-engineer, with a line "Verdict: PASS".');
  if (needsSec && !passes('security')) problems.push('Sensitive area changed (functions, rules, firebase.json, workflows, store-firebase, scripts): add docs/sdlc/reviews/<name>-security.md from the security-reviewer, with a line "Verdict: PASS".');
  return { ok: problems.length === 0, problems };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const changed = JSON.parse(fs.readFileSync(process.env.CHANGED_FILES_JSON, 'utf8'));
  const r = evaluateGate({ body: `${event.pull_request.title}\n${event.pull_request.body || ''}`, changed, read: (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '') });
  if (!r.ok) { console.error('PR gate failed:\n- ' + r.problems.join('\n- ')); process.exit(1); }
  console.log('PR gate passed.');
}
