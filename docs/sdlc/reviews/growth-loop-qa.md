# Growth loop (docs): QA review

PR #84, branch `docs/growth-loop`, reviewed commit 3aff0f54ea293d42630e7c4b3b7dc0f48e33d6ec (re-review after ef3202d), against `origin/main`. Reviewed with `git diff origin/main...3aff0f5` (docs and agent definitions only; no code; the security record is not part of this review).

## What I ran
- `node scripts/secret-scan.mjs --all`: clean.
- `git grep` for "each batch", "per-batch", "every batch" across `.claude/agents`, `docs/growth`, `docs/sdlc/PROCESS.md`, `CLAUDE.md`.
- Per-role checks for the hard rules; diff of ef3202d..3aff0f5.
- Not run: unit and e2e (no code or page changed).

## Checks
| Check | Result |
|---|---|
| Owner-only self-approval guard present in LOOP.md (Standing approval section) | Met |
| Same guard present in all four role files (content-writer, growth-marketer, job-sourcer, seo-specialist) | Met |
| LOOP.md still complete: six steps, limits, NOT YET APPROVED templates placeholder, stop rule, counts-only measurement, manual sending/posting, Import needs written yes | Met |
| Earlier hard rules in all four roles: untrusted web content, docs/growth only, companies only (job-sourcer), cap 20, opt-out, no personal data, no cold email from seriohire.com or notify.seriohire.com | Met |
| README item 4 grammar fixed; links to LOOP.md valid | Met |
| No conflicting per-batch wording in `.claude/agents` or `docs/growth` | Met |
| DECISIONS.md row consistent | Met |
| Only expected files changed (plus the security record) | Met; README task 5 (sitelinks) is still unrelated to this PR but harmless |

## Findings
High: none.

Medium
1. `docs/sdlc/PROCESS.md` line 37 still says "The owner approves anything external (messages, posts, sign-ups) or paid, each batch, in that conversation." This still contradicts the standing approval in LOOP.md and the DECISIONS row, and PROCESS.md is the file agents read first. Not fixed in 3aff0f5. Fix: point it to docs/growth/LOOP.md (standing approval for templates and limits within them; anything outside the limits, anything paid, any new channel still needs the owner's explicit yes).

Low
2. README task 5 is outside the stated scope of this PR; mention it in the PR description or drop it.

Verdict: FAIL
