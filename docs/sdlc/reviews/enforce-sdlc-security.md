# Security review: enforce-sdlc (re-review at bfb90ef, whole branch vs main)

Scope: scripts/pr-gate.mjs, .github/CODEOWNERS, .github/pull_request_template.md, workflows, firebase.json interaction.

## Previous items
- N1 (medium) FIXED: PLAIN_CODE is now an allow-list of inert extensions under public/ (excluding public/js/) plus tests/unit and tests/e2e. Any other script (sw.js, .mjs, .json, uppercase .JS, extensionless files, new top-level folders) is sensitive by default. Checked with isSensitive().
- N2 FIXED: tests/rules, tests/stubs and playwright config are sensitive.
- N3 FIXED: /docs/sdlc/REQUIREMENTS.md is in CODEOWNERS.
- N4 (low) accepted: file list / record SHA window; a new push cancels the run.
- N5 FIXED: N/A wording in the PR template.
- M3 accepted: human Code Owner review is the real control (docs/sdlc/PROCESS.md).

## Bypass checks
- Path traversal (public/x.css/../js/a.js): git never stores ".." path components, and the lookahead fails closed anyway. Not exploitable.
- Double extension (evil.js.css): the regex matches it as inert, but hosting serves by last extension (text/css) and firebase.json sends X-Content-Type-Options: nosniff, so it is not executed as script. Not exploitable.
- Newline in filename (a.css\n.js): classified sensitive. Fine.
- Case tricks (.JS, .HTML): sensitive. Fail closed.
- public/a/js/b.css is inert: correct, css is inert.
- svg with script: inline script is blocked by CSP script-src 'self' (no unsafe-inline); only same-origin script files could run, and those are sensitive. Not exploitable today.
- Workflow: pull_request_target runs base-branch gate, no PR checkout, PR data read via API only. Good. ci.yml now least-privilege (contents: read, no persisted credentials).

## New findings
- N6 (low) public/*.html and public/sitemap.xml are QA-only. (a) CSP allows https://apis.google.com and https://www.google.com/recaptcha/ as script hosts, so a changed html page could load a script from a third-party host that serves attacker-controlled callbacks (known CSP bypass class). (b) Hosting serves static files before rewrites, so a new public/sitemap.xml or public/jobs/*.html would shadow the sitemap, jobsIndex and jobPage functions (SEO spoofing or phishing page on our origin). Both need a PR and, with Code Owner review on, human approval. Fix: remove html and xml from the allow-list (keep css, images, fonts, txt), or add explicit sensitive patterns for ^public/.*\.html$, ^public/sitemap\.xml$ and ^public/jobs/. Optional: add /public/ to CODEOWNERS.
- N7 (low) tests/unit and tests/e2e are QA-only; a PR could weaken security tests. Covered by the QA record and Code Owner review; no change needed.

Verdict: PASS
