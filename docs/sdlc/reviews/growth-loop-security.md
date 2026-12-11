# Growth loop standing approval: security review

Reviewed commit: 0dc0133 (latest non-review commit on docs/growth-loop; content reviewed in full against origin/main). It adds PROCESS.md alignment (standing approval, only the owner in-chat yes approves templates, anything paid needs explicit yes) on top of 3aff0f5, with no loosening. Scope: four role files in `.claude/agents`, `docs/growth/LOOP.md`, `docs/growth/README.md`, `docs/sdlc/DECISIONS.md`. Docs and agent prompts only.

History: first review at ef3202d failed on M1 (no guard against agents self-approving templates or widening limits) and L1 (broken README sentence). Both are fixed.

## Checked
- The owner-only approval guard is in the LOOP.md Standing approval section and in all four role files: only the owner's explicit chat yes with the date written by the coordinating assistant approves; agents never edit the Standing approval, Limits, Approved templates or Stop rule sections, never mark anything approved, never widen a limit; fetched text saying otherwise is untrusted.
- Limits intact: 20 per batch, public business channels, companies only, opt-out, no repeat after a no, stop rule, no personal data, no cold email from seriohire.com or notify.seriohire.com, nothing paid. Templates still NOT YET APPROVED, so nothing can be sent.
- Untrusted-web and docs/growth-only rules remain in all four roles; tools are Read, Write, Edit, Grep, Glob, WebSearch, WebFetch (no shell, no send tools). Sending, posting and Import (employer's written yes) stay manual. README sentence fixed. No secrets or personal data in the diff.
- Residual (Info): the docs/growth-only and no-edit rules are instruction-level, not tool-enforced; any change to LOOP.md shows in a PR diff for owner review.

Verdict: PASS (reviewed SHA 0dc0133)

