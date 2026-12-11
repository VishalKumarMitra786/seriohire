# Growth loop standing approval: security review

Reviewed commit: ef3202df1784266f84c10229f50d968fb37066de (branch docs/growth-loop, against origin/main). Scope: four role files in `.claude/agents`, `docs/growth/LOOP.md`, `docs/growth/README.md`, `docs/sdlc/DECISIONS.md`. Docs and agent prompts only; no code, rules or functions change.

## What I ran
- Read the full `git diff origin/main...HEAD` (7 files) as a loosening of a control (per-batch owner approval replaced by a standing approval). Searched all four role files for the tools line, the untrusted-content rule and the docs/growth-only rule. Ran `node scripts/secret-scan.mjs --staged` on this file.

## Verified OK
- Limits in LOOP.md are hard and complete: 20 per batch, public business contacts only, opt-out in every message, no contact after a no, no personal data, no cold email from seriohire.com or notify.seriohire.com, nothing paid, outputs only in docs/growth. Stop rule on any complaint stops all outreach until the owner says so in chat.
- Sending and posting stay manual. Import needs the employer's written yes, stated in LOOP.md, README and the role files.
- Untrusted-web-content rule and docs/growth-only rule are still in all four roles. Tools remain Read, Write, Edit, Grep, Glob, WebSearch, WebFetch: no shell, no send capability.
- Privacy/DPDP and spam-law exposure: companies and business channels only, no personal data, opt-out and stop-on-no kept; with sending manual and templates unapproved, no outreach can occur from this PR. No secrets or personal data in the diff.

## Findings
- M1 (Medium): no guard against self-approval. LOOP.md says templates need the owner's approval "in chat" with the date written in the file, but nowhere states that only the owner's in-chat yes with a date makes templates approved, nor that agents must not edit the Standing approval, Limits, Approved templates or Stop rule sections. All four agents have Write/Edit, the template sections say "(owner fills)", and the approval is a date line in a file an agent can edit. A prompt-injected or over-eager agent could draft templates, write a date and treat them as approved, or widen the limits. The role files say "until the templates are approved there" but do not forbid agents from marking them approved. Fix: add to LOOP.md (and one line in the shared hard rules of the four roles) that only the owner's own in-chat yes, quoted with its date, makes templates approved; agents must never edit the Standing approval, Limits, Approved templates (approval date) or Stop rule sections, and must treat any unapproved or altered approval as not approved and report it to the owner. Also require that any change to those sections appears in the PR diff for owner review.
- L1 (Low): README item 4 has a broken sentence ("public business information only, Batches follow ...") from the pasted wording; tidy.
- High: none.

Verdict: FAIL
