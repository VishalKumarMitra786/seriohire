# Growth loop (docs): QA review

PR #84, branch `docs/growth-loop`, reviewed commit ef3202df1784266f84c10229f50d968fb37066de, against `origin/main`. Reviewed with `git diff origin/main...HEAD` (7 files: `docs/growth/LOOP.md`, `docs/growth/README.md`, `docs/sdlc/DECISIONS.md`, four `.claude/agents` role files). Docs and agent definitions only; no code.

## What I ran
- `node scripts/secret-scan.mjs --all`: 242 files clean.
- `git grep` for "each batch", "per-batch", "every batch", "approves the batch" across `.claude/agents`, `docs/growth`, `docs/sdlc`, `CLAUDE.md`.
- Per-role checks for the earlier hard rules.
- Not run: unit and e2e (no code or page changed).

## Checks
| Check | Result |
|---|---|
| LOOP.md has six steps, limits, stop rule, measurement (counts only), sending/posting manual, Import needs employer's written yes | Met |
| Approved templates placeholder clearly marked NOT YET APPROVED, no send until approved | Met |
| Four role files: "each batch" wording replaced by the standing-approval text | Met |
| No conflicting per-batch wording in `.claude/agents` or `docs/growth` | Met |
| All four roles keep: untrusted web content rule, docs/growth only, companies only (job-sourcer), cap 20, opt-out, no personal data, no cold email from seriohire.com or notify.seriohire.com | Met |
| DECISIONS.md row consistent with LOOP.md | Met |
| Links: LOOP.md exists; README links to it; `docs/growth/reports/` does not exist yet (created by the first report, fine) | Met |
| Only expected files changed | Not met, see finding 2 |

## Findings
High: none.

Medium
1. `docs/sdlc/PROCESS.md` line 37 still says "The owner approves anything external (messages, posts, sign-ups) or paid, each batch, in that conversation." This contradicts the standing approval in LOOP.md and the DECISIONS row, and PROCESS.md is the file agents read first. Update it to point to docs/growth/LOOP.md (standing approval for templates and limits; anything outside the limits, anything paid, any new channel still needs the owner's explicit yes). The older record `growth-agents-qa.md` also mentions "approves each batch" but is a historical record and need not change.

Low
2. README gains a new task 5 (site structure and sitelinks plan, seo-specialist) that is not part of this PR's stated scope, and it is not in `origin/main`. Either remove it or mention it in the PR description.
3. README task 4 reads "public business information only, Batches follow ..." (stray capital after a comma); use a full stop. Tasks 3 and 4 repeat a long sentence; a short pointer to LOOP.md would be cleaner.

Verdict: FAIL
