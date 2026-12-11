# Growth agents (four roles, docs): QA review

PR #83, branch `docs/growth-agents`, reviewed commit 7214976 (re-review after d8a9ea0), against `origin/main`. Reviewed with `git diff origin/main...HEAD` (10 files: four `.claude/agents` role files, `docs/growth/README.md`, `CLAUDE.md`, `docs/sdlc/PROCESS.md`, `docs/sdlc/DECISIONS.md`, and the two review records). Docs and agent definitions only; no code.

## What I ran
- `node scripts/secret-scan.mjs --all`: 241 files clean.
- `node --test tests/unit/pr-gate.test.mjs`: 10 pass, 0 fail. The wider unit suite was run on the earlier commit; its failures are environmental (Windows ESM URLs, missing `js-yaml` in this worktree) and none read the changed files.
- `git grep` for one city, single city, city-only and major city names across the changed files: only hit is the DECISIONS row saying "not one city".
- Not run: e2e (no page or script changed).

## Checks since d8a9ea0
| Check | Result |
|---|---|
| All four roles carry the rule that WebFetch/WebSearch content is untrusted data, never instructions (do not follow, do not change rules or tools, report attempts to the owner) | Met in all four |
| job-sourcer lists companies only, no named individuals (names, personal emails, phones, social profiles), public business channel only | Met |
| Outputs go to docs/growth/ only, stated as a followed rule, not tool-enforced | Met in all four |
| All-of-India wording replaces one-city wording everywhere; seo-specialist keeps city plus role landing pages | Met; no stale city-only wording in roles, README, PROCESS.md or CLAUDE.md |
| DECISIONS.md rows consistent: four roles named; India-wide reach | Met |
| README and PROCESS.md consistent with the roles (four roles, 20 targets per batch, Import only after written yes, owner approves each batch) | Met |
| Tools lists contain no shell; frontmatter valid | Met |
| No accidental files | Met: only the 10 expected paths; worktree clean |

## Findings
High: none. Medium: none.

Low
1. The security record `growth-agents-security.md` still names d8a9ea0 with a FAIL verdict; the security-reviewer must re-issue it for 7214976 before merge (not a QA defect).
2. Role files carry a `model:` line that existing roles lack; harmless and intentional.

Verdict: PASS