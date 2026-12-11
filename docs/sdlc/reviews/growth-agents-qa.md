# Growth agents (four roles, docs): QA review

PR #83, branch `docs/growth-agents`, commit `d8a9ea024120cfe0b23a1e29cf48876d0ef6ad7d`, against `origin/main`. Reviewed with `git diff origin/main...HEAD` (8 files: four `.claude/agents` role files, `docs/growth/README.md`, `CLAUDE.md`, `docs/sdlc/PROCESS.md`, `docs/sdlc/DECISIONS.md`). Docs and agent definitions only; no code.

## What I ran
- `node scripts/secret-scan.mjs --all`: 239 files clean.
- `node --test tests/unit/`: 302 tests, 291 pass, 11 fail. None read the changed files. Failures are the known R5 currency, R21 CSS, R25 env hosts, R22 SITE_URL and static-pages CRLF items, plus Windows Node ESM-URL failures (`passkey-client`, `qa-r16-r18`, `stats-client`, `store-firebase`, R27 web store) and `passkey` and `prod-workflows`, which fail here only because this worktree cannot resolve the `js-yaml` package (`ERR_MODULE_NOT_FOUND`, environment). `pr-gate.test.mjs`, the only test referencing `.claude` or CLAUDE.md that loads, passes.
- Not run: e2e (no page or script changed).

## Checks
| Check | Result |
|---|---|
| Frontmatter (name, description, tools) matches `architect.md` | Met. Extra `model:` line (sonnet, haiku for content-writer) is not used by architect; it is a valid subagent field, noted below |
| No shell tool in any tools list | Met: all four are Read, Write, Edit, Grep, Glob, WebSearch, WebFetch |
| Shared hard rules in every role (plan and draft only; no send, post, spend or sign-up without owner yes; no personal-data scraping; no cold email from seriohire.com or notify.seriohire.com; costs in rupees; counts only; ranking claims are estimates) | Met in all four, identical block |
| job-sourcer: at most 20 targets per batch; Import only after the employer's written yes | Met (also in PROCESS.md and README); "Their agreement" record exists in `import-ui.js` |
| Four roles named consistently in CLAUDE.md, PROCESS.md, DECISIONS.md, README | Met |
| Referenced files exist (`firebase/functions/seo.js`, `docs/design/DESIGN-SYSTEM.md`, DECISIONS.md, PROCESS.md) | Met |
| No accidental changes elsewhere | Met: only the 8 listed files |

## Findings
High: none. Medium: none.

Low
1. `docs/growth/README.md` says the folder "starts empty" but git does not track empty folders; the README itself keeps it present. Fine.
2. The role files carry a `model:` line that existing roles lack; harmless and intentional (cost control).

Verdict: PASS
